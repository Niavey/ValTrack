// Phase suisse : bilans, qualifiées / éliminées selon les seuils réglés, classement et rondes.
// Les matchs suisses sont reconnus à leur étiquette (« Suisse — Ronde 3 », « Swiss R2 ») ; sans
// numéro, la ronde est déduite de l'ordre des matchs de chaque équipe.
import { parseStage } from "./bracket.js";
import { sortTournamentMatches } from "./matchOrder.js";
import { matchCardData } from "./matchCard.js";
import { matchLine } from "./groups.js";
import { swissPhaseOf } from "./phases.js";
import { teamNation } from "./teamNation.js";

const emptyRow = (team) => ({
  teamId: team.id, name: team.name, played: 0, wins: 0, draws: 0, losses: 0,
  mapsW: 0, mapsL: 0, roundsW: 0, roundsL: 0, results: [],
});
const recordText = (r) => (r.draws ? `${r.wins}-${r.draws}-${r.losses}` : `${r.wins}-${r.losses}`);

// matchs suisses dans l'ordre, avec leur ronde (écrite ou déduite)
// scoped : tous les matchs donnés appartiennent à la phase suisse (phase d'un tournoi)
const writtenRound = (label) => {
  const s = String(label || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const r = s.match(/\b(?:ronde|round|tour|r)\s?(\d+)\b/);
  return r ? Number(r[1]) : null;
};
export function swissMatches(t, scoped = false) {
  const list = sortTournamentMatches(t.matches || [], t.date).filter((m) => scoped || parseStage(m.label).stage === "swiss");
  const seen = new Map(); // équipe → nombre de matchs suisses déjà joués
  const withRound = list.map((m) => {
    const written = scoped ? writtenRound(m.label) : parseStage(m.label).round;
    const inferred = Math.max(seen.get(m.teamAId) || 0, seen.get(m.teamBId) || 0) + 1;
    [m.teamAId, m.teamBId].forEach((id) => seen.set(id, (seen.get(id) || 0) + 1));
    return { match: m, round: written || inferred };
  });
  return withRound.sort((x, y) => x.round - y.round);
}

// tableau suisse : { rows, rounds, wins, losses, bestOf, matches } ou null sans match suisse
//   rows : stats, results [{ round, matchId, opponentId, opponentName, result W|D|L }], buchholz,
//          status (qualified | eliminated | null), nation, rank, mapDiff, roundDiff, record
//   rounds : [{ round, buckets: [{ record, matches: [{ matchId, a, b, scoreA, scoreB, winnerId, draw }] }] }]
// opts (phase d'un tournoi) : { scoped: tous les matchs donnés sont suisses, phase: ses réglages }
export function buildSwissStandings(t, players = [], opts = {}) {
  const list = swissMatches(t, !!opts.scoped);
  if (!list.length) return null;
  const phase = opts.phase || swissPhaseOf(t) || { wins: 3, losses: 3, bestOf: 3 };
  const playersById = new Map(players.map((p) => [p.id, p]));
  const teamOf = (id) => t.teams.find((x) => x.id === id);
  const rows = new Map();
  const rowOf = (id) => {
    if (!rows.has(id)) {
      const team = teamOf(id);
      if (!team) return null;
      rows.set(id, { ...emptyRow(team), nation: teamNation(team, playersById) });
    }
    return rows.get(id);
  };
  const rounds = new Map();
  list.forEach(({ match: m, round }) => {
    const a = rowOf(m.teamAId), b = rowOf(m.teamBId);
    if (!a || !b) return;
    const line = matchLine(m);
    // bilan des deux équipes avant ce match (sert à ranger le match dans sa ronde)
    const before = [a, b].map(recordText).sort().reverse()[0];
    if (!rounds.has(round)) rounds.set(round, new Map());
    const buckets = rounds.get(round);
    if (!buckets.has(before)) buckets.set(before, []);
    const resA = line.draw ? "D" : line.winner === m.teamAId ? "W" : line.winner === m.teamBId ? "L" : null;
    buckets.get(before).push({ matchId: m.id, a: a.teamId, b: b.teamId, aName: a.name, bName: b.name, scoreA: line.mapsA, scoreB: line.mapsB, winnerId: line.winner || null, draw: line.draw, card: matchCardData(t, m) });
    if (!resA) return; // résultat inconnu : pas compté dans les bilans
    const resB = resA === "W" ? "L" : resA === "L" ? "W" : "D";
    const apply = (row, opp, res, mapsW, mapsL, roundsW, roundsL) => {
      row.played += 1;
      row[res === "W" ? "wins" : res === "L" ? "losses" : "draws"] += 1;
      row.mapsW += mapsW; row.mapsL += mapsL; row.roundsW += roundsW; row.roundsL += roundsL;
      row.results.push({ round, matchId: m.id, opponentId: opp.teamId, opponentName: opp.name, result: res });
    };
    apply(a, b, resA, line.mapsA, line.mapsB, line.roundsA, line.roundsB);
    apply(b, a, resB, line.mapsB, line.mapsA, line.roundsB, line.roundsA);
  });
  const all = [...rows.values()];
  // Buchholz : somme (victoires − défaites) des adversaires rencontrés
  all.forEach((r) => {
    r.buchholz = r.results.reduce((s, x) => { const o = rows.get(x.opponentId); return s + (o ? o.wins - o.losses : 0); }, 0);
    const team = teamOf(r.teamId);
    r.status = r.wins >= phase.wins ? "qualified" : r.losses >= phase.losses || team?.eliminated ? "eliminated" : null;
    r.record = recordText(r);
  });
  const key = (r) => [r.wins, -r.losses, r.buchholz, r.mapsW - r.mapsL, r.roundsW - r.roundsL];
  const cmp = (x, y) => { const a = key(x), b = key(y); for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return b[i] - a[i]; return x.name.localeCompare(y.name, "fr"); };
  const ranked = all.sort(cmp).map((r, i) => ({ ...r, rank: i + 1, mapDiff: r.mapsW - r.mapsL, roundDiff: r.roundsW - r.roundsL }));
  const recordOrder = (rec) => { const [w, ...rest] = rec.split("-").map(Number); return [w, -rest[rest.length - 1]]; };
  return {
    rows: ranked,
    rounds: [...rounds.entries()].sort(([x], [y]) => x - y).map(([round, buckets]) => ({
      round,
      buckets: [...buckets.entries()]
        .sort(([x], [y]) => { const a = recordOrder(x), b = recordOrder(y); return b[0] - a[0] || b[1] - a[1]; })
        .map(([record, matches]) => ({ record, matches })),
    })),
    wins: phase.wins, losses: phase.losses, bestOf: phase.bestOf, matches: list.length,
  };
}
