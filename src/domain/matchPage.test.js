import { describe, it, expect } from "vitest";
import { buildMatchPage } from "./matchPage.js";
import { computeDataQuality, isValidValorantScore } from "./dataQuality.js";

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const teams = [{ id: "a", name: "DRX", playerIds: five("d") }, { id: "b", name: "T1", playerIds: five("t") }];
const L = (a, b, extra = {}) => ({ a, b, lineupA: five("d"), lineupB: five("t"), ...extra });
// même compo pour les deux équipes : chaque agent une seule fois par équipe
const comp = (list) => Object.fromEntries([...five("d").map((id, i) => [id, list[i]]), ...five("t").map((id, i) => [id, list[i]])]);
const stats = Object.fromEntries([...five("d"), ...five("t")].map((id, i) => [id, { rating: 0.8 + i * 0.05, kast: 70, kill: 20 }]));
const full = {
  id: "m1", label: "Finale", teamAId: "a", teamBId: "b", stats,
  mapScores: [
    L(13, 8, { map: "Ascent", pick: "A", igl: { A: "d1", B: "t1" }, veto: { bans: [{ side: "A", map: "Bind" }] }, agents: comp(["Sova", "Kayo", "Breach", "Viper", "Jett"]) }),
    L(13, 10, { map: "Lotus", pick: "B", agents: comp(["Fade", "Raze", "Cypher", "Sage", "Omen"]) }),
  ],
};
const bare = { id: "m0", label: "Ancien", teamAId: "a", teamBId: "b", stats: { d1: { kill: 3 } }, mapScores: [{ a: 13, b: 5 }] };
const t = { id: "t", name: "Masters", type: "Masters", date: "2026-01-01", teams, matches: [bare, full] };

describe("page Match", () => {
  const page = buildMatchPage("m1", [t]);
  it("score, vainqueur et maps", () => {
    expect([page.mapsA, page.mapsB, page.winnerId]).toEqual([2, 0, "a"]);
    expect(page.maps.map((m) => `${m.name} ${m.a}-${m.b} ${m.pick}`)).toEqual(["Ascent 13-8 A", "Lotus 13-10 B"]);
    expect(page.veto.bans).toHaveLength(1);
  });
  it("stats, MVP/MJ, IGL et agents par joueur", () => {
    expect(page.rowsA).toHaveLength(5);
    expect(page.rowsB[0].id).toBe("t5"); // meilleur rating en premier
    expect(page.rowsB.find((r) => r.mvp)?.id).toBe("t5");
    expect(page.rowsA.find((r) => r.mj)?.id).toBe("d5");
    expect(page.rowsA.find((r) => r.igl)?.id).toBe("d1");
    expect(page.rowsA[0].agents).toEqual(["Jett", "Omen"]);
  });
  it("impact Elo : avant / après / variation pour chaque joueur et chaque équipe", () => {
    const d1 = page.rowsA.find((r) => r.id === "d1").elo;
    expect(d1.after - d1.before).toBeCloseTo(d1.delta);
    expect(d1.delta).toBeGreaterThan(0);
    expect(page.rowsB[0].elo.delta).toBeLessThan(0);
    expect(page.eloA.before).toBeGreaterThan(0);
    expect(page.eloA.expected + page.eloB.expected).toBeCloseTo(1);
  });
  it("match introuvable → null", () => {
    expect(buildMatchPage("nope", [t])).toBe(null);
  });
});

describe("qualité des données", () => {
  const q = computeDataQuality([t]);
  it("couverture", () => {
    const cov = Object.fromEntries(q.coverage.map((c) => [c.key, c.count]));
    expect(cov).toMatchObject({ mapName: "2/3", lineup: "2/3", agents: "2/3", igl: "2/4", stats: "11/11" }); // sans compo, la participation vient des stats saisies
  });
  it("liste les matchs à compléter, avec le match concerné", () => {
    const kinds = q.issues.filter((i) => i.matchId === "m0").map((i) => i.kind).sort();
    // d1 a des stats mais ni Rating ni KAST
    expect(kinds).toEqual(["missingKast", "missingRating", "noAgents", "noIgl", "noLineup", "noMapName"]);
    expect(q.issues.find((i) => i.kind === "missingRating" && i.matchId === "m0").detail).toBe("1 joueur sans Rating");
    expect(q.issues.filter((i) => i.matchId === "m1")).toHaveLength(0);
  });
});

describe("cohérence des données", () => {
  const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
  const teams = [{ id: "a", name: "A", playerIds: five("a") }, { id: "b", name: "B", playerIds: five("b") }];
  const agents = { a1: "Jett", a2: "Jett", a3: "Sova", a4: "Omen", a5: "Killjoy" };
  const m = {
    id: "x", label: "J1", teamAId: "a", teamBId: "b", winnerTeamId: "b",
    stats: { a1: { rating: 5, kast: 120 }, b1: { rating: 1 } },
    mapScores: [
      { map: "Ascent", a: 13, b: 12, lineupA: five("a"), lineupB: [...five("b").slice(0, 4), "a1"], agents, veto: { bans: [{ side: "A", map: "Ascent" }] }, igl: { A: "zz" } },
      { map: "Ascent", a: 13, b: 5, lineupA: five("a"), lineupB: five("b") },
    ],
  };
  const q = computeDataQuality([{ id: "t", name: "T", date: "2025-01-01", teams, matches: [m] }]);
  const kinds = new Set(q.issues.map((i) => i.kind));
  it("détecte les incohérences", () => {
    ["impossibleScore", "winnerMismatch", "bannedPlayed", "duplicateMap", "playerBothSides", "duplicateAgent", "iglNotPlayed", "statOutOfRange"]
      .forEach((k) => expect(kinds, k).toContain(k));
  });
  it("stats comptées par rapport aux joueurs alignés", () => {
    const stats = q.coverage.find((c) => c.key === "stats");
    expect(stats.count).toBe("2/10");
    expect(kinds).toContain("missingPlayerStats");
  });
  it("scores Valorant possibles", () => {
    expect(isValidValorantScore(13, 11)).toBe(true);
    expect(isValidValorantScore(15, 13)).toBe(true);
    expect(isValidValorantScore(13, 12)).toBe(false);
    expect(isValidValorantScore(16, 13)).toBe(false);
  });
});
