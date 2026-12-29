// Fiche joueur, « raconter sa carrière » : courbes par stat, saisons, périodes d'IGL.
import { num, emptyStats, applyMatchToStats, normPct } from "./stats.js";
import { orgKeyOf, chronologicalMatches, winRateOf, matchResultFor } from "./elo.js";
import { computeParticipation } from "./participation.js";
import { effectiveMatchIgl } from "./igl.js";
import { playerMatches } from "./insights.js";

const hasValue = (v) => v !== "" && v !== undefined && v !== null;
const hasAnyValue = (row) => Boolean(row) && Object.values(row).some(hasValue);

// stats proposées sur la courbe (en plus de l'Elo) : valeur d'un match à partir de sa ligne
export const CAREER_METRICS = [
  { key: "rating", label: "Rating", decimals: 2, reference: 1, value: (r) => (hasValue(r?.rating) ? num(r.rating) : null) },
  { key: "acs", label: "ACS", decimals: 0, reference: null, value: (r) => (hasValue(r?.acs) ? num(r.acs) : null) },
  { key: "kd", label: "K/D", decimals: 2, reference: 1, value: (r) => (hasValue(r?.kill) && num(r?.death) > 0 ? num(r.kill) / num(r.death) : null) },
  { key: "kast", label: "KAST", decimals: 0, suffix: " %", reference: null, value: (r) => (hasValue(r?.kast) ? normPct(r.kast) : null) },
];

// points d'une stat match par match (format des courbes : value, date, matchId, label, sub)
export function playerStatSeries(playerId, tournaments, metricKey, { matchIds = null } = {}) {
  const metric = CAREER_METRICS.find((m) => m.key === metricKey);
  if (!metric) return [];
  return playerMatches(playerId, tournaments)
    .filter(({ m }) => !matchIds || matchIds.has(m.id))
    .map(({ t, m, row, team, opponent, result }) => ({
      value: metric.value(row), date: m.date || t.date || "", matchId: m.id, result,
      label: `${team?.name || "?"} vs ${opponent?.name || "?"}`, sub: `${t.name} · ${m.label || ""}`,
    }))
    .filter((p) => p.value !== null && Number.isFinite(p.value));
}

// moyenne glissante : chaque point devient la moyenne des `size` derniers (moins au début)
export function rollingAverage(points, size = 5) {
  return points.map((p, i) => {
    const slice = points.slice(Math.max(0, i - size + 1), i + 1);
    return { ...p, value: slice.reduce((s, x) => s + x.value, 0) / slice.length };
  });
}

// stats par saison (même forme que les splits par équipe), la plus récente d'abord
// seasonOf : tournamentId → saison ; order : saisons de la plus récente à la plus ancienne
export function playerSeasonSplits(playerId, tournaments, seasonOf, order, { matchIds = null, eloDelta = new Map() } = {}) {
  const groups = new Map();
  playerMatches(playerId, tournaments).forEach((item) => {
    if (matchIds && !matchIds.has(item.m.id)) return;
    const season = seasonOf.get(item.t.id);
    if (!season) return;
    if (!groups.has(season)) groups.set(season, { key: season, label: season, stats: emptyStats(), matches: 0, wins: 0, draws: 0, losses: 0, eloDelta: 0, first: "", last: "" });
    const g = groups.get(season);
    g.matches += 1;
    if (item.result === "W") g.wins += 1;
    if (item.result === "L") g.losses += 1;
    if (item.result === "D") g.draws += 1;
    g.eloDelta += eloDelta.get(item.m.id) || 0;
    if (hasAnyValue(item.row)) g.stats = applyMatchToStats(g.stats, item.row);
    const d = item.m.date || item.t.date || "";
    if (d && (!g.first || d < g.first)) g.first = d;
    if (d && (!g.last || d > g.last)) g.last = d;
  });
  return order.filter((s) => groups.has(s)).map((s) => ({ ...groups.get(s), winRate: winRateOf(groups.get(s)) }));
}

// meilleure saison au Rating (au moins minRated matchs notés), null sinon
export function bestSeason(seasons, { minRated = 5 } = {}) {
  let best = null;
  seasons.forEach((s) => {
    if (num(s.stats._ratingCount) < minRated) return;
    if (!best || num(s.stats.rating) > num(best.stats.rating)) best = s;
  });
  return best;
}

// périodes où le joueur était IGL : matchs consécutifs (parmi les siens) où il était l'IGL
// retenu de son équipe, dans la même organisation. Plus récente d'abord.
export function playerIglPeriods(playerId, tournaments, { matchIds = null } = {}) {
  const periods = [];
  let current = null;
  chronologicalMatches(tournaments).forEach(({ t, m }) => {
    if (matchIds && !matchIds.has(m.id)) return;
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    const p = computeParticipation(m, teamA, teamB).get(playerId);
    const igl = effectiveMatchIgl(m, teamA, teamB);
    const side = p?.side || (igl.A === playerId ? "A" : igl.B === playerId ? "B" : null);
    if (!side) return;
    const team = side === "A" ? teamA : teamB;
    if (igl[side] !== playerId || !team) { current = null; return; }
    const org = orgKeyOf(team);
    if (!current || current.org !== org) {
      current = { org, teamName: team.name, first: "", last: "", matches: 0, wins: 0, draws: 0, losses: 0, ratingSum: 0, rated: 0 };
      periods.push(current);
    }
    current.teamName = team.name;
    current.matches += 1;
    const result = matchResultFor(m, team.id);
    if (result === "W") current.wins += 1;
    else if (result === "L") current.losses += 1;
    else if (result === "D") current.draws += 1;
    const rating = m.stats?.[playerId]?.rating;
    if (hasValue(rating)) { current.ratingSum += num(rating); current.rated += 1; }
    const d = m.date || t.date || "";
    if (d && (!current.first || d < current.first)) current.first = d;
    if (d && (!current.last || d > current.last)) current.last = d;
  });
  return periods.map(({ ratingSum, rated, ...rest }) => ({ ...rest, rating: rated ? ratingSum / rated : null })).reverse();
}
