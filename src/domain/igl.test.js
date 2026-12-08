import { describe, it, expect } from "vitest";
import { collectIglStats, isIgl, iglShare, lastIglOfOrg, effectiveMatchIgl, IGL_UNKNOWN } from "./igl.js";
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

describe("IGL de tournoi", () => {
  const withIgl = [{ ...teams[0], iglId: "p2" }, { ...teams[1] }];
  const t = { id: "tt", name: "Masters", date: "2026-02-01", teams: withIgl, matches: [match("m1", null, "q1"), match("m2", "p1", null)] };

  it("s'applique aux matchs où l'IGL de l'équipe n'est pas coché", () => {
    expect(effectiveMatchIgl(t.matches[0], withIgl[0], withIgl[1])).toEqual({ A: "p2", B: "q1", source: { A: "tournament", B: "match" } });
  });

  it("le choix fait dans un match reste prioritaire", () => {
    expect(effectiveMatchIgl(t.matches[1], withIgl[0], withIgl[1])).toMatchObject({ A: "p1", source: { A: "match" } });
  });

  it("ne compte pas si l'IGL du tournoi n'a joué aucune map du match", () => {
    const sub = { ...match("m3", null, null), mapScores: [{ a: 13, b: 7, lineupA: ["p1", "x"], lineupB: ["q1", "q2"] }] };
    expect(effectiveMatchIgl(sub, withIgl[0], withIgl[1]).A).toBe(null);
  });

  it("alimente l'IGL de métier et le pré-remplissage", () => {
    const stats = collectIglStats([t]);
    expect(stats.get("p2").overall).toEqual({ iglMaps: 2, maps: 4 });
    expect(stats.get("p1").overall).toEqual({ iglMaps: 2, maps: 4 });
    expect(lastIglOfOrg([t], orgKeyOf({ name: "DRX" }))).toBe("p1");
  });
});

describe("IGL inconnu et suggestions antérieures", () => {
  const withIgl = [{ ...teams[0], iglId: "p2" }, teams[1]];
  it("« IGL inconnu » bloque l'IGL du tournoi et ne compte pas", () => {
    const m = match("m1", IGL_UNKNOWN, "q1");
    const eff = effectiveMatchIgl(m, withIgl[0], withIgl[1]);
    expect(eff).toMatchObject({ A: null, B: "q1", source: { A: "unknown", B: "match" } });
    const stats = collectIglStats([{ id: "t", date: "2026-01-01", teams: withIgl, matches: [m] }]);
    expect(stats.get("p2")).toBeUndefined();
  });
  it("le dernier IGL suggéré ne vient que des matchs précédents", () => {
    const early = tournament([match("m1", "p1", null)], "2026-01-01");
    const late = tournament([match("m2", "p2", null), match("m3", "p2", null)], "2026-03-01");
    const drx = orgKeyOf({ name: "DRX" });
    expect(lastIglOfOrg([early, late], drx)).toBe("p2");
    expect(lastIglOfOrg([early, late], drx, { tournamentId: early.id })).toBe("p1");
    // modification du 1er match du tournoi tardif : seuls les matchs d'avant comptent
    expect(lastIglOfOrg([early, late], drx, { tournamentId: late.id, matchId: "m2" })).toBe("p1");
    expect(lastIglOfOrg([early, late], drx, { tournamentId: late.id, matchId: "m3" })).toBe("p2");
  });
});
