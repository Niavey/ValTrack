import { num } from "./stats.js";
import { dataIndex } from "./dataIndex.js";
import { computeParticipation, isPlayedMap, unknownSidePlayers } from "./participation.js";
import { computeMvpMj } from "./records.js";
import { computeEloState, orgKeyOf, matchWinnerTeamId, isDraw, isForfeit, isWalkover } from "./elo.js";
import { effectiveMatchIgl } from "./igl.js";
import { getVeto } from "./maps.js";
import { canonicalAgent } from "./valorant.js";

export function findMatch(tournaments, matchId) {
  return dataIndex(tournaments).match(matchId);
}

// Tout ce qu'affiche la page d'un match : score, maps (compos, agents, pick), veto, IGL,
// MVP/MJ, stats de chaque joueur et impact Elo (Elo avant / après, variation).
export function buildMatchPage(matchId, tournaments) {
  const found = findMatch(tournaments, matchId);
  if (!found) return null;
  const { tournament: t, match: m } = found;
  const teamA = dataIndex(tournaments).teamOf(t, m.teamAId);
  const teamB = dataIndex(tournaments).teamOf(t, m.teamBId);
  const played = (m.mapScores || []).map((map, index) => ({ map, index })).filter(({ map }) => isPlayedMap(map));
  const mapsA = played.filter(({ map }) => num(map.a) > num(map.b)).length;
  const mapsB = played.filter(({ map }) => num(map.b) > num(map.a)).length;
  const winnerId = matchWinnerTeamId(m);
  // "draw" | "walkover" (forfait avant le match) | "abandon" (en cours de match) | null
  const outcome = isDraw(m) ? "draw" : isWalkover(m) ? "walkover" : isForfeit(m) ? "abandon" : null;

  const participation = computeParticipation(m, teamA, teamB);
  const mvpResult = computeMvpMj(m.stats, teamA, teamB);
  const { mvpId, mjId } = mvpResult;
  const igl = effectiveMatchIgl(m, teamA, teamB);

  // impact Elo : on retrouve ce match dans l'historique rejoué
  const elo = computeEloState(tournaments);
  const eloOf = (id) => {
    const h = elo.players.get(id)?.history.find((e) => e.type === "match" && e.matchId === m.id);
    return h ? { before: h.eloAfter - h.delta, after: h.eloAfter, delta: h.delta, participation: h.participation, performance: h.performance } : null;
  };
  const teamElo = (team) => {
    if (!team) return null;
    const h = elo.teams.get(orgKeyOf(team))?.history.find((e) => e.type === "match" && e.matchId === m.id);
    return h ? { before: h.strengthBefore, delta: h.delta, expected: h.expected } : null;
  };

  const sideRows = (side) => [...participation.entries()]
    .filter(([, p]) => p.side === side)
    .map(([id, p]) => ({
      id, maps: p.maps, rounds: p.rounds, mapIndexes: p.mapIndexes,
      stats: m.stats?.[id] || null,
      elo: eloOf(id),
      mvp: id === mvpId, mj: id === mjId, igl: igl[side] === id,
      agents: [...new Set(played.map(({ map }) => canonicalAgent(map.agents?.[id])).filter(Boolean))],
    }))
    .sort((a, b) => num(b.stats?.rating) - num(a.stats?.rating) || b.maps - a.maps);

  return {
    tournament: t, match: m, teamA, teamB, winnerId, outcome, mapsA, mapsB,
    eloA: teamElo(teamA), eloB: teamElo(teamB),
    maps: played.map(({ map, index }) => ({
      index, name: map.map || "", a: num(map.a), b: num(map.b), pick: map.pick || null,
      lineupA: map.lineupA || null, lineupB: map.lineupB || null, agents: map.agents || {},
    })),
    veto: getVeto(m),
    igl, mvpId, mjId,
    // MVP indéterminé : trop peu de Ratings saisis ({ rated, players }), sinon null
    mvpUndetermined: mvpResult.status === "undetermined" ? { rated: mvpResult.rated, players: mvpResult.players } : null,
    rowsA: sideRows("A"), rowsB: sideRows("B"),
    unknownPlayers: unknownSidePlayers(m, teamA, teamB),
  };
}
