import { computeParticipation, playedMaps } from "./participation.js";
import { chronologicalTournaments, orgKeyOf, beforeFilter } from "./elo.js";

// IGL (in-game leader)
// ------------------------------------------------------------------
// L'IGL est coché dans chaque match (un par équipe), rangé sur la 1re map :
//   mapScores[0].igl = { A: "playerId", B: "playerId" }
// Une équipe peut aussi avoir un IGL pour tout le tournoi (team.iglId) : il vaut pour chaque
// match où l'IGL de cette équipe n'a pas été coché. Le choix fait dans un match reste prioritaire.
// Un joueur devient « IGL de métier » quand il a été IGL sur une part suffisante de ses maps.
// Seuls comptent les matchs où l'IGL de SON équipe a été renseigné : les anciens matchs non
// remplis ne font donc pas baisser le pourcentage.
export const IGL_CONFIG = {
  share: 0.5,   // IGL sur au moins 50 % de ses maps…
  minMaps: 5,   // …et sur au moins 5 maps
};

// Valeur enregistrée quand l'IGL d'une équipe est inconnu pour un match : l'IGL du tournoi
// ne s'applique alors pas et le match ne compte pas dans les % d'IGL.
export const IGL_UNKNOWN = "unknown";

export function getMatchIgl(match) {
  const igl = match?.mapScores?.[0]?.igl || {};
  return { A: igl.A || null, B: igl.B || null };
}

// IGL réellement retenu pour un match : celui coché dans le match, sinon l'IGL du tournoi de
// l'équipe, à condition qu'il fasse partie de l'effectif et, si les compos sont connues, qu'il
// ait joué au moins une map du match.
// « IGL inconnu » coché dans le match : aucun IGL retenu, source "unknown".
//   → { A, B, source: { A: "match" | "tournament" | "unknown" | null, B: … } }
export function effectiveMatchIgl(match, teamA, teamB) {
  const own = getMatchIgl(match);
  const known = (v) => (v && v !== IGL_UNKNOWN ? v : null);
  const src = (v) => (v === IGL_UNKNOWN ? "unknown" : v ? "match" : null);
  const out = { A: known(own.A), B: known(own.B), source: { A: src(own.A), B: src(own.B) } };
  const played = playedMaps(match?.mapScores || []);
  [["A", teamA], ["B", teamB]].forEach(([side, team]) => {
    const id = team?.iglId;
    if (out.source[side] || !id || !team.playerIds?.includes(id)) return;
    const withLineup = played.filter((m) => Array.isArray(m[`lineup${side}`]));
    if (withLineup.length && !withLineup.some((m) => m[`lineup${side}`].includes(id))) return;
    out[side] = id;
    out.source[side] = "tournament";
  });
  return out;
}

const emptyCount = () => ({ iglMaps: 0, maps: 0 });

const iglCache = new WeakMap();

// playerId → { overall: { iglMaps, maps }, byOrg: Map(orgKey → { iglMaps, maps }) }
// (mis en cache par état des données, comme l'Elo)
export function collectIglStats(tournaments) {
  const key = tournaments || [];
  if (!iglCache.has(key)) iglCache.set(key, collectIglStatsUncached(tournaments));
  return iglCache.get(key);
}

function collectIglStatsUncached(tournaments) {
  const stats = new Map();
  const entry = (id) => {
    if (!stats.has(id)) stats.set(id, { overall: emptyCount(), byOrg: new Map() });
    return stats.get(id);
  };
  chronologicalTournaments(tournaments).forEach((t) => (t.matches || []).forEach((m) => {
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    const igl = effectiveMatchIgl(m, teamA, teamB);
    if (!igl.A && !igl.B) return;
    const participation = computeParticipation(m, teamA, teamB);
    ["A", "B"].forEach((side) => {
      const leader = igl[side];
      const team = side === "A" ? teamA : teamB;
      if (!leader || !team) return;
      const key = orgKeyOf(team);
      // le joueur coché compte même si ses stats n'ont pas été saisies
      const players = new Map([...participation].filter(([, p]) => p.side === side));
      if (!players.has(leader)) players.set(leader, { maps: 0 });
      players.forEach((p, id) => {
        const maps = Math.max(1, p.maps);
        const e = entry(id);
        if (!e.byOrg.has(key)) e.byOrg.set(key, emptyCount());
        [e.overall, e.byOrg.get(key)].forEach((c) => {
          c.maps += maps;
          if (id === leader) c.iglMaps += maps;
        });
      });
    });
  }));
  return stats;
}

export function iglShare(count) {
  return count && count.maps ? count.iglMaps / count.maps : 0;
}

export function isIgl(count, config = IGL_CONFIG) {
  return Boolean(count) && count.iglMaps >= config.minMaps && iglShare(count) >= config.share;
}

// Dernier IGL connu pour une organisation (coché dans un match ou IGL d'un tournoi) :
// sert à pré-remplir un nouveau match ou une nouvelle équipe de tournoi.
// before = { tournamentId, matchId } : seules les données antérieures comptent.
export function lastIglOfOrg(tournaments, orgKey, before = {}) {
  let last = null;
  const isBefore = beforeFilter(tournaments, before);
  chronologicalTournaments(tournaments).forEach((t) => {
    t.teams.forEach((team) => { if (team.iglId && orgKeyOf(team) === orgKey && isBefore(t.id)) last = team.iglId; });
    (t.matches || []).forEach((m) => {
      if (!isBefore(t.id, m.id)) return;
      const teamA = t.teams.find((x) => x.id === m.teamAId);
      const teamB = t.teams.find((x) => x.id === m.teamBId);
      const igl = effectiveMatchIgl(m, teamA, teamB);
      [["A", teamA], ["B", teamB]].forEach(([side, team]) => {
        if (team && igl[side] && orgKeyOf(team) === orgKey) last = igl[side];
      });
    });
  });
  return last;
}
