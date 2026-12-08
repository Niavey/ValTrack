import { describe, it, expect } from "vitest";
import { computeEloState, chronologicalMatches } from "./elo.js";
import { historicalRanking, eloSnapshotOptions } from "./eloHistory.js";

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const teamsOf = (s) => [{ id: "a" + s, name: "DRX", playerIds: five("d") }, { id: "b" + s, name: "T1", playerIds: five("t") }];
const win = (id, date, winnerA = true) => ({ id, label: id, teamAId: "a" + id[0], teamBId: "b" + id[0], date, stats: {},
  mapScores: [{ a: winnerA ? 13 : 5, b: winnerA ? 5 : 13, lineupA: five("d"), lineupB: five("t") }] });

// Split de janvier à mars ; Masters en plein milieu (février), terminé et gagné par T1
const split = { id: "s", name: "Split", type: "Split", date: "2025-01-10", teams: teamsOf("s"),
  matches: [win("s1", "2025-01-10"), win("s2", "2025-03-01")] };
const masters = { id: "m", name: "Masters", type: "Masters", date: "2025-02-01", teams: teamsOf("m"), finished: true, winnerTeamId: "bm",
  matches: [win("m1", "2025-02-01", false)] };
const all = [split, masters];

describe("chronologie Elo globale", () => {
  it("rejoue les matchs dans l'ordre des dates, même entre tournois qui se chevauchent", () => {
    expect(chronologicalMatches(all).map(({ m }) => m.id)).toEqual(["s1", "m1", "s2"]);
    const history = computeEloState(all).players.get("d1").history.filter((h) => h.type === "match");
    expect(history.map((h) => h.matchId)).toEqual(["s1", "m1", "s2"]);
  });
  it("une photo du classement à la fin de chaque tournoi, dans l'ordre", () => {
    const snaps = computeEloState(all).snapshots;
    expect(snaps.map((s) => [s.tournamentId, s.date])).toEqual([["m", "2025-02-01"], ["s", "2025-03-01"]]);
  });
  it("chaque photo : meilleur Elo, matchs et dernière équipe à ce moment-là", () => {
    const state = computeEloState(all);
    const [afterMasters, end] = state.snapshots;
    const t1 = state.players.get("t1").history;
    // après le Masters : 2 matchs (s1, m1), titre compris dans le meilleur Elo
    const upTo = t1.slice(0, 3);
    expect(afterMasters.players.get("t1")).toEqual({
      elo: upTo.at(-1).eloAfter, peak: Math.max(...upTo.map((h) => h.eloAfter)), teamName: "T1", orgKey: upTo[1].orgKey, matches: 2,
    });
    expect(end.players.get("t1").matches).toBe(3);
    expect(end.players.get("t1").peak).toBe(Math.max(...t1.map((h) => h.eloAfter)));
  });
});

describe("classement historique", () => {
  it("rang, variation depuis la photo précédente et évolution du rang", () => {
    const afterMasters = historicalRanking(all, "m");
    // T1 a gagné le Masters (match + bonus de titre) : devant DRX
    expect(afterMasters.rows[0].id.startsWith("t")).toBe(true);
    expect(afterMasters.rows.every((r) => r.isNew)).toBe(true);
    const end = historicalRanking(all, "s");
    const d1 = end.rows.find((r) => r.id === "d1");
    expect(d1.isNew).toBe(false);
    expect(d1.delta).toBeGreaterThan(0); // victoire en mars
    expect(d1.rankChange).toBeGreaterThan(0); // remonte
    expect(d1.peak).toBeGreaterThanOrEqual(d1.elo);
    expect(d1.teamName).toBe("DRX");
  });
  it("options : tournois du plus récent au plus ancien et fins de saison", () => {
    const opts = eloSnapshotOptions(all);
    expect(opts.tournaments.map((s) => s.tournamentId)).toEqual(["s", "m"]);
    expect(opts.seasons).toEqual([{ year: "2025", tournamentId: "s", ongoing: true }]);
  });
  it("filtre par nombre de matchs joués à cette date", () => {
    expect(historicalRanking(all, "m", { minMatches: 3 }).rows).toHaveLength(0);
  });
});
