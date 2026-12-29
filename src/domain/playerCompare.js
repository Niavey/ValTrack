import { num, emptyStats, applyMatchToStats, computeDerived } from "./stats.js";
import { isPlayedMap, computeParticipation } from "./participation.js";
import { chronologicalMatches, matchResultFor, winRateOf } from "./elo.js";
import { playerMatches } from "./insights.js";
import { topAgents } from "./agents.js";
import { ROLES } from "./valorant.js";

// Comparaison de deux joueurs (page #/comparer/<a>/<b>).
// matchIds (facultatif) : seulement les matchs de la période choisie.

const hasValue = (v) => v !== "" && v !== undefined && v !== null;

// lignes du face-à-face : better = "high" (plus haut = mieux), "low", ou null (pas de gagnant)
export const COMPARE_ROWS = [
  { key: "elo", label: "Elo", decimals: 0, better: "high" },
  { key: "match", label: "Matchs", decimals: 0, better: null },
  { key: "winRate", label: "Victoires", decimals: 0, suffix: " %", better: "high" },
  { key: "rating", label: "Rating", decimals: 2, better: "high" },
  { key: "acs", label: "ACS", decimals: 0, better: "high" },
  { key: "kd", label: "K/D", decimals: 2, better: "high" },
  { key: "kda", label: "KDA", decimals: 2, better: "high" },
  { key: "kast", label: "KAST", decimals: 0, suffix: " %", better: "high" },
  { key: "killsPerMatch", label: "Kills / match", decimals: 1, better: "high" },
  { key: "fkPerMatch", label: "First kills / match", decimals: 1, better: "high" },
  { key: "fkDiffPerMatch", label: "FK diff / match", decimals: 1, better: "high", signed: true },
  { key: "clutchPct", label: "Clutch %", decimals: 0, suffix: " %", better: "high" },
];

// blocs du face-à-face (lignes de COMPARE_ROWS, dans l'ordre)
export const COMPARE_GROUPS = [
  { key: "general", title: "Général", rows: ["elo", "match", "winRate"] },
  { key: "perf", title: "Performance", rows: ["rating", "acs", "kd", "kda", "kast"] },
  { key: "duels", title: "Par match", rows: ["killsPerMatch", "fkPerMatch", "fkDiffPerMatch", "clutchPct"] },
];

// écart affiché à côté de la meilleure valeur (« +0.18 », « +12 % »), null si égalité ou inconnu
export function rowGap(row, a, b) {
  const w = rowWinner(row, a, b);
  if (!w) return null;
  const d = Math.abs(a - b);
  return { side: w, text: `+${d.toFixed(row.decimals)}${row.suffix ? row.suffix.replace(" %", " pts") : ""}` };
}

// KAST saisi en 0–1 ou en 0–100
const pct = (v) => { const n = num(v); return n !== 0 && Math.abs(n) <= 1 ? n * 100 : n; };

// valeurs d'un joueur pour les lignes du face-à-face
export function playerCompareValues(player, tournaments, { matchIds = null } = {}) {
  const items = playerMatches(player.id, tournaments).filter((it) => !matchIds || matchIds.has(it.m.id));
  const record = { matches: items.length, wins: 0, draws: 0, losses: 0 };
  let stats = emptyStats();
  let withStats = 0;
  items.forEach((it) => {
    if (it.result === "W") record.wins += 1;
    else if (it.result === "D") record.draws += 1;
    else if (it.result === "L") record.losses += 1;
    if (it.row && Object.values(it.row).some(hasValue)) { stats = applyMatchToStats(stats, it.row); withStats += 1; }
  });
  // carrière : les stats du profil (elles comprennent celles ajoutées à la main) ; période : les matchs
  const base = computeDerived(matchIds ? stats : { ...emptyStats(), ...(player.stats || {}) });
  const matches = num(base.match);
  const per = (key) => (matches > 0 && hasValue(base[key]) ? num(base[key]) / matches : null);
  const value = (key) => (hasValue(base[key]) ? num(base[key]) : null);
  const statsKnown = matchIds ? withStats > 0 : matches > 0;
  const values = {
    elo: hasValue(player.stats?.elo) ? num(player.stats.elo) : null,
    match: matchIds ? record.matches : matches,
    winRate: record.matches ? winRateOf(record) * 100 : null,
    rating: statsKnown ? value("rating") : null,
    acs: statsKnown ? value("acs") : null,
    kd: statsKnown ? base.kd : null,
    kda: statsKnown ? base.kda : null,
    kast: statsKnown && hasValue(base.kast) ? pct(base.kast) : null,
    killsPerMatch: statsKnown ? per("kill") : null,
    fkPerMatch: statsKnown ? per("fk") : null,
    fkDiffPerMatch: statsKnown && matches > 0 ? base.fkDiff / matches : null,
    clutchPct: statsKnown && num(base.clutchAttempt) > 0 ? base.clutchPct : null,
  };
  return { values, record };
}

// qui l'emporte sur une ligne : "A", "B" ou null (égalité, valeur manquante ou ligne neutre)
export function rowWinner(row, a, b, decimals = row.decimals) {
  if (!row.better || a === null || b === null) return null;
  const ra = Number(a.toFixed(decimals)), rb = Number(b.toFixed(decimals));
  if (ra === rb) return null;
  return (row.better === "high" ? ra > rb : ra < rb) ? "A" : "B";
}

// matchs où les deux joueurs étaient présents : ensemble (même équipe) ou l'un contre l'autre
export function sharedMatches(idA, idB, tournaments, { matchIds = null } = {}) {
  const together = [];
  const against = [];
  chronologicalMatches(tournaments).forEach(({ t, m }) => {
    if (matchIds && !matchIds.has(m.id)) return;
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    const part = computeParticipation(m, teamA, teamB);
    const pa = part.get(idA), pb = part.get(idB);
    if (!pa?.side || !pb?.side) return;
    const teamOf = (side) => (side === "A" ? teamA : teamB);
    const base = { matchId: m.id, label: m.label, date: m.date || t.date || "", tournamentName: t.name };
    if (pa.side === pb.side) {
      const team = teamOf(pa.side);
      const opponent = teamOf(pa.side === "A" ? "B" : "A");
      together.push({ ...base, teamName: team?.name || "?", opponentName: opponent?.name || "?", result: team ? matchResultFor(m, team.id) : null });
    } else {
      const ta = teamOf(pa.side), tb = teamOf(pb.side);
      const result = ta ? matchResultFor(m, ta.id) : null; // vu du joueur A
      const ratingOf = (id) => (hasValue(m.stats?.[id]?.rating) ? num(m.stats[id].rating) : null);
      against.push({ ...base, teamA: ta?.name || "?", teamB: tb?.name || "?", winner: result === "W" ? "A" : result === "L" ? "B" : null, result,
        ratingA: ratingOf(idA), ratingB: ratingOf(idB) });
    }
  });
  const count = (list, key, val) => list.filter((x) => x[key] === val).length;
  return {
    together: together.reverse(),
    against: against.reverse(),
    togetherRecord: { matches: together.length, wins: count(together, "result", "W"), draws: count(together, "result", "D"), losses: count(together, "result", "L") },
    againstRecord: { matches: against.length, winsA: count(against, "winner", "A"), winsB: count(against, "winner", "B"), draws: count(against, "result", "D") },
  };
}

// maps jouées par un joueur : nom → { maps, wins, ratingSum, ratingMaps }
function playerMaps(playerId, tournaments, matchIds) {
  const out = new Map();
  playerMatches(playerId, tournaments).forEach(({ t, m, side }) => {
    if (matchIds && !matchIds.has(m.id)) return;
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    const p = computeParticipation(m, teamA, teamB).get(playerId);
    const rating = m.stats?.[playerId]?.rating;
    (m.mapScores || []).forEach((map, i) => {
      if (!isPlayedMap(map) || !p?.mapIndexes.includes(i) || !map.map) return;
      if (!out.has(map.map)) out.set(map.map, { maps: 0, wins: 0, ratingSum: 0, ratingMaps: 0 });
      const e = out.get(map.map);
      e.maps += 1;
      const own = num(side === "A" ? map.a : map.b), other = num(side === "A" ? map.b : map.a);
      if (own > other) e.wins += 1;
      // Rating saisi par match : appliqué à chacune de ses maps
      if (hasValue(rating)) { e.ratingSum += num(rating); e.ratingMaps += 1; }
    });
  });
  return out;
}

// maps jouées par les deux : [{ map, A: { maps, winRate, rating }, B: {…} }], les plus jouées d'abord
export function commonMaps(idA, idB, tournaments, { matchIds = null } = {}) {
  const a = playerMaps(idA, tournaments, matchIds), b = playerMaps(idB, tournaments, matchIds);
  const sum = (e) => ({ maps: e.maps, winRate: e.maps ? (e.wins / e.maps) * 100 : null, rating: e.ratingMaps ? e.ratingSum / e.ratingMaps : null });
  return [...a.keys()].filter((name) => b.has(name))
    .map((name) => ({ map: name, A: sum(a.get(name)), B: sum(b.get(name)) }))
    .sort((x, y) => (y.A.maps + y.B.maps) - (x.A.maps + x.B.maps) || x.map.localeCompare(y.map));
}

// agents les plus joués de chacun sur la période (d'après les maps où l'agent est saisi)
export function compareAgents(idA, idB, agentPlays = [], { matchIds = null, limit = 5 } = {}) {
  const of = (id) => agentPlays.filter((p) => p.playerId === id && (!matchIds || matchIds.has(p.matchId)));
  return { A: topAgents(of(idA), limit), B: topAgents(of(idB), limit) };
}

// ---------- espaces « Performances » et « Évolution » ----------
// Matchs d'un joueur dans l'ordre chronologique, avec son Rating sur le match (null si non saisi).
export function playerMatchSeries(playerId, tournaments, { matchIds = null } = {}) {
  return playerMatches(playerId, tournaments)
    .filter((it) => !matchIds || matchIds.has(it.m.id))
    .map((it) => ({
      matchId: it.m.id, tournamentId: it.t.id, tournamentName: it.t.name, label: it.m.label,
      date: it.m.date || it.t.date || "", result: it.result,
      opponent: it.opponent?.name || "?",
      rating: hasValue(it.row?.rating) ? num(it.row.rating) : null,
    }));
}

// Régularité : meilleur et pire match au Rating, moyenne et écart-type (matchs notés seulement)
export function ratingRegularity(series) {
  const rated = series.filter((x) => x.rating !== null);
  if (!rated.length) return { count: 0, mean: null, stdDev: null, best: null, worst: null };
  const mean = rated.reduce((s, x) => s + x.rating, 0) / rated.length;
  const stdDev = Math.sqrt(rated.reduce((s, x) => s + (x.rating - mean) ** 2, 0) / rated.length);
  let best = rated[0], worst = rated[0];
  rated.forEach((x) => { if (x.rating > best.rating) best = x; if (x.rating < worst.rating) worst = x; });
  return { count: rated.length, mean, stdDev: rated.length >= 2 ? stdDev : null, best, worst };
}

// Forme récente : les n derniers matchs (le plus récent en dernier), bilan et Rating moyen
export function recentForm(series, n = 10) {
  const last = series.slice(-n);
  const rated = last.filter((x) => x.rating !== null);
  return {
    matches: last,
    wins: last.filter((x) => x.result === "W").length,
    losses: last.filter((x) => x.result === "L").length,
    rating: rated.length ? rated.reduce((s, x) => s + x.rating, 0) / rated.length : null,
  };
}

// Rating moyen par saison (moyenne par match, comme le Rating du classement)
// seasonOf : tournamentId → libellé de saison (voir tournamentSeasonMap)
export function ratingBySeason(series, seasonOf) {
  const bySeason = new Map();
  series.forEach((x) => {
    const season = seasonOf.get(x.tournamentId);
    if (!season) return;
    if (!bySeason.has(season)) bySeason.set(season, { season, matches: 0, ratingSum: 0, rated: 0 });
    const e = bySeason.get(season);
    e.matches += 1;
    if (x.rating !== null) { e.ratingSum += x.rating; e.rated += 1; }
  });
  return [...bySeason.values()].map((e) => ({ season: e.season, matches: e.matches, rating: e.rated ? e.ratingSum / e.rated : null }));
}

// Saisons des deux joueurs côte à côte, la plus récente d'abord
export function seasonsSideBySide(seasonsA, seasonsB, seasonOrder) {
  const a = new Map(seasonsA.map((x) => [x.season, x])), b = new Map(seasonsB.map((x) => [x.season, x]));
  return seasonOrder.filter((s) => a.has(s) || b.has(s)).map((season) => ({ season, A: a.get(season) || null, B: b.get(season) || null }));
}

// ---------- espace « Style de jeu » ----------
// Polyvalence : agents et rôles différents joués, part de chaque rôle (maps où l'agent est saisi)
export function playstyle(playerId, agentPlays = [], { matchIds = null } = {}) {
  const mine = agentPlays.filter((p) => p.playerId === playerId && (!matchIds || matchIds.has(p.matchId)));
  const agents = new Set(mine.map((p) => p.agent));
  const counts = {};
  mine.forEach((p) => { if (p.role) counts[p.role] = (counts[p.role] || 0) + 1; });
  const withRole = Object.values(counts).reduce((s, n) => s + n, 0);
  const roles = Object.keys(ROLES).filter((r) => counts[r]).map((r) => ({ role: r, maps: counts[r], share: counts[r] / withRole }))
    .sort((x, y) => y.maps - x.maps);
  return { maps: mine.length, agentCount: agents.size, roleCount: roles.length, roles };
}
