import { describe, it, expect } from "vitest";
import { groupOf, buildGroupStandings } from "./groups.js";

describe("poule d'un match d'après son étiquette", () => {
  it("lettre de poule, poule unique, autres matchs", () => {
    expect(groupOf("Poule A — J1")).toBe("A");
    expect(groupOf("groupe b")).toBe("B");
    expect(groupOf("Group C - Day 2")).toBe("C");
    expect(groupOf("Groupe — J3")).toBe("");
    expect(groupOf("Poules")).toBe("");
    expect(groupOf("Demi-finale 1")).toBe(null);
    expect(groupOf("Match 7")).toBe(null);
    expect(groupOf("Upper Round 1")).toBe(null);
  });
});

const teams = ["a", "b", "c", "d", "e"].map((id) => ({ id, name: id.toUpperCase(), playerIds: [], eliminated: id === "d" }));
const map = (a, b) => ({ map: "Haven", a, b });
const m = (id, label, a, b, scores, extra = {}) => ({ id, label, teamAId: a, teamBId: b, mapScores: scores.map(([x, y]) => map(x, y)), stats: {}, ...extra });
const row = (table, id) => table.rows.find((r) => r.teamId === id);

describe("classement des poules", () => {
  it("victoires, maps, rounds, points ; plusieurs poules ; matchs de phase finale ignorés", () => {
    const t = { id: "t", teams, matches: [
      m("1", "Poule A — J1", "a", "b", [[13, 5], [13, 7]]),
      m("2", "Poule A — J2", "b", "c", [[13, 11], [9, 13], [13, 10]]),
      m("3", "Poule A — J3", "c", "a", [[13, 3], [5, 13], [13, 8]]),
      m("4", "Poule B — J1", "d", "e", [[13, 2], [13, 2]]),
      m("5", "Demi-finale 1", "a", "e", [[13, 0], [13, 0]]),
    ] };
    const [A, B] = buildGroupStandings(t);
    expect([A.title, B.title]).toEqual(["Poule A", "Poule B"]);
    // trois équipes à 1 victoire : départagées par la différence de maps puis de rounds
    expect(A.rows.map((r) => r.teamId)).toEqual(["a", "c", "b"]);
    expect(row(A, "a")).toMatchObject({ played: 2, wins: 1, losses: 1, mapsW: 3, mapsL: 2, roundsW: 26 + 13 + 8 + 3, points: 3, mapDiff: 1, rank: 1 });
    expect(row(A, "b")).toMatchObject({ mapsW: 2, mapsL: 3, roundDiff: (13 + 9 + 13 + 5 + 7) - (11 + 13 + 10 + 26) });
    expect(row(B, "d")).toMatchObject({ wins: 1, eliminated: true });
    expect(A.matches).toBe(3);
  });

  it("nul et forfaits : nul = 1 point, forfait sans map = 2-0 sans rounds, abandon = maps jouées", () => {
    const t = { id: "t", teams, matches: [
      m("1", "Groupe — J1", "a", "b", [[13, 11], [11, 13]], { outcome: "draw" }),
      m("2", "Groupe — J2", "a", "c", [], { outcome: "forfeit", winnerTeamId: "c" }),
      m("3", "Groupe — J3", "b", "c", [[13, 4]], { outcome: "forfeit", winnerTeamId: "b" }),
    ] };
    const [G] = buildGroupStandings(t);
    expect(G.title).toBe("Phase de groupes");
    expect(row(G, "a")).toMatchObject({ draws: 1, losses: 1, points: 1, mapsW: 1, mapsL: 3, roundsW: 24, roundsL: 24 });
    expect(row(G, "c")).toMatchObject({ wins: 1, losses: 1, mapsW: 2, mapsL: 1, roundsW: 4, roundsL: 13, points: 3 });
    expect(row(G, "b")).toMatchObject({ wins: 1, draws: 1, points: 4, mapsW: 2, mapsL: 1 });
    expect(G.rows.map((r) => r.teamId)).toEqual(["b", "c", "a"]);
  });

  it("égalité parfaite : départagée par le face-à-face", () => {
    const t = { id: "t", teams, matches: [
      m("1", "Poule A", "a", "e", [[13, 11], [11, 13], [11, 13]]), // e bat a
      m("2", "Poule A", "a", "c", [[13, 11], [11, 13], [13, 11]]),
      m("3", "Poule A", "c", "e", [[13, 11], [11, 13], [13, 11]]),
      m("4", "Poule A", "a", "d", [[13, 0], [13, 0]]),
      m("5", "Poule A", "e", "d", [[13, 0], [13, 0]]),
    ] };
    const [A] = buildGroupStandings(t);
    const a = row(A, "a"), e = row(A, "e");
    expect([a.points, a.mapDiff, a.roundDiff]).toEqual([6, 2, 26]);
    expect([e.points, e.mapDiff, e.roundDiff]).toEqual([6, 2, 26]);
    expect(A.rows.map((r) => r.teamId)).toEqual(["e", "a", "c", "d"]);
  });

  it("aucun match de poule", () => {
    expect(buildGroupStandings({ id: "t", teams, matches: [m("1", "Finale", "a", "b", [[13, 2]])] })).toEqual([]);
  });
});

describe("statut et pays des équipes de poule", () => {
  it("qualifiée si elle joue la phase finale, éliminée sinon si marquée ; pays majoritaire", async () => {
    const { buildGroupStandings } = await import("./groups.js");
    const team = (id, playerIds, eliminated = false) => ({ id, name: id.toUpperCase(), playerIds, eliminated });
    const m = (id, label, a, b, sa, sb) => ({ id, label, teamAId: a, teamBId: b, mapScores: [{ a: sa, b: sb, map: "Bind" }], winnerTeamId: sa > sb ? a : b, outcome: "" });
    const t = {
      teams: [team("a", ["p1", "p2", "p3"], true), team("b", ["p4", "p5"]), team("c", ["p6"], true)],
      matches: [m("1", "Groupe — J1", "a", "b", 13, 5), m("2", "Groupe — J2", "b", "c", 13, 5), m("3", "Groupe — J3", "a", "c", 13, 5), m("4", "Finale", "a", "b", 13, 9)],
    };
    const players = [{ id: "p1", nationality: "FR" }, { id: "p2", nationality: "FR" }, { id: "p3", nationality: "BE" }, { id: "p4", nationality: "ES" }, { id: "p5", nationality: "PT" }, { id: "p6" }];
    const [g] = buildGroupStandings(t, players);
    const by = Object.fromEntries(g.rows.map((r) => [r.teamId, r]));
    expect([by.a.status, by.b.status, by.c.status]).toEqual(["qualified", "qualified", "eliminated"]);
    expect([by.a.nation?.code, by.b.nation?.label, by.c.nation]).toEqual(["FR", "Europe", null]);
  });
});

describe("départage des poules : points, face-à-face, puis maps et rounds", () => {
  const team = (id) => ({ id, name: id.toUpperCase(), playerIds: [] });
  const bo3 = (id, a, b, maps) => ({ id, label: "Groupe — J1", teamAId: a, teamBId: b, outcome: "",
    mapScores: maps.map(([x, y]) => ({ a: x, b: y, map: "Bind" })),
    winnerTeamId: maps.filter(([x, y]) => x > y).length > maps.length / 2 ? a : b });
  it("à deux : le vainqueur du face-à-face passe devant, même avec moins de maps", async () => {
    const { buildGroupStandings } = await import("./groups.js");
    // a et b à 6 points ; b a battu a, mais a a une bien meilleure différence de maps
    const t = { teams: ["a", "b", "x", "y"].map(team), matches: [
      bo3("1", "b", "a", [[13, 11], [9, 13], [13, 11]]),
      bo3("2", "a", "x", [[13, 2], [13, 3]]), bo3("3", "a", "y", [[13, 2], [13, 3]]),
      bo3("4", "x", "b", [[13, 5], [13, 6]]), bo3("5", "b", "y", [[13, 11], [8, 13], [13, 9]]),
      bo3("6", "y", "x", [[13, 9], [13, 9]]),
    ] };
    const rows = buildGroupStandings(t)[0].rows;
    expect(rows.slice(0, 2).map((r) => [r.teamId, r.points, r.mapDiff])).toEqual([["b", 6, 0], ["a", 6, 3]]);
  });
  it("à trois en boucle : face-à-face nul, départage à la différence de maps", async () => {
    const { buildGroupStandings } = await import("./groups.js");
    const t = { teams: ["a", "b", "c"].map(team), matches: [
      bo3("1", "a", "b", [[13, 2], [13, 2]]),
      bo3("2", "b", "c", [[13, 11], [9, 13], [13, 11]]),
      bo3("3", "c", "a", [[13, 11], [11, 13], [13, 11]]),
    ] };
    // maps : a 3-2 (+1), c 3-3 (0), b 2-3 (−1)
    expect(buildGroupStandings(t)[0].rows.map((r) => r.teamId)).toEqual(["a", "c", "b"]);
  });
  it("égalité parfaite au face-à-face et aux maps : départage aux rounds", async () => {
    const { buildGroupStandings } = await import("./groups.js");
    const t = { teams: ["a", "b", "c"].map(team), matches: [
      bo3("1", "a", "b", [[13, 11], [13, 11]]),
      bo3("2", "b", "c", [[13, 2], [13, 2]]),
      bo3("3", "c", "a", [[13, 11], [13, 11]]),
    ] };
    // chacune 2-2 en maps ; rounds : b +18, a 0, c −18
    expect(buildGroupStandings(t)[0].rows.map((r) => r.teamId)).toEqual(["b", "a", "c"]);
  });
  it("à trois : le face-à-face sépare la première, puis se rejoue entre les deux autres", async () => {
    const { buildGroupStandings } = await import("./groups.js");
    const t = { teams: ["a", "b", "c", "d"].map(team), matches: [
      bo3("1", "a", "b", [[13, 5], [13, 5]]), bo3("2", "a", "c", [[13, 5], [13, 5]]), bo3("3", "c", "b", [[13, 11], [13, 11]]),
      bo3("4", "d", "a", [[13, 5], [13, 5]]), bo3("5", "b", "d", [[13, 0], [13, 0]]), bo3("6", "c", "d", [[13, 0], [13, 0]]),
    ] };
    // points : a 6, b 3, c 6, d 3 → a et c à 6 (a a battu c) ; b et d à 3 (b a battu d)
    expect(buildGroupStandings(t)[0].rows.map((r) => r.teamId)).toEqual(["a", "c", "b", "d"]);
  });
});

describe("matchs d'une poule (menu dépliable)", () => {
  it("du plus récent au plus ancien, avec score et forfait", () => {
    const team = (id) => ({ id, name: id.toUpperCase(), playerIds: [] });
    const t = { date: "2025-01-01", teams: ["a", "b", "c"].map(team), matches: [
      { id: "1", label: "Poule A — J1", date: "2025-01-01", teamAId: "a", teamBId: "b", mapScores: [{ a: 13, b: 5 }, { a: 13, b: 7 }], winnerTeamId: "a", outcome: "" },
      { id: "2", label: "Poule A — J2", date: "2025-01-02", teamAId: "b", teamBId: "c", mapScores: [], winnerTeamId: "c", outcome: "forfeit" },
    ] };
    const [g] = buildGroupStandings(t);
    expect(g.games.map((x) => [x.matchId, x.teamA.score, x.teamB.score, x.outcome])).toEqual([["2", "FF", "V", "walkover"], ["1", 2, 0, null]]);
  });
});
