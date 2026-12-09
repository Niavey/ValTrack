import { describe, it, expect } from "vitest";
import { computeEloState, matchWinnerTeamId, matchResultFor, isWalkover, winRateOf, ELO_START } from "./elo.js";
import { teamMatchHistory, playerMatchHistory } from "./matchHistory.js";
import { computeTournamentTeams } from "./tournamentSummary.js";
import { validateMatch } from "./matchValidation.js";
import { buildMatchPayload } from "./matchForm.js";
import { computeDataQuality } from "./dataQuality.js";
import { buildMatchPage } from "./matchPage.js";

// Match nul et forfait / abandon
const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const teamA = { id: "a", name: "DRX", playerIds: five("d") };
const teamB = { id: "b", name: "T1", playerIds: five("t") };
const map = (a, b) => ({ a, b, map: "Ascent", lineupA: five("d"), lineupB: five("t") });
const stats = Object.fromEntries([...five("d"), ...five("t")].map((id) => [id, { rating: 1 }]));
const tour = (matches) => ({ id: "t1", name: "Split", type: "Split", date: "2026-01-01", teams: [teamA, teamB], matches });
const eloOf = (state, id) => state.players.get(id).elo;

describe("résultat d'un match", () => {
  it("nul : pas de vainqueur, résultat D pour les deux équipes", () => {
    const m = { teamAId: "a", teamBId: "b", outcome: "draw", winnerTeamId: "a", mapScores: [map(13, 5), map(5, 13)] };
    expect(matchWinnerTeamId(m)).toBe(null);
    expect([matchResultFor(m, "a"), matchResultFor(m, "b"), matchResultFor(m, "z")]).toEqual(["D", "D", null]);
  });
  it("forfait : le vainqueur est l'équipe qui reste, même si elle perdait aux maps", () => {
    const m = { teamAId: "a", teamBId: "b", outcome: "forfeit", winnerTeamId: "b", mapScores: [map(13, 5)] };
    expect(matchResultFor(m, "b")).toBe("W");
    expect(isWalkover(m)).toBe(false);
    expect(isWalkover({ ...m, mapScores: [{ a: "", b: "" }] })).toBe(true);
  });
  it("taux de victoire : un nul ne compte ni en victoire ni en défaite", () => {
    expect(winRateOf({ wins: 3, draws: 2, losses: 1 })).toBe(0.75);
    expect(winRateOf({ wins: 0, draws: 2, losses: 0 })).toBe(null);
  });
});

describe("Elo", () => {
  it("nul entre équipes de même niveau : aucun changement ; le favori perd un peu contre l'outsider", () => {
    const draw = { id: "m2", teamAId: "a", teamBId: "b", outcome: "draw", mapScores: [map(13, 5), map(5, 13)], stats };
    const even = computeEloState([tour([draw])]);
    expect(eloOf(even, "d1")).toBeCloseTo(ELO_START);
    expect(even.teams.get("name:drx").history[0]).toMatchObject({ result: "D" });

    const win = { id: "m1", teamAId: "a", teamBId: "b", mapScores: [map(13, 5), map(13, 7)], stats };
    const before = eloOf(computeEloState([tour([win])]), "d1");
    const after = computeEloState([tour([win, draw])]);
    expect(eloOf(after, "d1")).toBeLessThan(before);
    expect(eloOf(after, "t1")).toBeGreaterThan(eloOf(computeEloState([tour([win])]), "t1"));
  });

  it("forfait avant le match : aucun effet sur l'Elo, compté dans le bilan de l'équipe seulement", () => {
    const ff = { id: "m1", teamAId: "a", teamBId: "b", outcome: "forfeit", winnerTeamId: "a", mapScores: [], stats: {} };
    const state = computeEloState([tour([ff])]);
    expect(state.players.get("d1")?.history.length || 0).toBe(0);
    expect(state.teams.get("name:drx").history[0]).toMatchObject({ result: "W", delta: 0, walkover: true });
    expect(state.teams.get("name:t1").history[0]).toMatchObject({ result: "L", delta: 0 });
  });

  it("abandon en cours de match : victoire normale pour l'équipe qui reste", () => {
    const ab = { id: "m1", teamAId: "a", teamBId: "b", outcome: "forfeit", winnerTeamId: "b", mapScores: [map(13, 5)], stats };
    const state = computeEloState([tour([ab])]);
    expect(eloOf(state, "t1")).toBeGreaterThan(ELO_START);
    expect(eloOf(state, "d1")).toBeLessThan(ELO_START);
    expect(state.players.get("t1").history[0]).toMatchObject({ result: "W", forfeit: true });
  });
});

describe("historiques et bilans", () => {
  const matches = [
    { id: "m1", label: "J1", teamAId: "a", teamBId: "b", outcome: "draw", mapScores: [map(13, 5), map(5, 13)], stats },
    { id: "m2", label: "J2", teamAId: "a", teamBId: "b", outcome: "forfeit", winnerTeamId: "a", mapScores: [], stats: {} },
    { id: "m3", label: "J3", teamAId: "a", teamBId: "b", outcome: "forfeit", winnerTeamId: "a", mapScores: [map(5, 13)], stats },
  ];
  const t = tour(matches);

  it("historique d'une équipe : N, forfait et abandon", () => {
    expect(teamMatchHistory("name:drx", [t]).map((r) => [r.matchId, r.result, r.forfeit])).toEqual([
      ["m3", "W", "abandon"], ["m2", "W", "walkover"], ["m1", "D", null],
    ]);
  });
  it("historique d'un joueur : le forfait avant le match n'y figure pas", () => {
    expect(playerMatchHistory("d1", [t]).map((r) => r.matchId)).toEqual(["m3", "m1"]);
  });
  it("bilan du tournoi : victoires, nuls, défaites et forfaits", () => {
    const [drx, t1] = computeTournamentTeams(t, [t]);
    expect(drx).toMatchObject({ name: "DRX", matches: 3, wins: 2, draws: 1, losses: 0, forfeits: 1 });
    expect(t1).toMatchObject({ wins: 0, draws: 1, losses: 2 });
  });
  it("page du match", () => {
    expect(buildMatchPage("m1", [t])).toMatchObject({ winnerId: null, outcome: "draw" });
    expect(buildMatchPage("m2", [t])).toMatchObject({ winnerId: "a", outcome: "walkover" });
    expect(buildMatchPage("m3", [t])).toMatchObject({ winnerId: "a", outcome: "abandon" });
  });
  it("qualité des données : forfait ignoré, nul incohérent signalé", () => {
    const q = computeDataQuality([tour([...matches, { id: "m4", teamAId: "a", teamBId: "b", outcome: "draw", mapScores: [map(13, 5)], stats }])]);
    expect(q.issues.some((i) => i.matchId === "m2")).toBe(false);
    expect(q.issues.filter((i) => i.kind === "drawMismatch").map((i) => i.matchId)).toEqual(["m4"]);
    expect(q.issues.some((i) => i.kind === "winnerMismatch")).toBe(false);
  });
});

describe("saisie", () => {
  const base = { teamAId: "a", teamBId: "b", igl: {} };
  it("nul : les maps doivent être à égalité", () => {
    expect(validateMatch({ ...base, outcome: "draw", mapScores: [map(13, 5), map(5, 13)] }, { teamA, teamB }).errors).toEqual([]);
    expect(validateMatch({ ...base, outcome: "draw", mapScores: [map(13, 5)] }, { teamA, teamB }).errors.join(" ")).toMatch(/Match nul impossible/);
  });
  it("abandon : pas d'erreur si l'équipe qui reste perdait aux maps", () => {
    expect(validateMatch({ ...base, outcome: "forfeit", winnerTeamId: "b", mapScores: [map(13, 5)] }, { teamA, teamB }).errors).toEqual([]);
  });
  it("1-1 sans résultat choisi : avertissement", () => {
    expect(validateMatch({ ...base, mapScores: [map(13, 5), map(5, 13)] }, { teamA, teamB }).warnings.join(" ")).toMatch(/Match nul/);
  });
  it("forfait avant le match : enregistré sans maps ni stats", () => {
    const form = {
      id: "m1", label: "J1", teamA, teamB, winnerTeamId: "a", outcome: "forfeit", startersA: five("d"), startersB: five("t"),
      mapScores: [{ a: "", b: "" }], bans: [], unplayedDecider: "", igl: { A: null, B: null },
      rows: { d1: { rating: "1.2" } }, applyToStats: true, alreadyApplied: false,
    };
    const { errors, match } = buildMatchPayload(form);
    expect(errors).toEqual([]);
    expect(match).toMatchObject({ outcome: "forfeit", winnerTeamId: "a", stats: {} });
    // nul : le vainqueur éventuellement choisi avant est oublié
    const draw = buildMatchPayload({ ...form, outcome: "draw" });
    expect(draw.match).toMatchObject({ outcome: "draw", winnerTeamId: null });
    expect(Object.keys(draw.match.stats)).toEqual(["d1"]);
  });
});
