import { describe, it, expect } from "vitest";
import { collectIglStats, isIgl, iglShare, lastIglOfOrg } from "./igl.js";
import { orgKeyOf } from "./elo.js";

const teams = [
  { id: "a", name: "DRX", playerIds: ["p1", "p2"] },
  { id: "b", name: "T1", playerIds: ["q1", "q2"] },
];
const bo3 = { lineupA: ["p1", "p2"], lineupB: ["q1", "q2"] };
const match = (id, iglA, iglB, maps = 2) => ({
  id, teamAId: "a", teamBId: "b",
  mapScores: Array.from({ length: maps }, (_, i) => ({ a: 13, b: 7, ...bo3, ...(i === 0 ? { igl: { A: iglA, B: iglB } } : {}) })),
});
const tournament = (matches, date = "2026-01-01") => ({ id: "t" + date, name: "Split", date, teams, matches });

describe("IGL de métier", () => {
  const t = tournament([match("m1", "p1", "q1"), match("m2", "p1", "q2"), match("m3", "p1", null), match("m4", null, null)]);
  const stats = collectIglStats([t]);
  const drx = orgKeyOf({ name: "DRX" });

  it("compte les maps jouées en tant qu'IGL", () => {
    expect(stats.get("p1").overall).toEqual({ iglMaps: 6, maps: 6 });
    expect(stats.get("p2").overall).toEqual({ iglMaps: 0, maps: 6 });
    expect(isIgl(stats.get("p1").byOrg.get(drx))).toBe(true);
    expect(isIgl(stats.get("p2").overall)).toBe(false);
  });

  it("les matchs sans IGL renseigné ne comptent pas", () => {
    // m3 : IGL de T1 non renseigné → q1/q2 ne comptent que m1 et m2
    expect(stats.get("q1").overall).toEqual({ iglMaps: 2, maps: 4 });
    expect(iglShare(stats.get("q1").overall)).toBe(0.5);
  });

  it("50 % des maps mais moins de 5 maps → pas encore IGL de métier", () => {
    expect(isIgl(stats.get("q1").overall)).toBe(false);
  });

  it("dernier IGL connu d'une équipe pour pré-remplir un match", () => {
    expect(lastIglOfOrg([t], drx)).toBe("p1");
    expect(lastIglOfOrg([t], orgKeyOf({ name: "T1" }))).toBe("q2");
  });
});
