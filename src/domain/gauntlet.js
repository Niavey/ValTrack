// Gauntlet (échelle) : les équipes entrent une à une, du moins bien classé au mieux classé ;
// le vainqueur de chaque match affronte l'équipe suivante, le dernier vainqueur gagne la phase.
// Ordre des matchs : numéro écrit dans l'étiquette (« Match 3 »), sinon ordre des matchs.
import { sortTournamentMatches } from "./matchOrder.js";
import { matchCardData } from "./matchCard.js";
import { matchLine } from "./groups.js";

const numberOf = (label) => {
  const m = String(label || "").match(/(\d+)\s*$/);
  return m ? Number(m[1]) : null;
};

// { steps: [{ step, matchId, label, a, b, winnerId, carried (id de l'équipe venue du match précédent) }], champion }
export function buildGauntlet(t) {
  const name = (id) => t.teams.find((x) => x.id === id)?.name || "?";
  const sorted = sortTournamentMatches(t.matches || [], t.date)
    .map((m, i) => ({ m, n: numberOf(m.label), i }))
    .sort((x, y) => (x.n ?? 1e6 + x.i) - (y.n ?? 1e6 + y.i));
  let previousWinner = null;
  const steps = sorted.map(({ m }, i) => {
    const line = matchLine(m);
    const step = {
      step: i + 1, matchId: m.id, label: m.fullLabel || m.label, winnerId: line.winner || null, card: matchCardData(t, m),
      a: { id: m.teamAId, name: name(m.teamAId), score: line.mapsA },
      b: { id: m.teamBId, name: name(m.teamBId), score: line.mapsB },
      carried: previousWinner && [m.teamAId, m.teamBId].includes(previousWinner) ? previousWinner : null,
    };
    previousWinner = step.winnerId;
    return step;
  });
  const last = steps[steps.length - 1];
  return { steps, champion: last?.winnerId ? { id: last.winnerId, name: name(last.winnerId) } : null };
}
