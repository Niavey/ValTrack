import { describe, it, expect } from "vitest";
import { percentile, scoutValues, scoutPlayers, ratingsBySeason, seasonProgression } from "./scouting.js";

const stats = (match, rating, extra = {}) => ({ match, rating, _ratingCount: match, round: match * 24, kill: 20 * match, death: 15 * match, fk: 3 * match, fd: 2 * match, ...extra });
const duel = (playerId, n = 6) => Array.from({ length: n }, (_, i) => ({ playerId, matchId: `m${i}`, agent: "Jett", role: "duelist" }));
const smoke = (playerId, n = 6) => Array.from({ length: n }, (_, i) => ({ playerId, matchId: `m${i}`, agent: "Omen", role: "controller" }));

describe("scouting", () => {
  it("percentile : part des valeurs inférieures, égalités pour moitié, null si groupe trop petit", () => {
    expect(percentile(3, [1, 2, 3, 4, 5])).toBe(50);
    expect(percentile(5, [1, 2, 3, 4, 5])).toBe(100);
    expect(percentile(1, [1, 2, 3, 4, 5])).toBe(0);
    expect(percentile(2, [2, 2, 1])).toBe(75);
    expect(percentile(2, [2])).toBe(null);
    expect(percentile(null, [1, 2])).toBe(null);
  });
  it("valeurs d'un joueur : stats par match, KAST en %", () => {
    const v = scoutValues(stats(10, 1.2, { kast: 0.74 }));
    expect(v).toMatchObject({ matches: 10, rating: 1.2, fkPerMatch: 3, fkDiffPerMatch: 1, kast: 74 });
    expect(v.kd).toBeCloseTo(20 / 15);
    expect(v.clutchPct).toBe(null);
  });
  it("percentiles calculés parmi le même rôle, avant les filtres de nationalité / équipe", () => {
    const players = [
      { id: "a", name: "A", nationality: "fr", stats: stats(12, 1.3), teamHistory: [{ team: "X", until: "2026-01-01" }] },
      { id: "b", name: "B", nationality: "de", stats: stats(12, 1.1), teamHistory: [{ team: "Y" }] },
      { id: "c", name: "C", nationality: "fr", stats: stats(12, 0.9), teamHistory: [{ team: "Z" }] },
      { id: "s", name: "S", nationality: "fr", stats: stats(12, 0.8) }, // smoker, seul de son rôle
      { id: "few", name: "F", stats: stats(3, 2.0) }, // trop peu de matchs
    ];
    const plays = [...duel("a"), ...duel("b"), ...duel("c"), ...smoke("s"), ...duel("few")];
    const all = scoutPlayers(players, plays, null, { minMatches: 10 });
    expect(all.map((x) => x.id)).toEqual(["a", "b", "c", "s"]);
    expect(all.find((x) => x.id === "a").pct.rating).toBe(100);
    expect(all.find((x) => x.id === "b").pct.rating).toBe(50);
    expect(all.find((x) => x.id === "s").pct.rating).toBe(null);
    // filtre de nationalité : le percentile de C reste calculé parmi les 3 duellistes
    const fr = scoutPlayers(players, plays, null, { minMatches: 10, role: "duelist", nationality: "fr" });
    expect(fr.map((x) => [x.id, x.pct.rating])).toEqual([["a", 100], ["c", 0]]);
    // sans équipe : A (équipe quittée) et S (aucun historique)
    expect(scoutPlayers(players, plays, null, { minMatches: 10, freeAgentsOnly: true }).map((x) => x.id)).toEqual(["a", "s"]);
  });
  it("progression : saison en cours moins la précédente", () => {
    const teams = [{ id: "a", name: "DRX", playerIds: ["p1"] }, { id: "b", name: "T1", playerIds: ["q1"] }];
    const m = (id, r) => ({ id, teamAId: "a", teamBId: "b", mapScores: [{ a: 13, b: 5 }], stats: { p1: { rating: r }, q1: { rating: 1 } } });
    const tournaments = [
      { id: "c", name: "Champions", type: "Champions", finished: true, date: "2025-08-01", teams, matches: [m("m1", 1.0), m("m2", 1.1), m("m3", 0.9)] },
      { id: "s", name: "Split", type: "Split", date: "2026-02-01", teams, matches: [m("m4", 1.2), m("m5", 1.3), m("m6", 1.1)] },
    ];
    const prog = seasonProgression("p1", ratingsBySeason(tournaments));
    expect(prog).toMatchObject({ current: "2026", previous: "2025" });
    expect(prog.delta).toBeCloseTo(0.2);
    expect(seasonProgression("p1", ratingsBySeason(tournaments), { minMatches: 4 }).delta).toBe(null);
  });
});
