import { describe, it, expect } from "vitest";
import { buildSwissStandings, swissMatches } from "./swiss.js";
import { formatFromPhases } from "./phases.js";

const team = (id, extra = {}) => ({ id, name: id.toUpperCase(), playerIds: [], ...extra });
const m = (id, label, a, b, sa, sb, extra = {}) => ({
  id, label, teamAId: a, teamBId: b, mapScores: sa === null ? [] : [{ a: sa, b: sb, map: "Bind" }],
  winnerTeamId: sa === null ? extra.winner : sa > sb ? a : b, outcome: extra.outcome || "",
});
const tournament = (matches, phases = [{ type: "swiss", wins: 2, losses: 2, bestOf: 1 }], teams = ["a", "b", "c", "d"].map((id) => team(id))) =>
  ({ format: formatFromPhases(phases), teams, matches, date: "2026-01-01" });

const FOUR = [
  m("1", "Suisse — Ronde 1", "a", "b", 13, 7), m("2", "Suisse — Ronde 1", "c", "d", 13, 9),
  m("3", "Suisse — Ronde 2", "a", "c", 13, 11), m("4", "Suisse — Ronde 2", "b", "d", 13, 4),
  m("5", "Suisse — Ronde 3", "c", "b", 13, 10),
];

describe("phase suisse", () => {
  it("bilans, seuils de qualification et d'élimination, classement", () => {
    const s = buildSwissStandings(tournament(FOUR));
    expect(s.rows.map((r) => [r.teamId, r.record, r.status])).toEqual([
      ["a", "2-0", "qualified"], ["c", "2-1", "qualified"], ["b", "1-2", "eliminated"], ["d", "0-2", "eliminated"],
    ]);
    expect(s.rows[0]).toMatchObject({ buchholz: 0, mapsW: 2, mapsL: 0, roundDiff: 8 });
    expect(s.rows[1].results.map((x) => `${x.round}${x.result}${x.opponentId}`)).toEqual(["1Wd", "2La", "3Wb"]);
  });
  it("rondes regroupées par bilan avant le match", () => {
    const s = buildSwissStandings(tournament(FOUR));
    expect(s.rounds.map((r) => [r.round, r.buckets.map((b) => `${b.record}:${b.matches.length}`)])).toEqual([
      [1, ["0-0:2"]], [2, ["1-0:1", "0-1:1"]], [3, ["1-1:1"]],
    ]);
  });
  it("Buchholz départage deux bilans égaux", () => {
    // a et c à 1-0 ; a a battu b (qui gagne ensuite), c a battu d (qui perd ensuite)
    const s = buildSwissStandings(tournament([
      m("1", "Swiss R1", "c", "d", 13, 2), m("2", "Swiss R1", "a", "b", 13, 11), m("3", "Swiss R2", "b", "d", 13, 5),
    ], [{ type: "swiss", wins: 3, losses: 3, bestOf: 1 }]));
    expect(s.rows.map((r) => r.teamId).slice(0, 2)).toEqual(["a", "c"]);
    expect(s.rows.find((r) => r.teamId === "a").buchholz).toBe(0);
    expect(s.rows.find((r) => r.teamId === "c").buchholz).toBe(-2);
    expect(s.rows.every((r) => r.status === null)).toBe(true);
  });
  it("ronde déduite sans numéro, forfait compté 2-0, nul", () => {
    const t = tournament([
      m("1", "Phase suisse", "a", "b", 13, 3), m("2", "Phase suisse", "c", "d", null, null, { winner: "c", outcome: "forfeit" }),
      m("3", "Phase suisse", "a", "c", 13, 13, { outcome: "draw" }),
    ]);
    expect(swissMatches(t).map((x) => x.round)).toEqual([1, 1, 2]);
    const s = buildSwissStandings(t);
    const c = s.rows.find((r) => r.teamId === "c");
    expect(c).toMatchObject({ wins: 1, draws: 1, losses: 0, mapsW: 2, record: "1-1-0" });
  });
  it("sans match suisse : rien à afficher ; seuils par défaut sans phase réglée", () => {
    expect(buildSwissStandings(tournament([m("1", "Finale", "a", "b", 13, 2)]))).toBe(null);
    const s = buildSwissStandings({ format: { groups: false }, teams: ["a", "b"].map((id) => team(id)), matches: [m("1", "Swiss R1", "a", "b", 13, 2)] });
    expect([s.wins, s.losses]).toEqual([3, 3]);
  });
});
