import { describe, it, expect } from "vitest";
import { hasPhasesContent, phaseChoices, pickPhaseChoice, phaseScopes, scopeTournament } from "./phaseViews.js";
import { defaultPhase } from "./phases.js";
import { computeTournamentTeams } from "./tournamentSummary.js";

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

describe("stats par phase", () => {
  const team = (id, playerIds) => ({ id, name: id.toUpperCase(), playerIds });
  const map = (a, b) => ({ a, b, map: "Bind", lineupA: ["a1"], lineupB: ["b1"] });
  const match = (id, label, phaseId, winA = true) => ({ id, label, phaseId, date: "2025-01-0" + id.slice(1), teamAId: "a", teamBId: "b",
    mapScores: [winA ? map(13, 5) : map(5, 13)], winnerTeamId: winA ? "a" : "b", stats: { a1: { rating: winA ? 1.4 : 0.8, acs: 200 }, b1: { rating: 1, acs: 180 } } });
  const phases = [{ ...defaultPhase("groups"), id: "g", name: "Poules" }, { ...defaultPhase("bracket"), id: "p", name: "Playoffs" }];
  const t = { id: "t1", name: "Masters", type: "Masters", date: "2025-01-01", winnerTeamId: "a", format: { phases },
    teams: [team("a", ["a1"]), team("b", ["b1"])],
    matches: [match("m1", "Poule A — J1", "g"), match("m2", "Poule A — J2", "g", false), match("m3", "Finale", "p"), match("m4", "Étiquette inconnue", "supprimée")] };

  it("périmètres : une puce par phase jouée, la plus récente d'abord ; matchs non classés exclus", () => {
    const scopes = phaseScopes(t);
    expect(scopes.map((s) => [s.key, s.label, s.matchCount])).toEqual([["p", "Playoffs", 1], ["g", "Poules", 2]]);
    expect(scopeTournament(t, scopes, "g").matches.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(scopeTournament(t, scopes, "g").winnerTeamId).toBe(null);
    expect(scopeTournament(t, scopes, "all")).toBe(t);
    expect(scopeTournament(t, scopes, "inconnue")).toBe(t);
  });

  it("bilans par phase : leur somme redonne le total (hors non classés) ; Elo limité aux matchs de la phase", () => {
    const scopes = phaseScopes(t);
    const all = computeTournamentTeams(t, [t]).find((r) => r.id === "a");
    const parts = ["g", "p"].map((k) => computeTournamentTeams(scopeTournament(t, scopes, k), [t]).find((r) => r.id === "a"));
    const lost = computeTournamentTeams({ ...t, matches: [t.matches[3]] }, [t]).find((r) => r.id === "a");
    expect(parts[0].wins + parts[1].wins + lost.wins).toBe(all.wins);
    expect(parts[0].losses + parts[1].losses + lost.losses).toBe(all.losses);
    expect(parts[0].eloChange + parts[1].eloChange + lost.eloChange).toBeCloseTo(all.eloChange);
    expect(parts[1].eloChange).toBeGreaterThan(0);
    expect(parts[0]).toMatchObject({ matches: 2, wins: 1, losses: 1 });
  });

  it("ancien tournoi sans phases réglées : phase finale / poules d'après les étiquettes", () => {
    const old = { ...t, format: {}, matches: t.matches.slice(0, 3) };
    expect(phaseScopes(old).map((s) => [s.key, s.matchCount])).toEqual([["bracket", 1], ["groups", 2]]);
  });
});
