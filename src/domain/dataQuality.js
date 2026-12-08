import { computeParticipation, isPlayedMap, unknownSidePlayers } from "./participation.js";
import { effectiveMatchIgl, getMatchIgl, IGL_UNKNOWN } from "./igl.js";
import { chronologicalTournaments, matchWinnerTeamId } from "./elo.js";
import { getVeto } from "./maps.js";
import { num } from "./stats.js";
import { canonicalAgent } from "./valorant.js";

const filled = (v) => v !== "" && v !== undefined && v !== null;

// Score de map possible au Valorant : 13 contre 11 ou moins, ou prolongation gagnée de 2 rounds
export function isValidValorantScore(a, b) {
  const hi = Math.max(num(a), num(b)), lo = Math.min(num(a), num(b));
  return (hi === 13 && lo <= 11) || (hi > 13 && lo >= 12 && hi - lo === 2);
}

// Qualité des données, en deux parties :
//  - couverture : ce qui manque (plus il manque d'infos, moins l'Elo, les rôles, les agents,
//    l'IGL et les records sont fiables). Les stats sont comptées par rapport aux joueurs
//    réellement alignés sur le match, pas seulement aux lignes déjà saisies ;
//  - cohérence : ce qui est saisi mais impossible ou contradictoire.
// Chaque problème renvoie au match concerné pour pouvoir le corriger.
export function computeDataQuality(tournaments) {
  let maps = 0, namedMaps = 0, lineupMaps = 0, agentMaps = 0;
  let matches = 0, iglSides = 0, aligned = 0, statRows = 0, ratingRows = 0, kastRows = 0;
  const issues = [];
  const add = (t, m, kind, detail) => {
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    issues.push({ kind, detail, matchId: m.id, tournamentId: t.id, tournamentName: t.name, label: m.label, teams: `${teamA?.name || "?"} vs ${teamB?.name || "?"}`, date: m.date || t.date || "" });
  };

  [...chronologicalTournaments(tournaments)].reverse().forEach((t) => (t.matches || []).forEach((m) => {
    matches += 1;
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    const played = (m.mapScores || []).filter(isPlayedMap);
    if (!played.length) add(t, m, "noMaps", "aucun score de map");
    let noName = 0, noLineup = 0, noAgents = 0;
    played.forEach((map) => {
      maps += 1;
      if (map.map) namedMaps += 1; else noName += 1;
      const hasLineup = Array.isArray(map.lineupA) && Array.isArray(map.lineupB);
      if (hasLineup) lineupMaps += 1; else noLineup += 1;
      const ids = hasLineup ? [...map.lineupA, ...map.lineupB] : [];
      const complete = ids.length > 0 && ids.every((id) => filled(map.agents?.[id]));
      if (complete) agentMaps += 1; else noAgents += 1;
    });
    if (noName) add(t, m, "noMapName", `${noName} map${noName > 1 ? "s" : ""} sans nom`);
    if (noLineup) add(t, m, "noLineup", `${noLineup} map${noLineup > 1 ? "s" : ""} sans compo`);
    if (noAgents) add(t, m, "noAgents", `${noAgents} map${noAgents > 1 ? "s" : ""} sans agents (ou incomplets)`);

    // IGL : chaque équipe compte ; « IGL inconnu » coché vaut réponse (rien à compléter)
    const igl = effectiveMatchIgl(m, teamA, teamB);
    const missingIgl = [["A", teamA], ["B", teamB]].filter(([side]) => !igl[side] && igl.source[side] !== "unknown");
    iglSides += 2 - missingIgl.length;
    if (missingIgl.length === 2) add(t, m, "noIgl", "IGL non renseignés");
    else if (missingIgl.length === 1) add(t, m, "noIgl", `IGL de ${missingIgl[0][1]?.name || missingIgl[0][0]} non renseigné`);

    // stats : par rapport aux joueurs alignés (participation), pas aux seules lignes saisies
    const rows = Object.values(m.stats || {});
    if (!rows.length) add(t, m, "noStats", "aucune stat de joueur");
    const participants = [...computeParticipation(m, teamA, teamB)].filter(([, p]) => p.side).map(([id]) => id);
    let missingStats = 0;
    participants.forEach((id) => {
      aligned += 1;
      const r = m.stats?.[id];
      if (r && Object.values(r).some(filled)) statRows += 1; else missingStats += 1;
      if (filled(r?.rating)) ratingRows += 1;
      if (filled(r?.kast)) kastRows += 1;
    });
    if (rows.length && missingStats) add(t, m, "missingPlayerStats", `${missingStats} joueur${missingStats > 1 ? "s" : ""} aligné${missingStats > 1 ? "s" : ""} sans stats`);

    // ---------- cohérence ----------
    const veto = getVeto(m);
    const playedNames = played.map((map) => map.map).filter(Boolean);
    const bannedPlayed = veto.bans.map((b) => b.map).filter((name) => playedNames.includes(name));
    if (bannedPlayed.length) add(t, m, "bannedPlayed", `${[...new Set(bannedPlayed)].join(", ")} bannie puis jouée`);
    const repeated = playedNames.filter((name, i) => playedNames.indexOf(name) !== i);
    if (repeated.length) add(t, m, "duplicateMap", `${[...new Set(repeated)].join(", ")} jouée deux fois`);
    const badScores = played.filter((map) => !isValidValorantScore(map.a, map.b));
    if (badScores.length) add(t, m, "impossibleScore", badScores.map((map) => `${map.map || "map"} ${map.a}-${map.b}`).join(", "));
    const winnerByMaps = matchWinnerTeamId({ ...m, winnerTeamId: null });
    if (m.winnerTeamId && winnerByMaps && m.winnerTeamId !== winnerByMaps) add(t, m, "winnerMismatch", "vainqueur contraire au score des maps");
    const bothSides = new Set();
    const dupAgents = new Set();
    played.forEach((map) => {
      if (!Array.isArray(map.lineupA) || !Array.isArray(map.lineupB)) return;
      map.lineupA.filter((id) => map.lineupB.includes(id)).forEach((id) => bothSides.add(id));
      [map.lineupA, map.lineupB].forEach((lineup) => {
        const agents = lineup.map((id) => canonicalAgent(map.agents?.[id])).filter(Boolean);
        agents.filter((a, i) => agents.indexOf(a) !== i).forEach((a) => dupAgents.add(`${a}${map.map ? ` (${map.map})` : ""}`));
      });
    });
    if (bothSides.size) add(t, m, "playerBothSides", `${bothSides.size} joueur${bothSides.size > 1 ? "s" : ""} dans les deux équipes`);
    if (dupAgents.size) add(t, m, "duplicateAgent", `agent en double dans une équipe : ${[...dupAgents].join(", ")}`);
    const own = getMatchIgl(m);
    [["A", teamA], ["B", teamB]].forEach(([side, team]) => {
      const id = own[side];
      if (!id || id === IGL_UNKNOWN) return;
      const withLineup = played.filter((map) => Array.isArray(map[`lineup${side}`]));
      if (withLineup.length && !withLineup.some((map) => map[`lineup${side}`].includes(id))) add(t, m, "iglNotPlayed", `IGL de ${team?.name || side} absent de toutes les maps`);
    });
    const outOfRange = [];
    Object.values(m.stats || {}).forEach((r) => {
      if (filled(r?.rating) && (num(r.rating) < 0 || num(r.rating) > 3.5)) outOfRange.push(`Rating ${r.rating}`);
      if (filled(r?.kast) && (num(r.kast) < 0 || num(r.kast) > 100)) outOfRange.push(`KAST ${r.kast}`);
    });
    if (outOfRange.length) add(t, m, "statOutOfRange", outOfRange.join(", "));

    const unknown = unknownSidePlayers(m, teamA, teamB);
    if (unknown.length) add(t, m, "unknownPlayers", `${unknown.length} joueur${unknown.length > 1 ? "s" : ""} hors des deux équipes`);
    // compo différente de 5 contre 5
    if (played.some((map) => Array.isArray(map.lineupA) && (map.lineupA.length !== 5 || (map.lineupB || []).length !== 5))) add(t, m, "lineupSize", "compo qui n'est pas en 5 contre 5");
    // participation déduite sans compo : signalée seulement s'il y a des stats (sinon déjà « aucune stat »)
    if (!played.some((map) => Array.isArray(map.lineupA)) && rows.length && computeParticipation(m, teamA, teamB).size === 0) add(t, m, "noParticipation", "joueurs introuvables dans les effectifs");
  }));

  const pct = (n, d) => (d ? n / d : null);
  return {
    totals: { matches, maps, statRows, aligned },
    coverage: [
      { key: "mapName", label: "Maps nommées", value: pct(namedMaps, maps), count: `${namedMaps}/${maps}` },
      { key: "lineup", label: "Compositions par map", value: pct(lineupMaps, maps), count: `${lineupMaps}/${maps}` },
      { key: "agents", label: "Agents", value: pct(agentMaps, maps), count: `${agentMaps}/${maps}` },
      { key: "igl", label: "IGL (par équipe)", value: pct(iglSides, matches * 2), count: `${iglSides}/${matches * 2}` },
      { key: "stats", label: "Stats des joueurs alignés", value: pct(statRows, aligned), count: `${statRows}/${aligned}` },
      { key: "rating", label: "Rating", value: pct(ratingRows, aligned), count: `${ratingRows}/${aligned}` },
      { key: "kast", label: "KAST", value: pct(kastRows, aligned), count: `${kastRows}/${aligned}` },
    ],
    issues,
  };
}

export const ISSUE_LABELS = {
  noMaps: "Matchs sans score de map",
  noMapName: "Maps sans nom",
  noLineup: "Maps sans compo",
  noAgents: "Maps sans agents",
  noIgl: "Matchs sans IGL",
  noStats: "Matchs sans stats",
  unknownPlayers: "Joueurs hors roster",
  lineupSize: "Compos qui ne sont pas en 5 contre 5",
  noParticipation: "Joueurs introuvables",
  missingPlayerStats: "Joueurs alignés sans stats",
};

// Incohérences : données saisies mais impossibles ou contradictoires
export const COHERENCE_LABELS = {
  impossibleScore: "Scores de map impossibles",
  winnerMismatch: "Vainqueur contraire au score",
  bannedPlayed: "Maps bannies puis jouées",
  duplicateMap: "Maps jouées deux fois",
  playerBothSides: "Joueurs dans les deux équipes",
  duplicateAgent: "Agents en double dans une équipe",
  iglNotPlayed: "IGL qui n'a joué aucune map",
  statOutOfRange: "Stats hors limites (Rating, KAST)",
};
