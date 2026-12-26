// Groupes GSL : 4 équipes, mini double élimination en 5 matchs
//   2 matchs d'ouverture → match des gagnants (1er) et match d'élimination (4e : le perdant)
//   → match décisif entre le perdant des gagnants et le vainqueur de l'élimination (2e / 3e)
// Le rôle d'un match est lu dans son étiquette (« Ouverture 1 », « Match des gagnants »,
// « Match d'élimination », « Match décisif ») ; sinon il est déduit des équipes qui s'affrontent.
import { sortTournamentMatches } from "./matchOrder.js";
import { matchLine } from "./groups.js";
import { poolLetter } from "./bracket.js";
import { gslRoleOf } from "./phases.js";
import { teamNation } from "./teamNation.js";

const box = (t, m) => {
  const line = matchLine(m);
  const name = (id) => t.teams.find((x) => x.id === id)?.name || "?";
  return {
    matchId: m.id, label: m.fullLabel || m.label, winnerId: line.winner || null,
    a: { id: m.teamAId, name: name(m.teamAId), score: line.mapsA },
    b: { id: m.teamBId, name: name(m.teamBId), score: line.mapsB },
  };
};
const loserOf = (b) => (b && b.winnerId ? (b.winnerId === b.a.id ? b.b.id : b.a.id) : null);
const teamsOf = (b) => [b.a.id, b.b.id];
const same = (b, ids) => ids.length === 2 && teamsOf(b).every((id) => ids.includes(id));

// rôles des matchs d'un groupe : { opening: [box, box], winners, elimination, decider }
export function gslSlots(t, matches) {
  const boxes = sortTournamentMatches(matches, t.date).map((m) => ({ ...box(t, m), role: gslRoleOf(m.label) }));
  const slots = { opening: boxes.filter((b) => b.role === "gsl-opening"), winners: null, elimination: null, decider: null };
  boxes.forEach((b) => {
    if (b.role === "gsl-winners") slots.winners = b;
    if (b.role === "gsl-elimination") slots.elimination = b;
    if (b.role === "gsl-decider") slots.decider = b;
  });
  const rest = boxes.filter((b) => !b.role);
  // sans étiquette : les premiers matchs sont les ouvertures
  while (slots.opening.length < 2 && rest.length) slots.opening.push(rest.shift());
  const winnersIds = slots.opening.map((b) => b.winnerId).filter(Boolean);
  const losersIds = slots.opening.map(loserOf).filter(Boolean);
  rest.slice().forEach((b) => {
    if (!slots.winners && same(b, winnersIds)) slots.winners = b;
    else if (!slots.elimination && same(b, losersIds)) slots.elimination = b;
    else return;
    rest.splice(rest.indexOf(b), 1);
  });
  if (!slots.decider && rest.length) slots.decider = rest.shift();
  slots.extra = rest; // matchs en trop (étiquette à corriger)
  return slots;
}

// classement d'un groupe : 1er vainqueur des gagnants, 2e vainqueur du décisif, 3e perdant du
// décisif, 4e perdant de l'élimination ; places inconnues tant que les matchs ne sont pas joués
export function gslPlacements(slots) {
  const place = new Map();
  if (slots.winners?.winnerId) place.set(slots.winners.winnerId, 1);
  if (slots.decider?.winnerId) { place.set(slots.decider.winnerId, 2); place.set(loserOf(slots.decider), 3); }
  if (slots.elimination?.winnerId) place.set(loserOf(slots.elimination), 4);
  return place;
}

// groupes GSL d'une phase : [{ pool, title, slots, rows, matches }]
//   rows : équipes du groupe avec place (1–4 ou null), bilan, maps, rounds, status, nation
export function buildGslGroups(t, players = [], opts = {}) {
  const playersById = new Map(players.map((p) => [p.id, p]));
  const qualifiers = opts.qualifiers ?? 2;
  const pools = new Map();
  (t.matches || []).forEach((m) => {
    const pool = poolLetter(m.label);
    if (!pools.has(pool)) pools.set(pool, []);
    pools.get(pool).push(m);
  });
  return [...pools.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([pool, matches]) => {
    const slots = gslSlots(t, matches);
    const place = gslPlacements(slots);
    const rows = new Map();
    matches.forEach((m) => {
      const line = matchLine(m);
      [[m.teamAId, line.mapsA, line.mapsB, line.roundsA, line.roundsB], [m.teamBId, line.mapsB, line.mapsA, line.roundsB, line.roundsA]].forEach(([id, mw, ml, rw, rl]) => {
        const team = t.teams.find((x) => x.id === id);
        if (!team) return;
        if (!rows.has(id)) rows.set(id, { teamId: id, name: team.name, wins: 0, losses: 0, mapsW: 0, mapsL: 0, roundsW: 0, roundsL: 0, nation: teamNation(team, playersById), eliminated: !!team.eliminated });
        const r = rows.get(id);
        if (!line.winner) return;
        r[line.winner === id ? "wins" : "losses"] += 1;
        r.mapsW += mw; r.mapsL += ml; r.roundsW += rw; r.roundsL += rl;
      });
    });
    const list = [...rows.values()].map((r) => {
      const rank = place.get(r.teamId) ?? null;
      const inNext = opts.nextTeams?.has(r.teamId);
      const status = inNext || (rank && rank <= qualifiers) ? "qualified" : (rank && rank > qualifiers) || r.eliminated ? "eliminated" : null;
      return { ...r, rank, status, mapDiff: r.mapsW - r.mapsL, roundDiff: r.roundsW - r.roundsL, record: `${r.wins}-${r.losses}` };
    }).sort((x, y) => (x.rank ?? 9) - (y.rank ?? 9) || y.wins - x.wins || x.losses - y.losses || x.name.localeCompare(y.name, "fr"));
    return { pool, title: pool ? `Groupe ${pool}` : "Groupe", slots, rows: list, matches: matches.length, qualifiers };
  });
}
