import { describe, it, expect } from "vitest";
import { phasesOf, formatFromPhases, cleanPhase, phasesSummary, formatTags, matchPhaseOptions, poolChoices, bestOfFor, mapsToWin, canAddPhase, PHASE_TEMPLATES, defaultPhase } from "./phases.js";
import { buildGroupStandings } from "./groups.js";

const withPhases = (phases, extra = {}) => ({ format: formatFromPhases(phases), teams: [], matches: [], ...extra });

describe("phases d'un tournoi", () => {
  it("ancien format → phases déduites", () => {
    expect(phasesOf({ format: { groups: true, doubleElim: true } })).toEqual([
      { type: "groups", pools: 1, qualifiers: null, bestOf: 3 },
      { type: "bracket", elimination: "double", bestOf: 3, finalBestOf: 3, thirdPlace: false },
    ]);
    expect(phasesOf({ format: { groups: false, doubleElim: false } })).toEqual([{ type: "bracket", elimination: "auto", bestOf: 3, finalBestOf: 3, thirdPlace: false }]);
  });
  it("format enregistré : phases nettoyées et anciens champs tenus à jour", () => {
    const f = formatFromPhases([{ type: "swiss", wins: "3", losses: 99, bestOf: 2 }, { type: "bracket", elimination: "triple", bestOf: 5, finalBestOf: 5, thirdPlace: 1 }]);
    expect(f).toEqual({
      groups: false, doubleElim: true, bracket: "triple",
      phases: [{ type: "swiss", wins: 3, losses: 9, bestOf: 3 }, { type: "bracket", elimination: "triple", bestOf: 5, finalBestOf: 5, thirdPlace: true }],
    });
    expect(phasesOf({ format: f })).toEqual(f.phases);
    expect(cleanPhase({ type: "groups", pools: 20, qualifiers: "" })).toEqual({ type: "groups", pools: 8, qualifiers: null, bestOf: 3 });
  });
  it("résumé, étiquettes d'en-tête, une phase par type, modèles", () => {
    const phases = [{ type: "groups", pools: 2, qualifiers: 2, bestOf: 3 }, { type: "bracket", elimination: "single", bestOf: 3, finalBestOf: 5, thirdPlace: true }];
    expect(phasesSummary(phases)).toBe("2 poules, 2 qualifiés par poule, Bo3 → simple élim., Bo3, finale Bo5, petite finale");
    expect(formatTags(withPhases(phases))).toEqual(["2 poules", "Simple élim."]);
    expect(formatTags(withPhases([defaultPhase("swiss")]))).toEqual(["Suisse 3-3"]);
    expect(canAddPhase(phases, "groups")).toBe(false);
    expect(canAddPhase(phases, "swiss")).toBe(true);
    PHASE_TEMPLATES.forEach((tpl) => expect(formatFromPhases(tpl.phases).phases.length).toBe(tpl.phases.length));
  });
});

describe("éditeur de match selon les phases", () => {
  it("menu des phases dans l'ordre du tournoi, petite finale seulement si prévue", () => {
    const t = withPhases([defaultPhase("swiss"), { ...defaultPhase("bracket"), elimination: "single", thirdPlace: false }]);
    expect(matchPhaseOptions(t).map((o) => o.id)).toEqual(["swiss", "r16", "qf", "sf", "final"]);
    const legacy = { format: { groups: true, doubleElim: false } };
    expect(matchPhaseOptions(legacy).map((o) => o.id)).toContain("swiss");
  });
  it("poules proposées et format des matchs", () => {
    const t = withPhases([{ type: "groups", pools: 3, qualifiers: 2, bestOf: 1 }, { ...defaultPhase("bracket"), elimination: "double", bestOf: 3, finalBestOf: 5 }]);
    expect(poolChoices(t)).toEqual(["A", "B", "C"]);
    expect(poolChoices({ format: { groups: true } })).toHaveLength(8);
    expect(bestOfFor(t, "Poule B — J2")).toBe(1);
    expect(bestOfFor(t, "Upper Final")).toBe(3);
    expect(bestOfFor(t, "Grande finale")).toBe(5);
    expect(bestOfFor({ format: {} }, "Finale")).toBe(null);
    expect([1, 3, 5].map(mapsToWin)).toEqual([1, 2, 3]);
  });
});

describe("qualifiés par poule réglés", () => {
  it("les N premiers en vert ; les autres éliminés une fois la suite commencée", () => {
    const team = (id) => ({ id, name: id, playerIds: [] });
    const m = (id, label, a, b, sa, sb) => ({ id, label, teamAId: a, teamBId: b, mapScores: [{ a: sa, b: sb, map: "Bind" }], winnerTeamId: sa > sb ? a : b, outcome: "" });
    const base = { teams: ["a", "b", "c"].map(team), finished: false };
    const groupMatches = [m("1", "Groupe — J1", "a", "b", 13, 5), m("2", "Groupe — J2", "b", "c", 13, 5), m("3", "Groupe — J3", "a", "c", 13, 5)];
    const t = withPhases([{ type: "groups", pools: 1, qualifiers: 2, bestOf: 1 }, defaultPhase("bracket")], { ...base, matches: groupMatches });
    expect(buildGroupStandings(t)[0].rows.map((r) => r.status)).toEqual(["qualified", "qualified", null]);
    const started = { ...t, matches: [...groupMatches, m("4", "Finale", "a", "b", 13, 7)] };
    expect(buildGroupStandings(started)[0].rows.map((r) => r.status)).toEqual(["qualified", "qualified", "eliminated"]);
  });
});
