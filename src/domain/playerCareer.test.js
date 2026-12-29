import { describe, it, expect } from "vitest";
import { playerStatSeries, rollingAverage, playerSeasonSplits, bestSeason, playerIglPeriods } from "./playerCareer.js";
import { tournamentSeasonMap, eloSnapshotOptions } from "./eloHistory.js";

const teams = [
  { id: "a", name: "DRX", playerIds: ["p1", "p2"] },
  { id: "b", name: "T1", playerIds: ["q1", "q2"] },
];
const lineups = { lineupA: ["p1", "p2"], lineupB: ["q1", "q2"] };
// scoreA/B : maps gagnées ; igl coché sur la première map
const match = (id, { iglA = null, win = true, stats = {} } = {}) => ({
  id, teamAId: "a", teamBId: "b",
  mapScores: [{ a: win ? 13 : 7, b: win ? 7 : 13, map: "Ascent", ...lineups, igl: { A: iglA, B: null } }, { a: win ? 13 : 7, b: win ? 7 : 13, map: "Bind", ...lineups }],
  stats,
});
const row = (rating, acs, kill, death, kast) => ({ rating, acs, kill, death, kast });

const tournaments = [
  { id: "c25", name: "Champions 2025", type: "Champions", finished: true, date: "2025-08-01", teams, matches: [
    match("m1", { iglA: "p1", stats: { p1: row(1.2, 240, 40, 20, 0.8) } }),
    match("m2", { iglA: "p1", win: false, stats: { p1: row(0.8, 180, 20, 40, 70) } }),
  ] },
  { id: "s26", name: "Split 1 2026", type: "Split", date: "2026-02-01", teams, matches: [
    match("m3", { iglA: "p2", stats: { p1: row(1.4, 280, 30, 15, "") } }),
    match("m4", { iglA: "p1", stats: { p1: row(1.0, 200, 20, 20, 75) } }),
  ] },
];

describe("fiche joueur : carrière", () => {
  it("courbe d'une stat : KAST en fraction ou en %, K/D calculé, valeurs manquantes ignorées", () => {
    expect(playerStatSeries("p1", tournaments, "rating").map((p) => p.value)).toEqual([1.2, 0.8, 1.4, 1.0]);
    expect(playerStatSeries("p1", tournaments, "kd").map((p) => p.value)).toEqual([2, 0.5, 2, 1]);
    expect(playerStatSeries("p1", tournaments, "kast").map((p) => p.value)).toEqual([80, 70, 75]);
    expect(playerStatSeries("p1", tournaments, "acs", { matchIds: new Set(["m4"]) }).map((p) => p.matchId)).toEqual(["m4"]);
  });
  it("moyenne glissante", () => {
    const pts = [1, 2, 3, 4].map((value) => ({ value }));
    expect(rollingAverage(pts, 3).map((p) => p.value)).toEqual([1, 1.5, 2, 3]);
  });
  it("saisons coupées aux Champions, meilleure saison au Rating", () => {
    const seasons = playerSeasonSplits("p1", tournaments, tournamentSeasonMap(tournaments), eloSnapshotOptions(tournaments).seasons.map((s) => s.year));
    expect(seasons.map((s) => [s.label, s.matches, s.wins, s.losses])).toEqual([["2026", 2, 2, 0], ["2025", 2, 1, 1]]);
    expect(bestSeason(seasons, { minRated: 2 }).label).toBe("2026");
    expect(bestSeason(seasons, { minRated: 3 })).toBe(null);
  });
  it("périodes d'IGL : coupées quand un autre joueur prend l'appel", () => {
    const periods = playerIglPeriods("p1", tournaments);
    expect(periods.map((p) => [p.teamName, p.matches, p.wins, p.losses, p.first])).toEqual([
      ["DRX", 1, 1, 0, "2026-02-01"],
      ["DRX", 2, 1, 1, "2025-08-01"],
    ]);
    expect(periods[1].rating).toBeCloseTo(1.0);
    expect(playerIglPeriods("q1", tournaments)).toEqual([]);
  });
});
