import { describe, it, expect } from "vitest";
import { computeTournamentPlayers, tournamentMvp, tournamentAllStar, computeTournamentTeams } from "./tournamentSummary.js";
import { collectAgentPlays } from "./agents.js";

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const AG = ["Omen", "Jett", "Sova", "Killjoy", "Skye"]; // smoker, duelliste, initiateur, sentinelle, initiateur
const agents = (ids) => Object.fromEntries(ids.map((id, i) => [id, AG[i]]));
const rating = (base) => Object.fromEntries([...five("d"), ...five("t")].map((id, i) => [id, { rating: base + i * 0.02, acs: 200 }]));
const map = (a, b) => ({ a, b, map: "Ascent", lineupA: five("d"), lineupB: five("t"), agents: { ...agents(five("d")), ...agents(five("t")) } });
const matches = [1, 2, 3].map((k) => ({
  id: "m" + k, label: "M" + k, teamAId: "A", teamBId: "B", stats: rating(0.9),
  mapScores: [map(13, 7), map(13, 9)],
}));
const t = {
  id: "t", name: "Masters", type: "Masters", date: "2025-03-01", finished: true, winnerTeamId: "A",
  teams: [{ id: "A", name: "DRX", playerIds: five("d") }, { id: "B", name: "T1", playerIds: five("t") }], matches,
};

describe("résumé de tournoi", () => {
  const players = computeTournamentPlayers(t);
  it("stats cumulées des joueurs sur le tournoi", () => {
    const d1 = players.find((r) => r.id === "d1");
    expect(d1).toMatchObject({ teamId: "A", matches: 3, maps: 6, wins: 3, teamMatches: 3 });
    expect(Number(d1.stats.rating)).toBeCloseTo(0.9);
  });
  it("MVP du tournoi : meilleur Rating de l'équipe gagnante", () => {
    // les T1 ont de meilleurs Ratings, mais le MVP vient de l'équipe championne
    expect(tournamentMvp(t, players).id).toBe("d5");
    expect(tournamentMvp({ ...t, winnerTeamId: null }, players)).toBe(null);
  });
  it("MVP : il faut un Rating saisi sur au moins 70 % de ses matchs", () => {
    // d5 n'a son (très bon) Rating que sur 1 match sur 3 : d4 passe devant
    const partial = { ...t, matches: t.matches.map((m, k) => (k === 0
      ? { ...m, stats: { ...m.stats, d5: { rating: 1.9, acs: 300 } } }
      : { ...m, stats: { ...m.stats, d5: { acs: 200 } } })) };
    expect(tournamentMvp(partial).id).toBe("d4");
  });
  it("équipe-type : le meilleur joueur à chaque poste", () => {
    const best = tournamentAllStar(t, collectAgentPlays([t]), players);
    const bySlot = Object.fromEntries(best.slots.map((s) => [s.slot, s.member?.id]));
    expect(bySlot).toEqual({ controller: "t1", duelist: "t2", initiator: "t5", sentinel: "t4", flex: "t3" });
  });
  it("bilan des équipes", () => {
    const [first, second] = computeTournamentTeams(t, [t]);
    expect(first).toMatchObject({ name: "DRX", winner: true, wins: 3, losses: 0, mapsWon: 6, mapsLost: 0, roundDiff: 6 * 13 - 3 * 16 });
    expect(first.eloChange).toBeGreaterThan(0);
    expect(second.eloChange).toBeLessThan(0);
  });
});
