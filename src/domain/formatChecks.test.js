import { describe, it, expect } from "vitest";
import { checkMatches, checkRoundRobin, checkSwiss, checkBracket, checkGauntlet } from "./formatChecks.js";
import { defaultPhase } from "./phases.js";
import { buildBracket } from "./bracket.js";
import { buildGauntlet } from "./gauntlet.js";

const team = (id) => ({ id, name: id.toUpperCase(), playerIds: [] });
const T = (ids) => ({ teams: ids.map(team), date: "2025-01-01" });
const m = (id, label, a, b, winA = true) => ({ id, label, teamAId: a, teamBId: b, mapScores: [winA ? { a: 13, b: 5 } : { a: 5, b: 13 }], winnerTeamId: winA ? a : b, outcome: "" });

describe("contrôle des formats", () => {
  it("tous les matchs : même équipe des deux côtés, équipe non inscrite", () => {
    const t = { ...T(["a", "b"]), matches: [m("1", "Finale", "a", "a"), m("2", "Demi", "a", "zz")] };
    expect(checkMatches(t)).toEqual(["« Finale » : A est des deux côtés du match.", "« Demi » : une équipe du match n'est plus inscrite au tournoi."]);
  });

  it("round robin : deux poules, duel en double, poule hors réglage, avancement", () => {
    const t = T(["a", "b", "c", "d"]);
    const phase = { ...defaultPhase("groups"), pools: 2 };
    const matches = [
      m("1", "Poule A — J1", "a", "b"), m("2", "Poule A — J2", "a", "b"), m("3", "Poule A — J3", "a", "c"),
      m("4", "Poule B — J1", "c", "d"), m("5", "Poule C — J1", "d", "b"),
    ];
    const { issues, progress } = checkRoundRobin(t, phase, matches);
    expect(issues).toEqual([
      "B joue dans plusieurs poules (A, C).", "C joue dans plusieurs poules (A, B).", "D joue dans plusieurs poules (B, C).",
      "A – B joué 2 fois (round robin simple : 1 seule fois).",
      "Poule C : la phase n'en compte que 2 (A, B).",
    ]);
    expect(progress.get("A")).toEqual({ played: 3, expected: 3 });
    // aller-retour : 2 fois autorisé
    expect(checkRoundRobin(t, { ...phase, mode: "double" }, matches.slice(0, 2)).issues).toEqual([]);
    expect(checkRoundRobin(t, { ...phase, mode: "double" }, matches.slice(0, 2)).progress.get("A")).toEqual({ played: 2, expected: 2 });
  });

  it("suisse : revanche, deux matchs dans une ronde, équipe qualifiée ou éliminée qui rejoue", () => {
    const t = T(["a", "b", "c", "d"]);
    const phase = { ...defaultPhase("swiss"), wins: 1, losses: 1 };
    const matches = [
      m("1", "Suisse — Ronde 1", "a", "b"), m("2", "Suisse — Ronde 1", "a", "c"),
      m("3", "Suisse — Ronde 2", "b", "a"),
    ];
    expect(checkSwiss(t, phase, matches)).toEqual([
      "Ronde 1 : A joue deux matchs dans la même ronde.",
      "Ronde 1 : A joue encore alors qu'elle est déjà qualifiée (1 victoire).",
      "Ronde 2 : B – A se sont déjà affrontées (ronde 1).",
      "Ronde 2 : B joue encore alors qu'elle est déjà éliminée (1 défaite).",
      "Ronde 2 : A joue encore alors qu'elle est déjà qualifiée (1 victoire).",
    ]);
  });

  it("élimination : équipe deux fois dans un tour, tour trop rempli, éliminée qui rejoue, grande finale en simple", () => {
    const t = T(["a", "b", "c", "d", "e"]);
    const phase = defaultPhase("bracket");
    const matches = [
      m("1", "Demi-finale 1", "a", "b"), m("2", "Demi-finale 2", "a", "c"), m("3", "Demi-finale 3", "d", "e"),
      m("4", "Grande finale", "b", "a"),
    ];
    const issues = checkBracket(t, phase, matches, buildBracket({ ...t, matches }, "single"));
    expect(issues).toContain("Demi-finales : A apparaît dans 2 matchs du même tour.");
    expect(issues).toContain("Demi-finales : 3 matchs (2 au plus).");
    expect(issues).toContain("Grande finale dans une phase en simple élimination : choisis « Finale », ou passe la phase en double élimination.");
    expect(issues).toContain("« Grande finale » : B rejoue alors qu'elle est éliminée (1 défaite).");
  });

  it("double élimination : une défaite n'élimine pas, la petite finale est ignorée ; tableau propre sans avertissement", () => {
    const t = T(["a", "b", "c", "d"]);
    const phase = { ...defaultPhase("bracket"), elimination: "double" };
    const matches = [
      m("1", "Upper Demi-finale 1", "a", "b"), m("2", "Upper Demi-finale 2", "c", "d"),
      m("3", "Upper Final", "a", "c"), m("4", "Lower Round 1", "b", "d"), m("5", "Lower Final", "c", "b"),
      m("6", "Grande finale", "a", "c", false), m("7", "Grande finale 2", "a", "c"),
    ];
    expect(checkBracket(t, phase, matches, buildBracket({ ...t, matches }, "double"))).toEqual([]);
    const single = defaultPhase("bracket");
    const withThird = [m("1", "Demi-finale 1", "a", "b"), m("2", "Demi-finale 2", "c", "d"), m("3", "Petite finale", "b", "d"), m("4", "Finale", "a", "c")];
    expect(checkBracket(t, single, withThird, buildBracket({ ...t, matches: withThird }, "single"))).toEqual([]);
  });

  it("gauntlet : échelle rompue, numéro en double", () => {
    const t = T(["a", "b", "c", "d"]);
    const matches = [m("1", "Match 1", "d", "c"), m("2", "Match 2", "b", "a"), m("3", "Match 2", "a", "d")];
    const g = buildGauntlet({ ...t, matches });
    expect(checkGauntlet(t, g, matches)).toEqual(["Match 2 : D, vainqueur du match 1, ne le joue pas (échelle rompue).", "Match 3 : B, vainqueur du match 2, ne le joue pas (échelle rompue).", "2 matchs portent le numéro 2."]);
  });
});
