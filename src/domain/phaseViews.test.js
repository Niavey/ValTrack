import { describe, it, expect } from "vitest";
import { hasPhasesContent, phaseChoices, pickPhaseChoice } from "./phaseViews.js";
import { defaultPhase } from "./phases.js";

describe("navigation de l'onglet Phases", () => {
  const team = (id) => ({ id, name: id, playerIds: [] });
  const m = (id, label) => ({ id, label, teamAId: "a", teamBId: "b", mapScores: [{ a: 13, b: 5 }], winnerTeamId: "a" });
  it("hasPhasesContent : phases réglées, ou un match de poule / suisse / élimination reconnu", () => {
    const base = { teams: [team("a"), team("b")], format: {} };
    expect(hasPhasesContent({ ...base, matches: [] })).toBe(false);
    expect(hasPhasesContent({ ...base, matches: [m("1", "Poule A — J1")] })).toBe(true);
    expect(hasPhasesContent({ ...base, matches: [m("1", "Suisse — Ronde 1")] })).toBe(true);
    expect(hasPhasesContent({ ...base, matches: [m("1", "Demi-finale 1")] })).toBe(true);
    expect(hasPhasesContent({ ...base, format: { phases: [defaultPhase("groups")] }, matches: [] })).toBe(true);
  });
  it("puces : la plus récente d'abord ; choix par défaut = la plus récente avec des matchs ; choix gardé s'il existe", () => {
    const views = { phases: [
      { index: 0, phase: { ...defaultPhase("groups"), id: "p1" }, matchCount: 4, issueCount: 1 },
      { index: 1, phase: { ...defaultPhase("bracket"), id: "p2" }, matchCount: 0, issueCount: 0 },
    ] };
    const choices = phaseChoices(views);
    expect(choices.map((c) => c.key)).toEqual(["p2", "p1"]);
    expect(choices[1]).toMatchObject({ matchCount: 4, issueCount: 1 });
    expect(pickPhaseChoice(choices, undefined)).toBe("p1");
    expect(pickPhaseChoice(choices, "p2")).toBe("p2");
    expect(pickPhaseChoice(choices, "all")).toBe("all");
    expect(pickPhaseChoice(choices, "supprimée")).toBe("p1");
    expect(pickPhaseChoice([], undefined)).toBe("all");
    const legacy = phaseChoices(null, { bracket: { count: 3 }, groups: [{ matches: 6 }], swiss: null });
    expect(legacy.map((c) => [c.key, c.matchCount])).toEqual([["bracket", 3], ["groups", 6]]);
  });
});
