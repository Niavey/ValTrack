import { describe, it, expect } from "vitest";
import { computeTeamMapPool, computeTeamAgents, recentForm, teamEloSeries, playerEloSeries, playerRatingSeries, computePlayerSplits, teamRecordByType } from "./insights.js";
import { computeEloState, computeTeamElo } from "./elo.js";

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const teamsOf = (suffix = "") => [
  { id: "a" + suffix, name: "DRX", playerIds: five("d") },
  { id: "b" + suffix, name: "T1", playerIds: five("t") },
];
const comp = (ids, agents) => Object.fromEntries(ids.map((id, i) => [id, agents[i]]));
const DRX_COMP = ["Jett", "Omen", "Sova", "Killjoy", "Kayo"];
const T1_COMP = ["Raze", "Viper", "Fade", "Cypher", "Breach"];
const map = (name, a, b, pick, extra = {}) => ({
  map: name, a, b, pick, lineupA: five("d"), lineupB: five("t"),
  agents: { ...comp(five("d"), DRX_COMP), ...comp(five("t"), T1_COMP) }, ...extra,
});
const stats = (rating) => Object.fromEntries([...five("d"), ...five("t")].map((id) => [id, { rating, kill: 15, death: 15 }]));

const t1 = {
  id: "t1", name: "Split 1", type: "Split", date: "2025-01-10", teams: teamsOf("1"),
  matches: [{
    id: "m1", label: "J1", teamAId: "a1", teamBId: "b1", stats: stats(1.1),
    mapScores: [map("Ascent", 13, 5, "A", { veto: { bans: [{ side: "A", map: "Bind" }, { side: "B", map: "Lotus" }] } }), map("Haven", 9, 13, "B"), map("Split", 13, 11, "decider")],
  }],
};
const t2 = {
  id: "t2", name: "Masters", type: "Masters", date: "2025-03-10", teams: teamsOf("2"),
  matches: [
    { id: "m2", label: "J1", teamAId: "a2", teamBId: "b2", stats: stats(0.9), mapScores: [map("Ascent", 13, 7, "A"), map("Lotus", 5, 13, "B"), map("Bind", 6, 13, "decider")] },
    { id: "m3", label: "Finale", teamAId: "a2", teamBId: "b2", stats: stats(1.3), mapScores: [map("Ascent", 13, 10, "A"), map("Haven", 13, 8, "B")] },
  ],
};
const tournaments = [t2, t1]; // ordre volontairement mélangé : tout est rejoué chronologiquement

describe("map pool d'une équipe", () => {
  const pool = computeTeamMapPool("name:drx", tournaments);
  const ascent = pool.maps.find((r) => r.map === "Ascent");
  it("compte les maps jouées, victoires et rounds", () => {
    expect(ascent).toMatchObject({ played: 3, wins: 3, picks: 3, roundsFor: 39, roundsAgainst: 22 });
    expect(pool.maps.find((r) => r.map === "Haven")).toMatchObject({ played: 2, wins: 1, opponentPicks: 2 });
    expect(pool.maps.find((r) => r.map === "Split")).toMatchObject({ deciders: 1 });
  });
  it("sépare les bans de l'équipe et ceux de l'adversaire", () => {
    expect(pool.maps.find((r) => r.map === "Bind")).toMatchObject({ bans: 1, opponentBans: 0 });
    expect(pool.maps.find((r) => r.map === "Lotus")).toMatchObject({ bans: 0, opponentBans: 1 });
    expect(pool.mostBanned.map).toBe("Bind");
  });
  it("meilleure et pire map (au moins 2 maps jouées)", () => {
    expect(pool.best.map).toBe("Ascent");
    expect(pool.worst.map).toBe("Haven");
  });
  it("vu depuis l'adversaire, tout est inversé", () => {
    const other = computeTeamMapPool("name:t1", tournaments);
    expect(other.maps.find((r) => r.map === "Ascent")).toMatchObject({ played: 3, wins: 0, opponentPicks: 3 });
    expect(other.maps.find((r) => r.map === "Lotus")).toMatchObject({ bans: 1 });
  });
});

describe("agents et compos d'une équipe", () => {
  const agents = computeTeamAgents("name:drx", tournaments);
  it("pick rate par agent sur les maps renseignées", () => {
    expect(agents.maps).toBe(8);
    expect(agents.agents.find((a) => a.agent === "Jett")).toMatchObject({ picks: 8, pickRate: 1 });
  });
  it("compo la plus jouée par map, avec son bilan", () => {
    const ascent = agents.comps.find((c) => c.mapName === "Ascent");
    expect(ascent).toMatchObject({ played: 3, wins: 3 });
    expect(ascent.agents).toHaveLength(5);
    expect(new Set(agents.comps.map((c) => c.mapName)).size).toBe(agents.comps.length);
  });
});

describe("forme récente et courbes", () => {
  const drx = computeTeamElo(tournaments).find((r) => r.key === "name:drx");
  it("forme : derniers résultats et série en cours", () => {
    const form = recentForm(drx.history, 10);
    expect(form.results.map((h) => h.result)).toEqual(["W", "L", "W"]);
    expect(form.streak).toEqual({ result: "W", count: 1 });
  });
  it("courbe d'Elo d'équipe : un point par match, dans l'ordre", () => {
    const series = teamEloSeries(drx.history);
    expect(series.map((p) => p.matchId)).toEqual(["m1", "m2", "m3"]);
    expect(series[0].value).toBeGreaterThan(series[1].value);
    expect(series[0].date).toBe("2025-01-10");
  });
  it("courbes d'un joueur : Elo et Rating", () => {
    const history = computeEloState(tournaments).players.get("d1").history;
    expect(playerEloSeries(history)).toHaveLength(3);
    expect(playerRatingSeries("d1", tournaments).map((p) => p.value)).toEqual([1.1, 0.9, 1.3]);
  });
  it("bilan par type de tournoi", () => {
    expect(teamRecordByType(drx.history)).toEqual([
      expect.objectContaining({ type: "Masters", matches: 2, wins: 1 }),
      expect.objectContaining({ type: "Split", matches: 1, wins: 1 }),
    ]);
  });
});

describe("splits d'un joueur", () => {
  it("par équipe et par type de tournoi", () => {
    const splits = computePlayerSplits("d1", tournaments);
    expect(splits.byTeam).toHaveLength(1);
    expect(splits.byTeam[0]).toMatchObject({ label: "DRX", matches: 3, wins: 2, losses: 1, first: "2025-01-10", last: "2025-03-10" });
    expect(splits.byTeam[0].stats.rating).toBeCloseTo((1.1 + 0.9 + 1.3) / 3);
    const masters = splits.byType.find((g) => g.key === "Masters");
    expect(masters).toMatchObject({ matches: 2, wins: 1 });
    expect(masters.stats.rating).toBeCloseTo(1.1);
  });
});
