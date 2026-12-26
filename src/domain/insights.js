import { num, emptyStats, applyMatchToStats } from "./stats.js";
import { isPlayedMap, computeParticipation } from "./participation.js";
import { chronologicalMatches, orgKeyOf, matchResultFor, computeEloState, winRateOf, resultWord } from "./elo.js";
import { collectAgentMaps } from "./agents.js";
import { getVeto } from "./maps.js";

// Analyses pour les pages Équipe et Joueur (lot G) : map pool, agents, forme récente,
// courbes d'Elo et de Rating, splits par équipe et par type de tournoi.
// Tout est calculé à partir des données existantes : rien à créer dans Supabase.

const hasValue = (v) => v !== "" && v !== undefined && v !== null && !Number.isNaN(Number(String(v).replace(",", ".")));
const hasAnyValue = (row) => Object.values(row || {}).some((v) => v !== "" && v !== undefined && v !== null);

// Matchs d'une organisation, dans l'ordre chronologique : { t, m, side, team, opponent }
function teamMatches(key, tournaments) {
  const out = [];
  chronologicalMatches(tournaments).forEach(({ t, m }) => {
    ["A", "B"].forEach((side) => {
      const team = t.teams.find((x) => x.id === (side === "A" ? m.teamAId : m.teamBId));
      if (!team || orgKeyOf(team) !== key) return;
      const opponent = t.teams.find((x) => x.id === (side === "A" ? m.teamBId : m.teamAId)) || null;
      out.push({ t, m, side, team, opponent });
    });
  });
  return out;
}

// Cache par état des données (comme l'Elo) : rouvrir une page ou un onglet ne recalcule rien
function cached(fn) {
  const cache = new WeakMap();
  return (key, tournaments) => {
    const list = tournaments || [];
    if (!cache.has(list)) cache.set(list, new Map());
    const byKey = cache.get(list);
    if (!byKey.has(key)) byKey.set(key, fn(key, list));
    return byKey.get(key);
  };
}

// ---------- map pool d'une équipe ----------
// Par map : jouées, victoires, rounds pour/contre, picks de l'équipe, picks adverses,
// deciders, bans de l'équipe, et fois où l'adversaire l'a bannie.
export const computeTeamMapPool = cached(computeTeamMapPoolUncached);
function computeTeamMapPoolUncached(key, tournaments) {
  const rows = new Map();
  const row = (name) => {
    if (!rows.has(name)) rows.set(name, { map: name, played: 0, wins: 0, roundsFor: 0, roundsAgainst: 0, picks: 0, opponentPicks: 0, deciders: 0, bans: 0, opponentBans: 0 });
    return rows.get(name);
  };
  let vetoMatches = 0;
  teamMatches(key, tournaments).forEach(({ m, side }) => {
    const other = side === "A" ? "B" : "A";
    (m.mapScores || []).forEach((map) => {
      if (!isPlayedMap(map) || !map.map) return;
      const r = row(map.map);
      const own = num(side === "A" ? map.a : map.b);
      const opp = num(side === "A" ? map.b : map.a);
      r.played += 1;
      if (own > opp) r.wins += 1;
      r.roundsFor += own;
      r.roundsAgainst += opp;
      if (map.pick === side) r.picks += 1;
      else if (map.pick === other) r.opponentPicks += 1;
      else if (map.pick === "decider") r.deciders += 1;
    });
    const veto = getVeto(m);
    if (!veto.hasData) return;
    vetoMatches += 1;
    veto.bans.forEach((b) => {
      if (b.side === side) row(b.map).bans += 1;
      else if (b.side === other) row(b.map).opponentBans += 1;
    });
  });
  const maps = [...rows.values()]
    .map((r) => ({ ...r, winRate: r.played ? r.wins / r.played : null, roundDiff: r.roundsFor - r.roundsAgainst }))
    .sort((a, b) => b.played - a.played || b.picks - a.picks || b.bans - a.bans || a.map.localeCompare(b.map));
  const played = maps.filter((r) => r.played > 0);
  const confident = played.filter((r) => r.played >= 2);
  const byWinRate = (list, dir) => [...list].sort((a, b) => dir * (a.winRate - b.winRate) || b.played - a.played)[0] || null;
  return {
    maps,
    vetoMatches,
    mapsPlayed: played.reduce((s, r) => s + r.played, 0),
    best: byWinRate(confident, -1),
    worst: confident.length > 1 ? byWinRate(confident, 1) : null,
    mostBanned: [...maps].filter((r) => r.bans > 0).sort((a, b) => b.bans - a.bans)[0] || null,
  };
}

// ---------- agents et compos d'une équipe ----------
// Seules les maps où des agents ont été saisis comptent (comme pour les pick rates globaux).
export const computeTeamAgents = cached(computeTeamAgentsUncached);
function computeTeamAgentsUncached(key, tournaments) {
  const agentCounts = new Map();
  const comps = new Map();
  let maps = 0;
  collectAgentMaps(tournaments).forEach((entry) => {
    ["A", "B"].forEach((side) => {
      if (entry.teams[side]?.key !== key) return;
      const agents = [...entry.agents[side]];
      if (agents.length === 0) return;
      maps += 1;
      const won = entry.winner === side;
      agents.forEach((a) => {
        const e = agentCounts.get(a) || { agent: a, picks: 0, wins: 0 };
        e.picks += 1;
        if (won) e.wins += 1;
        agentCounts.set(a, e);
      });
      if (agents.length === 5) {
        const sorted = agents.sort((x, y) => x.localeCompare(y));
        const compKey = (entry.mapName || "?") + "|" + sorted.join(",");
        const c = comps.get(compKey) || { mapName: entry.mapName || "", agents: sorted, played: 0, wins: 0 };
        c.played += 1;
        if (won) c.wins += 1;
        comps.set(compKey, c);
      }
    });
  });
  return {
    maps,
    agents: [...agentCounts.values()]
      .map((e) => ({ ...e, pickRate: maps ? e.picks / maps : 0, winRate: e.picks ? e.wins / e.picks : 0 }))
      .sort((a, b) => b.picks - a.picks || a.agent.localeCompare(b.agent)),
    // compo la plus jouée sur chaque map
    comps: [...comps.values()]
      .sort((a, b) => b.played - a.played || b.wins - a.wins)
      .filter((c, i, list) => list.findIndex((x) => x.mapName === c.mapName) === i)
      .sort((a, b) => b.played - a.played || a.mapName.localeCompare(b.mapName)),
  };
}

// ---------- forme récente ----------
// history : historique Elo (équipe ou joueur). Renvoie les n derniers matchs (le plus récent
// en dernier), le bilan et la série en cours.
export function recentForm(history, n = 10) {
  const matches = (history || []).filter((h) => h.type === "match");
  const last = matches.slice(-n);
  let streak = 0;
  const lastResult = matches.length ? matches[matches.length - 1].result : null;
  for (let i = matches.length - 1; i >= 0 && matches[i].result === lastResult; i -= 1) streak += 1;
  return {
    results: last,
    wins: last.filter((h) => h.result === "W").length,
    draws: last.filter((h) => h.result === "D").length,
    losses: last.filter((h) => h.result === "L").length,
    streak: lastResult ? { result: lastResult, count: streak } : null,
    eloChange: last.reduce((s, h) => s + num(h.delta), 0),
  };
}

// ---------- courbes ----------
// Elo d'une équipe après chaque match : force du roster aligné avant le match + variation.
export function teamEloSeries(history) {
  return (history || [])
    .filter((h) => h.type === "match" && Number.isFinite(h.strengthBefore))
    .map((h) => ({
      value: h.strengthBefore + num(h.delta),
      date: h.date || "", matchId: h.matchId, result: h.result,
      label: `${resultWord(h.result)} vs ${h.opponentName}`,
      sub: `${h.tournamentName} · ${h.matchLabel || ""}`,
    }));
}

// Elo d'un joueur après chaque match ou trophée
export function playerEloSeries(history) {
  return (history || [])
    .filter((h) => Number.isFinite(h.eloAfter))
    .map((h) => ({
      value: h.eloAfter,
      date: h.date || "", matchId: h.matchId || null, result: h.result || null,
      label: h.type === "trophy" ? `Trophée ${h.tournamentType}` : `${resultWord(h.result)} vs ${h.opponentName}`,
      sub: `${h.tournamentName}${h.matchLabel ? " · " + h.matchLabel : ""}`,
    }));
}

// Rating d'un joueur match par match (matchs où le Rating a été saisi)
export function playerRatingSeries(playerId, tournaments) {
  return playerMatches(playerId, tournaments)
    .filter(({ row }) => hasValue(row?.rating))
    .map(({ t, m, team, opponent, result }) => ({
      value: num(m.stats[playerId].rating),
      date: m.date || t.date || "", matchId: m.id, result,
      label: `${team?.name || "?"} vs ${opponent?.name || "?"}`,
      sub: `${t.name} · ${m.label || ""}`,
    }));
}

// Matchs joués par un joueur : { t, m, side, team, opponent, row, won }
export function playerMatches(playerId, tournaments) {
  const out = [];
  chronologicalMatches(tournaments).forEach(({ t, m }) => {
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    const p = computeParticipation(m, teamA, teamB).get(playerId);
    if (!p || !p.side) return;
    const team = p.side === "A" ? teamA : teamB;
    const opponent = p.side === "A" ? teamB : teamA;
    const result = team ? matchResultFor(m, team.id) : null;
    out.push({ t, m, side: p.side, team, opponent, row: m.stats?.[playerId], result, won: result === "W" ? true : result === "L" ? false : null });
  });
  return out;
}

// ---------- splits d'un joueur ----------
// Stats regroupées par équipe (organisation) et par type de tournoi.
// matchIds (facultatif) : seulement ces matchs ; l'Elo vient toujours de tout l'historique
export function computePlayerSplits(playerId, tournaments, { matchIds = null } = {}) {
  const groups = { team: new Map(), type: new Map() };
  const eloDelta = new Map();
  (computeEloState(tournaments).players.get(playerId)?.history || []).forEach((h) => {
    if (h.type === "match") eloDelta.set(h.matchId, num(h.delta));
  });
  const add = (map, key, label, item) => {
    if (!map.has(key)) map.set(key, { key, label, stats: emptyStats(), matches: 0, wins: 0, draws: 0, losses: 0, eloDelta: 0, first: "", last: "" });
    const g = map.get(key);
    g.label = label; // garde le dernier nom utilisé
    g.matches += 1;
    if (item.won === true) g.wins += 1;
    if (item.won === false) g.losses += 1;
    if (item.result === "D") g.draws += 1;
    g.eloDelta += eloDelta.get(item.m.id) || 0;
    if (hasAnyValue(item.row)) g.stats = applyMatchToStats(g.stats, item.row);
    const d = item.m.date || item.t.date || "";
    if (d && (!g.first || d < g.first)) g.first = d;
    if (d && (!g.last || d > g.last)) g.last = d;
  };
  playerMatches(playerId, tournaments).forEach((item) => {
    if (matchIds && !matchIds.has(item.m.id)) return;
    if (item.team) add(groups.team, orgKeyOf(item.team), item.team.name, item);
    add(groups.type, item.t.type || "Autre", item.t.type || "Autre", item);
  });
  const finish = (map) => [...map.values()].map((g) => ({ ...g, winRate: winRateOf(g) }));
  return {
    byTeam: finish(groups.team).sort((a, b) => String(b.last).localeCompare(String(a.last)) || b.matches - a.matches),
    byType: finish(groups.type).sort((a, b) => b.matches - a.matches),
  };
}

// ---------- bilan d'une équipe par type de tournoi ----------
export function teamRecordByType(history) {
  const rows = new Map();
  (history || []).filter((h) => h.type === "match").forEach((h) => {
    const type = h.tournamentType || "Autre";
    const r = rows.get(type) || { type, matches: 0, wins: 0, draws: 0, losses: 0, eloDelta: 0 };
    r.matches += 1;
    if (h.result === "W") r.wins += 1;
    if (h.result === "D") r.draws += 1;
    if (h.result === "L") r.losses += 1;
    r.eloDelta += num(h.delta);
    rows.set(type, r);
  });
  return [...rows.values()].map((r) => ({ ...r, winRate: winRateOf(r) ?? 0 }))
    .sort((a, b) => b.matches - a.matches);
}
