import { describe, it, expect } from "vitest";
import { parseStage, stageLabel, buildBracket } from "./bracket.js";

const stage = (label) => parseStage(label).stage;

describe("phase d'un match d'après son étiquette", () => {
  it("phases de groupes", () => {
    ["Groupe — J1", "Poule A - J3", "Match 7", "", "Jour 2", "Swiss R1"].forEach((l) => expect(stage(l)).toBe("group"));
  });
  it("quarts, demies, finale, huitièmes, avec variantes", () => {
    ["Quart de finale 2", "quarts de finale", "QF3", "Quarter-final 1", "1/4 de finale"].forEach((l) => expect(stage(l)).toBe("qf"));
    ["Demi-finale 1", "DEMI FINALE", "demi-finale", "SF2", "Semi-final", "1/2 finale"].forEach((l) => expect(stage(l)).toBe("sf"));
    ["Finale", "finale", "Final", "FINALE "].forEach((l) => expect(stage(l)).toBe("final"));
    ["Huitième de finale 4", "Huitieme", "8e de finale", "R16", "Round of 16"].forEach((l) => expect(stage(l)).toBe("r16"));
  });
  it("petite finale et grande finale", () => {
    ["Petite finale", "Match pour la 3e place", "3rd place", "Bronze"].forEach((l) => expect(stage(l)).toBe("third"));
    expect(parseStage("Grande finale")).toMatchObject({ stage: "final", grand: true });
    expect(parseStage("Grand Final")).toMatchObject({ stage: "final", grand: true });
  });
  it("haut et bas de tableau, tours numérotés, numéro du match", () => {
    expect(parseStage("Upper — Demi-finale 2")).toMatchObject({ stage: "sf", side: "upper", index: 2 });
    expect(parseStage("Lower round 2")).toMatchObject({ stage: "round", side: "lower", round: 2 });
    expect(parseStage("LB R1")).toMatchObject({ stage: "round", side: "lower", round: 1 });
    expect(parseStage("Lower final")).toMatchObject({ stage: "final", side: "lower" });
    expect(parseStage("Winners Final")).toMatchObject({ stage: "final", side: "upper" });
  });
  it("libellé de la phase reconnue", () => {
    expect(stageLabel(parseStage("Demi-finale 1"))).toBe("Demi-finale");
    expect(stageLabel(parseStage("Groupe — J1"))).toBe("Phase de groupes");
    expect(stageLabel(parseStage("Lower round 2"))).toBe("Bas de tableau · Tour 2");
    expect(stageLabel(parseStage("Grande finale"))).toBe("Grande finale");
    expect(stageLabel(parseStage("Petite finale"))).toBe("Match pour la 3e place");
  });
});

const teams = ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase(), playerIds: [] }));
const m = (id, label, a, b, scores, extra = {}) => ({ id, label, teamAId: a, teamBId: b, mapScores: scores.map(([x, y]) => ({ a: x, b: y })), stats: {}, ...extra });

describe("arbre d'un tournoi", () => {
  it("simple élimination : colonnes dans l'ordre, matchs triés par numéro, champion", () => {
    const t = { id: "t", date: "2026-01-01", finished: true, winnerTeamId: "a", teams, matches: [
      m("g1", "Groupe — J1", "a", "b", [[13, 5]]),
      m("f", "Grande finale", "a", "c", [[13, 5], [13, 7]]),
      m("s2", "Demi-finale 2", "c", "d", [[13, 5], [5, 13], [13, 9]]),
      m("s1", "Demi-finale 1", "a", "b", [], { outcome: "forfeit", winnerTeamId: "a" }),
      m("p", "Petite finale", "b", "d", [[13, 11], [11, 13]], { outcome: "draw" }),
    ] };
    const br = buildBracket(t);
    expect(br.upper.map((c) => c.title)).toEqual(["Demi-finales", "Finale"]);
    expect(br.upper[0].matches.map((x) => x.matchId)).toEqual(["s1", "s2"]);
    expect(br.upper[0].matches[0]).toMatchObject({ outcome: "walkover", teamA: { score: "V", winner: true }, teamB: { score: "FF" } });
    expect(br.upper[0].matches[1]).toMatchObject({ teamA: { name: "C", score: 2, winner: true }, teamB: { score: 1, winner: false } });
    expect(br.lower).toEqual([]);
    expect(br.grandFinal).toBe(null);
    expect(br.third[0]).toMatchObject({ outcome: "draw", teamA: { winner: false }, teamB: { winner: false } });
    expect(br.champion).toBe("A");
    expect(br.count).toBe(4);
  });

  it("double élimination : haut, bas de tableau et grande finale à part", () => {
    const t = { id: "t", teams, matches: [
      m("u1", "Upper — Demi-finale 1", "a", "b", [[13, 5]]),
      m("u2", "Upper — Demi-finale 2", "c", "d", [[13, 5]]),
      m("uf", "Upper final", "a", "c", [[13, 5]]),
      m("l1", "Lower round 1", "b", "d", [[13, 5]]),
      m("lf", "Lower final", "c", "b", [[13, 5]]),
      m("gf", "Grande finale", "a", "c", [[13, 5]]),
    ] };
    const br = buildBracket(t);
    expect(br.upper.map((c) => c.key)).toEqual(["sf", "final"]);
    expect(br.lower.map((c) => c.title)).toEqual(["Tour 1", "Finale"]);
    expect(br.grandFinal.matches.map((x) => x.matchId)).toEqual(["gf"]);
    expect(br.champion).toBe(null);
  });

  it("aucun match de phase finale", () => {
    expect(buildBracket({ id: "t", teams, matches: [m("g", "Groupe — J1", "a", "b", [[13, 2]])] }).count).toBe(0);
  });
});
