import { computeParticipation, isPlayedMap, unknownSidePlayers } from "./participation.js";
import { effectiveMatchIgl } from "./igl.js";
import { chronologicalTournaments } from "./elo.js";

const filled = (v) => v !== "" && v !== undefined && v !== null;

// Couverture des données : plus il manque d'infos sur les matchs, moins les analyses
// automatiques (Elo, rôles, agents, IGL, records) sont fiables. Chaque problème renvoie au
// match concerné pour pouvoir le compléter.
export function computeDataQuality(tournaments) {
  let maps = 0, namedMaps = 0, lineupMaps = 0, agentMaps = 0;
  let matches = 0, iglMatches = 0, statRows = 0, ratingRows = 0, kastRows = 0;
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

    const igl = effectiveMatchIgl(m, teamA, teamB);
    if (igl.A && igl.B) iglMatches += 1;
    else add(t, m, "noIgl", !igl.A && !igl.B ? "IGL non renseignés" : `IGL de ${!igl.A ? teamA?.name || "A" : teamB?.name || "B"} non renseigné`);

    const rows = Object.values(m.stats || {});
    if (!rows.length) add(t, m, "noStats", "aucune stat de joueur");
    rows.forEach((r) => { statRows += 1; if (filled(r?.rating)) ratingRows += 1; if (filled(r?.kast)) kastRows += 1; });

    const unknown = unknownSidePlayers(m, teamA, teamB);
    if (unknown.length) add(t, m, "unknownPlayers", `${unknown.length} joueur${unknown.length > 1 ? "s" : ""} hors des deux équipes`);
    // compo différente de 5 contre 5
    if (played.some((map) => Array.isArray(map.lineupA) && (map.lineupA.length !== 5 || (map.lineupB || []).length !== 5))) add(t, m, "lineupSize", "compo qui n'est pas en 5 contre 5");
    // participation déduite sans compo : signalée seulement s'il y a des stats (sinon déjà « aucune stat »)
    if (!played.some((map) => Array.isArray(map.lineupA)) && rows.length && computeParticipation(m, teamA, teamB).size === 0) add(t, m, "noParticipation", "joueurs introuvables dans les effectifs");
  }));

  const pct = (n, d) => (d ? n / d : null);
  return {
    totals: { matches, maps, statRows },
    coverage: [
      { key: "mapName", label: "Maps nommées", value: pct(namedMaps, maps), count: `${namedMaps}/${maps}` },
      { key: "lineup", label: "Compositions par map", value: pct(lineupMaps, maps), count: `${lineupMaps}/${maps}` },
      { key: "agents", label: "Agents", value: pct(agentMaps, maps), count: `${agentMaps}/${maps}` },
      { key: "igl", label: "IGL (les deux équipes)", value: pct(iglMatches, matches), count: `${iglMatches}/${matches}` },
      { key: "rating", label: "Rating", value: pct(ratingRows, statRows), count: `${ratingRows}/${statRows}` },
      { key: "kast", label: "KAST", value: pct(kastRows, statRows), count: `${kastRows}/${statRows}` },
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
};
