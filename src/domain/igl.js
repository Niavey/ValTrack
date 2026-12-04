import { computeParticipation } from "./participation.js";
import { chronologicalTournaments, orgKeyOf } from "./elo.js";

// IGL (in-game leader)
// ------------------------------------------------------------------
// L'IGL est coché dans chaque match (un par équipe), rangé sur la 1re map :
//   mapScores[0].igl = { A: "playerId", B: "playerId" }
// Un joueur devient « IGL de métier » quand il a été IGL sur une part suffisante de ses maps.
// Seuls comptent les matchs où l'IGL de SON équipe a été renseigné : les anciens matchs non
// remplis ne font donc pas baisser le pourcentage.
export const IGL_CONFIG = {
  share: 0.5,   // IGL sur au moins 50 % de ses maps…
  minMaps: 5,   // …et sur au moins 5 maps
};

export function getMatchIgl(match) {
  const igl = match?.mapScores?.[0]?.igl || {};
  return { A: igl.A || null, B: igl.B || null };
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
    const igl = getMatchIgl(m);
    if (!igl.A && !igl.B) return;
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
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

// Dernier IGL renseigné pour une organisation : sert à pré-remplir un nouveau match
export function lastIglOfOrg(tournaments, orgKey) {
  let last = null;
  chronologicalTournaments(tournaments).forEach((t) => (t.matches || []).forEach((m) => {
    const igl = getMatchIgl(m);
    ["A", "B"].forEach((side) => {
      const team = t.teams.find((x) => x.id === (side === "A" ? m.teamAId : m.teamBId));
      if (team && igl[side] && orgKeyOf(team) === orgKey) last = igl[side];
    });
  }));
  return last;
}
