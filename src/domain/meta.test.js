import { describe, it, expect } from "vitest";
import { agentMapHeatmap, playerDuos } from "./meta.js";

const row = (mapName, A, B) => ({ mapName, agents: { A: new Set(A), B: new Set(B) } });

describe("heatmap agents × maps", () => {
  it("part des compositions de la map qui contiennent l'agent", () => {
    const h = agentMapHeatmap([
      row("Ascent", ["Omen", "Jett"], ["Omen", "Sova"]),
      row("Ascent", ["Omen"], []),
      row("Bind", ["Viper"], ["Viper", "Raze"]),
    ]);
    expect(h.maps).toEqual([{ map: "Ascent", comps: 3 }, { map: "Bind", comps: 2 }]);
    expect(h.rate("Ascent", "Omen")).toBe(1);
    expect(h.rate("Ascent", "Jett")).toBeCloseTo(1 / 3);
    expect(h.rate("Bind", "Omen")).toBe(0);
    expect(h.rate("Haven", "Omen")).toBe(null);
    // agents rangés par rôle (duellistes d'abord), puis par pick rate global
    expect(h.agents.map((a) => a.agent)).toEqual(["Jett", "Raze", "Omen", "Viper", "Sova"]);
  });
});

describe("duos d'un joueur", () => {
  const teams = [{ id: "a", name: "DRX", playerIds: ["p1", "p2", "p3"] }, { id: "b", name: "T1", playerIds: ["q1"] }];
  const match = (id, lineupA, win, rating) => ({
    id, teamAId: "a", teamBId: "b",
    mapScores: [{ a: win ? 13 : 5, b: win ? 5 : 13, lineupA, lineupB: ["q1"] }],
    stats: { p1: { rating } },
  });
  const tournaments = [{ id: "t", name: "Split", date: "2026-01-01", teams, matches: [
    match("m1", ["p1", "p2"], true, 1.4),
    match("m2", ["p1", "p2"], false, 1.0),
    match("m3", ["p1", "p3"], true, 0.8),
  ] }];
  it("matchs ensemble, bilan, Rating avec et sans", () => {
    const duos = playerDuos("p1", tournaments, { minMatches: 1 });
    expect(duos.map((d) => d.id)).toEqual(["p2", "p3"]);
    expect(duos[0]).toMatchObject({ matches: 2, wins: 1, losses: 1, matchesWithout: 1 });
    expect(duos[0].ratingWith).toBeCloseTo(1.2);
    expect(duos[0].ratingWithout).toBeCloseTo(0.8);
    expect(playerDuos("p1", tournaments, { minMatches: 2 }).map((d) => d.id)).toEqual(["p2"]);
  });
});
