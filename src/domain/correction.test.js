import { describe, it, expect } from "vitest";
import { matchesToFix, nextMatchToFix } from "./dataQuality.js";

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const teams = [{ id: "a", name: "DRX", playerIds: five("d") }, { id: "b", name: "T1", playerIds: five("t") }];
const match = (id, extra = {}) => ({ id, label: id, teamAId: "a", teamBId: "b", mapScores: [], stats: {}, ...extra });

describe("centre de correction", () => {
  it("matchs à reprendre dans l'ordre du tournoi, sans les forfaits avant le match", () => {
    const t = { id: "t1", name: "Split", date: "2026-01-01", teams, matches: [
      match("m3", { order: 3 }), match("m1", { order: 1 }),
      match("ff", { order: 2, outcome: "forfeit", winnerTeamId: "a" }),
    ] };
    const list = matchesToFix(t);
    expect(list.map((m) => m.matchId)).toEqual(["m1", "m3"]);
    expect(list[0].teams).toBe("DRX vs T1");
    expect(list[0].problems.some((p) => p.kind === "noMaps" && p.label && !p.coherence)).toBe(true);
    expect(matchesToFix(null)).toEqual([]);
  });

  const list = ["m1", "m2", "m3", "m4"].map((matchId) => ({ matchId }));
  it("prochain match : les suivants d'abord, puis ceux d'avant", () => {
    expect(nextMatchToFix(list, "m2")?.matchId).toBe("m3");
    expect(nextMatchToFix(list, "m4")?.matchId).toBe("m1");
  });
  it("ne repasse jamais par un match déjà ouvert", () => {
    expect(nextMatchToFix(list, "m3", ["m2", "m4"])?.matchId).toBe("m1");
    expect(nextMatchToFix(list, "m4", ["m1", "m2", "m3"])).toBe(null);
  });
  it("match courant déjà corrigé (sorti de la liste) : on prend le premier non vu", () => {
    expect(nextMatchToFix([{ matchId: "m3" }, { matchId: "m4" }], "m2", ["m1"])?.matchId).toBe("m3");
  });
});
