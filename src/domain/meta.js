// Méta et duos : heatmap agents × maps, coéquipiers d'un joueur.
import { num } from "./stats.js";
import { agentRole, ROLES } from "./valorant.js";
import { winRateOf } from "./elo.js";
import { computeParticipation } from "./participation.js";
import { playerMatches } from "./insights.js";

const hasValue = (v) => v !== "" && v !== undefined && v !== null;
const ROLE_ORDER = Object.keys(ROLES);

// Heatmap des pick rates : pour chaque map, part des compositions (une par équipe et par map
// saisie) qui contiennent l'agent. maps : lignes de collectAgentMaps.
// → { maps: [{ map, comps }], agents: [{ agent, role, rate }], rate(map, agent) → 0–1 | null }
export function agentMapHeatmap(agentMaps, { minComps = 1 } = {}) {
  const byMap = new Map(); // map → { comps, picks: Map(agent → n) }
  const overall = new Map();
  let totalComps = 0;
  agentMaps.forEach((row) => {
    if (!row.mapName) return;
    const e = byMap.get(row.mapName) || { comps: 0, picks: new Map() };
    ["A", "B"].forEach((side) => {
      const comp = row.agents[side];
      if (!comp || !comp.size) return;
      e.comps += 1; totalComps += 1;
      comp.forEach((agent) => {
        e.picks.set(agent, (e.picks.get(agent) || 0) + 1);
        overall.set(agent, (overall.get(agent) || 0) + 1);
      });
    });
    byMap.set(row.mapName, e);
  });
  const maps = [...byMap].filter(([, e]) => e.comps >= minComps)
    .map(([map, e]) => ({ map, comps: e.comps })).sort((a, b) => b.comps - a.comps || a.map.localeCompare(b.map));
  const agents = [...overall].map(([agent, n]) => ({ agent, role: agentRole(agent), rate: totalComps ? n / totalComps : 0 }))
    .sort((a, b) => (ROLE_ORDER.indexOf(a.role) + 1 || 99) - (ROLE_ORDER.indexOf(b.role) + 1 || 99) || b.rate - a.rate);
  const rate = (map, agent) => {
    const e = byMap.get(map);
    return e && e.comps ? (e.picks.get(agent) || 0) / e.comps : null;
  };
  return { maps, agents, totalComps, rate };
}

// Duos d'un joueur : pour chaque coéquipier, matchs ensemble, bilan, et le Rating du joueur
// avec lui et sans lui (ses autres matchs). Les plus fréquents d'abord.
export function playerDuos(playerId, tournaments, { matchIds = null, minMatches = 3 } = {}) {
  const mates = new Map();
  let ratingSum = 0, rated = 0;
  playerMatches(playerId, tournaments).forEach(({ t, m, side, result, row }) => {
    if (matchIds && !matchIds.has(m.id)) return;
    const rating = hasValue(row?.rating) ? num(row.rating) : null;
    if (rating !== null) { ratingSum += rating; rated += 1; }
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    computeParticipation(m, teamA, teamB).forEach((p, id) => {
      if (id === playerId || p.side !== side) return;
      const e = mates.get(id) || { id, matches: 0, wins: 0, draws: 0, losses: 0, ratingSum: 0, rated: 0 };
      e.matches += 1;
      if (result === "W") e.wins += 1; else if (result === "L") e.losses += 1; else if (result === "D") e.draws += 1;
      if (rating !== null) { e.ratingSum += rating; e.rated += 1; }
      mates.set(id, e);
    });
  });
  return [...mates.values()].filter((e) => e.matches >= minMatches).map((e) => {
    const withoutCount = rated - e.rated;
    return {
      id: e.id, matches: e.matches, wins: e.wins, draws: e.draws, losses: e.losses, winRate: winRateOf(e),
      ratingWith: e.rated ? e.ratingSum / e.rated : null,
      ratingWithout: withoutCount > 0 ? (ratingSum - e.ratingSum) / withoutCount : null,
      matchesWithout: withoutCount,
    };
  }).sort((a, b) => b.matches - a.matches);
}
