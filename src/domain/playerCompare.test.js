import { describe, it, expect } from "vitest";
import { playerCompareValues, rowWinner, sharedMatches, commonMaps, compareAgents, COMPARE_ROWS, COMPARE_GROUPS, rowGap,
  playerMatchSeries, ratingRegularity, recentForm, ratingBySeason, seasonsSideBySide, playstyle } from "./playerCompare.js";
import { tournamentSeasonMap } from "./eloHistory.js";

// d1, d2 chez DRX ; t1 chez T1. d2 passe chez T1 dans le second tournoi.
const drx = { id: "a", name: "DRX", playerIds: ["d1", "d2"] };
const t1 = { id: "b", name: "T1", playerIds: ["t1"] };
const drx2 = { id: "a", name: "DRX", playerIds: ["d1"] };
const t12 = { id: "b", name: "T1", playerIds: ["t1", "d2"] };
const map = (name, a, b) => ({ map: name, a, b });
const tournaments = [
  { id: "x", name: "Split 1", type: "Split", date: "2026-01-01", teams: [drx, t1], matches: [
    { id: "m1", teamAId: "a", teamBId: "b", mapScores: [map("Ascent", 13, 5), map("Bind", 13, 9)],
      stats: { d1: { rating: 1.4, acs: 260, kill: 40, death: 20, fk: 6, fd: 2 }, d2: { rating: 1.0, acs: 200, kill: 30, death: 30, fk: 2, fd: 4 }, t1: { rating: 0.8 } } },
    { id: "m2", teamAId: "b", teamBId: "a", mapScores: [map("Ascent", 13, 7), map("Haven", 13, 11)],
      stats: { d1: { rating: 1.0, acs: 220, kill: 30, death: 30, fk: 4, fd: 4 }, d2: { rating: 0.9, acs: 180, kill: 20, death: 30, fk: 2, fd: 2 } } },
  ] },
  { id: "y", name: "Split 2", type: "Split", date: "2026-02-01", teams: [drx2, t12], matches: [
    { id: "m3", teamAId: "a", teamBId: "b", mapScores: [map("Ascent", 13, 3), map("Bind", 9, 13), map("Haven", 13, 10)],
      stats: { d1: { rating: 1.2, acs: 240, kill: 50, death: 40, fk: 5, fd: 5 }, d2: { rating: 1.1, acs: 230, kill: 45, death: 44, fk: 3, fd: 3 } } },
  ] },
];
const d1 = { id: "d1", name: "Alpha", stats: { elo: 1620, match: 10, rating: 1.25, acs: 250, kill: 200, death: 150, assist: 50, fk: 40, fd: 20, kast: 0.75 } };

describe("comparateur : valeurs d'un joueur", () => {
  it("carrière : stats du profil, bilan d'après les matchs", () => {
    const v = playerCompareValues(d1, tournaments).values;
    expect(v).toMatchObject({ elo: 1620, match: 10, rating: 1.25, acs: 250 });
    expect(v.kd).toBeCloseTo(200 / 150);
    expect(v.kast).toBe(75);
    expect(v.fkPerMatch).toBe(4);
    expect(v.fkDiffPerMatch).toBe(2);
    expect(v.winRate).toBeCloseTo((2 / 3) * 100);
    expect(v.clutchPct).toBe(null);
  });
  it("période : stats recalculées sur les matchs de la période seulement", () => {
    const { values, record } = playerCompareValues(d1, tournaments, { matchIds: new Set(["m1", "m2"]) });
    expect(record).toEqual({ matches: 2, wins: 1, draws: 0, losses: 1 });
    expect(values.match).toBe(2);
    expect(values.rating).toBeCloseTo(1.2);
    expect(values.kd).toBeCloseTo(70 / 50);
    expect(values.killsPerMatch).toBe(35);
    expect(values.elo).toBe(1620); // l'Elo reste l'Elo actuel
  });
});

describe("comparateur : gagnant d'une ligne", () => {
  const row = (key) => COMPARE_ROWS.find((r) => r.key === key);
  it("plus haut = mieux, égalité à l'arrondi, ligne neutre, valeur manquante", () => {
    expect(rowWinner(row("rating"), 1.25, 1.1)).toBe("A");
    expect(rowWinner(row("rating"), 1.001, 1.004)).toBe(null);
    expect(rowWinner(row("match"), 10, 3)).toBe(null);
    expect(rowWinner(row("acs"), null, 200)).toBe(null);
    expect(rowWinner({ better: "low", decimals: 0 }, 3, 5)).toBe("A");
  });
});

describe("comparateur : matchs en commun", () => {
  it("coéquipiers puis adversaires, du plus récent au plus ancien", () => {
    const s = sharedMatches("d1", "d2", tournaments);
    expect(s.together.map((x) => x.matchId)).toEqual(["m2", "m1"]);
    expect(s.togetherRecord).toEqual({ matches: 2, wins: 1, draws: 0, losses: 1 });
    expect(s.against).toEqual([expect.objectContaining({ matchId: "m3", teamA: "DRX", teamB: "T1", winner: "A", ratingA: 1.2, ratingB: 1.1 })]);
    expect(s.againstRecord).toEqual({ matches: 1, winsA: 1, winsB: 0, draws: 0 });
  });
  it("vu de l'autre joueur, et limité à la période", () => {
    expect(sharedMatches("d2", "d1", tournaments).against[0].winner).toBe("B");
    expect(sharedMatches("d1", "d2", tournaments, { matchIds: new Set(["m3"]) }).together).toEqual([]);
  });
});

describe("comparateur : maps et agents", () => {
  it("maps jouées par les deux, avec victoires et Rating de chacun", () => {
    // t1 n'a de stats que sur m1 (ancien match : participation déduite des stats)
    const maps = commonMaps("d1", "t1", tournaments);
    expect(maps.map((m) => m.map)).toEqual(["Ascent", "Bind"]);
    expect(maps[0].A).toEqual({ maps: 3, winRate: (2 / 3) * 100, rating: expect.closeTo((1.4 + 1.0 + 1.2) / 3) });
    expect(maps[0].B).toEqual({ maps: 1, winRate: 0, rating: 0.8 });
    const withD2 = commonMaps("d1", "d2", tournaments, { matchIds: new Set(["m2", "m3"]) });
    expect(withD2.map((m) => m.map)).toEqual(["Ascent", "Haven", "Bind"]);
  });
  it("agents les plus joués de chacun, sur la période", () => {
    const plays = [
      { playerId: "d1", agent: "Jett", role: "Duelliste", matchId: "m1", won: true },
      { playerId: "d1", agent: "Jett", role: "Duelliste", matchId: "m3", won: false },
      { playerId: "d2", agent: "Omen", role: "Contrôleur", matchId: "m1", won: true },
    ];
    const a = compareAgents("d1", "d2", plays);
    expect(a.A[0]).toMatchObject({ agent: "Jett", maps: 2, wins: 1 });
    expect(a.B[0]).toMatchObject({ agent: "Omen", maps: 1 });
    expect(compareAgents("d1", "d2", plays, { matchIds: new Set(["m3"]) }).B).toEqual([]);
  });
});

describe("blocs et écarts du face-à-face", () => {
  it("chaque ligne est dans exactement un bloc", () => {
    const keys = COMPARE_GROUPS.flatMap((g) => g.rows);
    expect([...keys].sort()).toEqual(COMPARE_ROWS.map((r) => r.key).sort());
  });
  it("écart : décimales de la ligne, points pour les pourcentages", () => {
    const row = (k) => COMPARE_ROWS.find((r) => r.key === k);
    expect(rowGap(row("rating"), 1.28, 1.1)).toEqual({ side: "A", text: "+0.18" });
    expect(rowGap(row("winRate"), 50, 62)).toEqual({ side: "B", text: "+12 pts" });
    expect(rowGap(row("match"), 20, 22)).toBe(null);
    expect(rowGap(row("rating"), 1.2, 1.2)).toBe(null);
  });
});

describe("espaces Performances / Évolution / Style", () => {
  it("série de matchs, régularité et forme récente", () => {
    const series = playerMatchSeries("d1", tournaments);
    expect(series.map((x) => [x.matchId, x.rating, x.result])).toEqual([["m1", 1.4, "W"], ["m2", 1.0, "L"], ["m3", 1.2, "W"]]);
    const reg = ratingRegularity(series);
    expect(reg.count).toBe(3);
    expect(reg.mean).toBeCloseTo(1.2);
    expect(reg.best.matchId).toBe("m1");
    expect(reg.worst.matchId).toBe("m2");
    expect(reg.stdDev).toBeCloseTo(Math.sqrt((0.04 + 0.04 + 0) / 3));
    const form = recentForm(series, 2);
    expect(form.matches.map((x) => x.matchId)).toEqual(["m2", "m3"]);
    expect(form).toMatchObject({ wins: 1, losses: 1 });
    expect(form.rating).toBeCloseTo(1.1);
    // période : seulement ces matchs ; un seul match noté → pas d'écart-type
    expect(ratingRegularity(playerMatchSeries("d1", tournaments, { matchIds: new Set(["m3"]) })).stdDev).toBe(null);
    expect(ratingRegularity([])).toMatchObject({ count: 0, best: null });
  });
  it("saisons coupées aux Champions terminés", () => {
    const tt = [
      { ...tournaments[0], type: "Champions", finished: true, date: "2025-08-01" },
      tournaments[1],
    ];
    const seasons = tournamentSeasonMap(tt);
    expect(seasons.get("x")).toBe("2025");
    expect(seasons.get("y")).toBe("2026");
    const a = ratingBySeason(playerMatchSeries("d1", tt), seasons);
    expect(a).toEqual([{ season: "2025", matches: 2, rating: 1.2 }, { season: "2026", matches: 1, rating: 1.2 }]);
    const b = ratingBySeason(playerMatchSeries("t1", tt), seasons);
    const rows = seasonsSideBySide(a, b, ["2026", "2025"]);
    expect(rows.map((r) => r.season)).toEqual(["2026", "2025"]);
    expect(rows[1].B).toEqual({ season: "2025", matches: 1, rating: 0.8 }); // m2 : t1 sans stats, non compté présent
  });
  it("polyvalence : agents et rôles différents", () => {
    const plays = [
      { playerId: "d1", matchId: "m1", agent: "Jett", role: "duelist" },
      { playerId: "d1", matchId: "m1", agent: "Raze", role: "duelist" },
      { playerId: "d1", matchId: "m2", agent: "Omen", role: "controller" },
      { playerId: "t1", matchId: "m2", agent: "Sova", role: "initiator" },
    ];
    const s = playstyle("d1", plays);
    expect(s).toMatchObject({ maps: 3, agentCount: 3, roleCount: 2 });
    expect(s.roles[0]).toMatchObject({ role: "duelist", maps: 2 });
    expect(s.roles[0].share).toBeCloseTo(2 / 3);
    expect(playstyle("d1", plays, { matchIds: new Set(["m2"]) })).toMatchObject({ agentCount: 1, roleCount: 1 });
  });
});
