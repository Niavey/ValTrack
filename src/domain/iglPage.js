// Page IGL : tous les IGL (celui qui mène l'équipe sur un match : coché dans le match, sinon
// IGL du tournoi — voir effectiveMatchIgl) et la fiche de chacun.
import { num } from "./stats.js";
import { chronologicalTournaments, computeEloState, matchResultFor, orgKeyOf, winRateOf } from "./elo.js";
import { computeParticipation, isPlayedMap } from "./participation.js";
import { effectiveMatchIgl } from "./igl.js";
import { isTournamentWinner } from "./winners.js";

const hasValue = (v) => v !== "" && v !== undefined && v !== null;
const ratingOf = (m, id) => (hasValue(m.stats?.[id]?.rating) ? num(m.stats[id].rating) : null);

// parcourt chaque match (ordre chronologique) avec ses deux côtés : { t, m, sides: [{ side, team, leader, players }] }
function eachMatch(tournaments, matchIds, fn) {
  chronologicalTournaments(tournaments).forEach((t) => {
    (t.matches || []).forEach((m) => {
      if (matchIds && !matchIds.has(m.id)) return;
      const teamA = t.teams.find((x) => x.id === m.teamAId);
      const teamB = t.teams.find((x) => x.id === m.teamBId);
      const igl = effectiveMatchIgl(m, teamA, teamB);
      const part = computeParticipation(m, teamA, teamB);
      const sides = [["A", teamA], ["B", teamB]].map(([side, team]) => ({
        side, team, leader: igl[side] || null,
        players: [...part].filter(([, p]) => p.side === side).map(([id]) => id),
      }));
      fn({ t, m, sides });
    });
    fn({ t, end: true });
  });
}

// Liste des IGL. Une période d'IGL : matchs consécutifs (parmi ceux du joueur) où il mène la
// même organisation ; elle s'arrête s'il joue un match sans mener ou change d'organisation.
// Titre : tournoi gagné par l'équipe dont il a mené la majorité des matchs de ce tournoi.
export function collectIglLeaders(tournaments, { matchIds = null } = {}) {
  const eloDelta = new Map(); // `${org}|${matchId}` → delta
  computeEloState(tournaments).teams.forEach((entry, org) => (entry.history || []).forEach((h) => {
    if (h.type === "match") eloDelta.set(`${org}|${h.matchId}`, num(h.delta));
  }));
  const leaders = new Map();
  const open = new Map(); // playerId → org de sa période d'IGL en cours
  let ledInTournament = new Map(); // teamId → Map(leader → matchs)
  const entry = (id) => {
    if (!leaders.has(id)) leaders.set(id, { id, matches: 0, maps: 0, wins: 0, draws: 0, losses: 0, eloDelta: 0, periods: 0, titles: [], teams: new Map(), first: "", last: "", ratingSum: 0, rated: 0 });
    return leaders.get(id);
  };
  eachMatch(tournaments, matchIds, ({ t, m, sides, end }) => {
    if (end) {
      ledInTournament.forEach((counts, teamId) => {
        if (!isTournamentWinner(t, teamId)) return;
        const [best] = [...counts].sort((a, b) => b[1] - a[1]);
        if (best && leaders.has(best[0])) leaders.get(best[0]).titles.push({ tournamentId: t.id, tournamentName: t.name, type: t.type });
      });
      ledInTournament = new Map();
      return;
    }
    const d = m.date || t.date || "";
    sides.forEach(({ team, leader, players }) => {
      if (!team) return;
      const org = orgKeyOf(team);
      // périodes : un joueur de ce côté qui ne mène pas (ou plus cette organisation) ferme la sienne
      players.forEach((id) => { if (id !== leader || open.get(id) !== org) open.delete(id); });
      if (!leader) return;
      const e = entry(leader);
      if (open.get(leader) !== org) { e.periods += 1; open.set(leader, org); }
      e.matches += 1;
      e.maps += (m.mapScores || []).filter(isPlayedMap).length;
      const result = matchResultFor(m, team.id);
      if (result === "W") e.wins += 1; else if (result === "L") e.losses += 1; else if (result === "D") e.draws += 1;
      e.eloDelta += eloDelta.get(`${org}|${m.id}`) || 0;
      const r = ratingOf(m, leader);
      if (r !== null) { e.ratingSum += r; e.rated += 1; }
      const tm = e.teams.get(org) || { org, name: team.name, matches: 0, first: d, last: d };
      tm.name = team.name; tm.matches += 1;
      if (d && (!tm.first || d < tm.first)) tm.first = d;
      if (d && (!tm.last || d > tm.last)) tm.last = d;
      e.teams.set(org, tm);
      if (d && (!e.first || d < e.first)) e.first = d;
      if (d && (!e.last || d > e.last)) e.last = d;
      const counts = ledInTournament.get(team.id) || new Map();
      counts.set(leader, (counts.get(leader) || 0) + 1);
      ledInTournament.set(team.id, counts);
    });
  });
  return [...leaders.values()].map(({ ratingSum, rated, teams, ...rest }) => ({
    ...rest,
    winRate: winRateOf(rest),
    rating: rated ? ratingSum / rated : null,
    teams: [...teams.values()].sort((a, b) => String(a.first).localeCompare(String(b.first))),
  })).sort((a, b) => b.matches - a.matches || String(b.last).localeCompare(String(a.last)));
}

// Coéquipiers d'un IGL : Rating sous son appel (matchs où il les mène) et sans lui (leurs autres
// matchs, où il ne mène pas leur équipe). Les plus fréquents d'abord.
export function iglTeammates(leaderId, tournaments, { matchIds = null, minMatches = 1 } = {}) {
  const mates = new Map();
  const mate = (id) => {
    if (!mates.has(id)) mates.set(id, { id, under: { matches: 0, wins: 0, losses: 0, draws: 0, ratingSum: 0, rated: 0 }, without: { matches: 0, ratingSum: 0, rated: 0 } });
    return mates.get(id);
  };
  // 1) matchs menés : qui étaient ses coéquipiers
  const ledMatch = new Set();
  eachMatch(tournaments, matchIds, ({ m, sides, end }) => {
    if (end) return;
    sides.forEach(({ team, leader, players }) => {
      if (leader !== leaderId || !team) return;
      ledMatch.add(`${m.id}|${team.id}`);
      const result = matchResultFor(m, team.id);
      players.filter((id) => id !== leaderId).forEach((id) => {
        const u = mate(id).under;
        u.matches += 1;
        if (result === "W") u.wins += 1; else if (result === "L") u.losses += 1; else if (result === "D") u.draws += 1;
        const r = ratingOf(m, id);
        if (r !== null) { u.ratingSum += r; u.rated += 1; }
      });
    });
  });
  // 2) les autres matchs de ces coéquipiers
  eachMatch(tournaments, matchIds, ({ m, sides, end }) => {
    if (end) return;
    sides.forEach(({ team, players }) => {
      if (!team || ledMatch.has(`${m.id}|${team.id}`)) return;
      players.forEach((id) => {
        if (!mates.has(id)) return;
        const w = mates.get(id).without;
        w.matches += 1;
        const r = ratingOf(m, id);
        if (r !== null) { w.ratingSum += r; w.rated += 1; }
      });
    });
  });
  const avg = (x) => (x.rated ? x.ratingSum / x.rated : null);
  return [...mates.values()]
    .filter((x) => x.under.matches >= minMatches)
    .map((x) => ({
      id: x.id,
      matches: x.under.matches, wins: x.under.wins, draws: x.under.draws, losses: x.under.losses,
      winRate: winRateOf(x.under),
      ratingUnder: avg(x.under), ratingWithout: avg(x.without), matchesWithout: x.without.matches,
    }))
    .sort((a, b) => b.matches - a.matches);
}
