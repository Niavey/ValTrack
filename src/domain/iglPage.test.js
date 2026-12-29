import { describe, it, expect } from "vitest";
import { collectIglLeaders, iglTeammates } from "./iglPage.js";
import { orgKeyOf } from "./elo.js";

const drx = { id: "a", name: "DRX", playerIds: ["p1", "p2", "p3"] };
const t1 = { id: "b", name: "T1", playerIds: ["q1", "q2"] };
const lineups = { lineupA: ["p1", "p2"], lineupB: ["q1", "q2"] };
const match = (id, iglA, { win = true, stats = {}, lineupA = lineups.lineupA } = {}) => ({
  id, teamAId: "a", teamBId: "b", stats,
  mapScores: [
    { a: win ? 13 : 5, b: win ? 5 : 13, map: "Ascent", ...lineups, lineupA, igl: { A: iglA, B: "q1" } },
    { a: win ? 13 : 5, b: win ? 5 : 13, map: "Bind", ...lineups, lineupA },
  ],
});
const tournaments = [
  { id: "x", name: "Split", type: "Split", date: "2026-01-01", finished: true, winnerTeamId: "a", teams: [drx, t1], matches: [
    match("m1", "p1", { stats: { p2: { rating: 1.3 }, p1: { rating: 1.0 } } }),
    match("m2", "p1", { win: false, stats: { p2: { rating: 0.9 } } }),
  ] },
  { id: "y", name: "Masters", type: "Masters", date: "2026-03-01", teams: [drx, t1], matches: [
    match("m3", "p2", { stats: { p2: { rating: 1.5 } } }),
    match("m4", "p1", { stats: { p2: { rating: 1.1 } } }),
  ] },
];

describe("page IGL", () => {
  it("liste : bilan, maps, périodes coupées quand un autre mène, titres", () => {
    const list = collectIglLeaders(tournaments);
    const p1 = list.find((x) => x.id === "p1");
    expect(p1).toMatchObject({ matches: 3, maps: 6, wins: 2, losses: 1, periods: 2, first: "2026-01-01", last: "2026-03-01" });
    expect(p1.titles.map((x) => x.tournamentId)).toEqual(["x"]);
    expect(p1.teams).toEqual([{ org: orgKeyOf(drx), name: "DRX", matches: 3, first: "2026-01-01", last: "2026-03-01" }]);
    expect(p1.rating).toBe(1.0);
    expect(list.find((x) => x.id === "q1")).toMatchObject({ matches: 4, periods: 1, losses: 3, titles: [] });
    // période : seulement ces matchs
    expect(collectIglLeaders(tournaments, { matchIds: new Set(["m4"]) }).find((x) => x.id === "p1")).toMatchObject({ matches: 1, periods: 1, titles: [] });
  });
  it("coéquipiers : Rating sous son appel et sans lui", () => {
    const mates = iglTeammates("p1", tournaments);
    expect(mates.map((x) => x.id)).toEqual(["p2"]);
    expect(mates[0]).toMatchObject({ matches: 3, wins: 2, losses: 1, matchesWithout: 1 });
    expect(mates[0].ratingUnder).toBeCloseTo((1.3 + 0.9 + 1.1) / 3);
    expect(mates[0].ratingWithout).toBe(1.5);
  });
});
