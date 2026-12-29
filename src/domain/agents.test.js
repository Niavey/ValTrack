import { describe, it, expect } from "vitest";
import { computeRole, collectAgentPlays, topAgents, usualAgents } from "./agents.js";
import { canonicalAgent, agentRole } from "./valorant.js";

const plays = (...agents) => agents.map((agent) => ({ agent, role: agentRole(agent) }));
const repeat = (agent, n) => Array.from({ length: n }, () => agent);

describe("agents", () => {
  it("reconnaît un agent quelle que soit l'écriture", () => {
    expect(canonicalAgent(" kayo ")).toBe("KAY/O");
    expect(canonicalAgent("jett")).toBe("Jett");
    expect(agentRole("Viper")).toBe("controller");
    expect(canonicalAgent("NouvelAgent")).toBe("NouvelAgent");
  });
});

describe("computeRole", () => {
  it("majorité de sentinelles → Sentinelle", () => {
    expect(computeRole(plays(...repeat("Killjoy", 8), "Sova", "Jett")).role).toBe("sentinel");
  });

  it("beaucoup de rôles différents → Flex", () => {
    expect(computeRole(plays("Jett", "Sova", "Omen", "Killjoy", "Raze", "Fade", "Astra", "Cypher")).role).toBe("flex");
  });

  it("ex-duelliste qui ne joue plus que smoker depuis un moment → Smoker", () => {
    const history = plays(...repeat("Jett", 60), ...repeat("Omen", 40));
    expect(computeRole(history).role).toBe("controller");
  });

  // Viper : agent hybride, interprétée selon les autres agents du joueur
  // mélange régulier (les maps récentes comptent plus : on alterne pour ne pas biaiser)
  const mix = (counts) => {
    const queues = Object.entries(counts).map(([a, n]) => repeat(a, n));
    const out = [];
    while (queues.some((q) => q.length)) queues.forEach((q) => { if (q.length) out.push(q.pop()); });
    return plays(...out);
  };
  it.each([
    ["Killjoy, Cypher, Viper", { Killjoy: 4, Cypher: 2, Viper: 4 }, "sentinel"],
    ["Deadlock, Vyse, Viper", { Deadlock: 3, Vyse: 3, Viper: 4 }, "sentinel"],
    ["Omen, Astra, Viper", { Omen: 3, Astra: 3, Viper: 4 }, "controller"],
    ["Brimstone, Harbor, Viper", { Brimstone: 3, Harbor: 3, Viper: 4 }, "controller"],
    ["Killjoy, Omen, Viper, Sova", { Killjoy: 3, Omen: 3, Viper: 3, Sova: 3 }, "flex"],
    ["Viper presque exclusivement", { Viper: 9, Killjoy: 1 }, "controller"],
  ])("Viper : %s", (_, counts, expected) => {
    expect(computeRole(mix(counts)).role).toBe(expected);
  });
  it("Viper à 50 % avec des sentinelles : Sentinelle (avant : Flex), répartition officielle conservée", () => {
    const r = computeRole(mix({ Killjoy: 5, Viper: 5 }));
    expect(r.role).toBe("sentinel");
    expect(r.shares.sentinel).toBeCloseTo(1);
    expect(r.officialShares.sentinel).toBeCloseTo(0.5, 1);
    expect(r.officialShares.controller).toBeCloseTo(0.5, 1);
    expect(r.secondary).toEqual(["controller"]); // Smoker situationnel
  });
  it("Viper avec des duellistes seulement : elle reste Smoker", () => {
    const r = computeRole(mix({ Jett: 5, Viper: 5 }));
    expect(r.shares.controller).toBeCloseTo(0.5, 1);
  });

  it("pas assez de maps → pas de rôle", () => {
    expect(computeRole(plays("Jett", "Jett")).role).toBe(null);
  });
});

describe("collectAgentPlays / topAgents", () => {
  const tournament = {
    id: "t", name: "Split", date: "2026-01-01",
    teams: [{ id: "a", name: "DRX", playerIds: ["p1"] }, { id: "b", name: "T1", playerIds: ["p2"] }],
    matches: [{
      id: "m", teamAId: "a", teamBId: "b",
      mapScores: [
        { a: 13, b: 8, map: "Ascent", lineupA: ["p1"], lineupB: ["p2"], agents: { p1: "jett", p2: "Omen" } },
        { a: 9, b: 13, map: "Bind", lineupA: ["p1"], lineupB: ["p2"], agents: { p1: "Raze", p2: "Omen" } },
        { a: 13, b: 3, map: "Haven", lineupA: ["p1"], lineupB: ["p2"], agents: { p1: "Jett" } },
        { a: "", b: "", agents: { p1: "Sage" } },
      ],
    }],
  };
  const all = collectAgentPlays([tournament]);

  it("une ligne par joueur et par map jouée avec agent", () => {
    expect(all).toHaveLength(5);
    expect(all[0]).toMatchObject({ playerId: "p1", agent: "Jett", role: "duelist", mapName: "Ascent", won: true, teamName: "DRX" });
    expect(all.find((p) => p.playerId === "p2" && p.mapName === "Bind").won).toBe(true);
  });

  it("top agents avec maps, part et taux de victoire", () => {
    const top = topAgents(all.filter((p) => p.playerId === "p1"));
    expect(top[0]).toMatchObject({ agent: "Jett", maps: 2, wins: 2 });
    expect(top[0].share).toBeCloseTo(2 / 3);
    expect(top[1]).toMatchObject({ agent: "Raze", maps: 1, winRate: 0 });
  });
});

describe("agents habituels avant un match", () => {
  it("ignore les matchs postérieurs", () => {
    const plays = [
      { playerId: "p", agent: "Jett", tournamentId: "t1", matchId: "m1" },
      { playerId: "p", agent: "Raze", tournamentId: "t2", matchId: "m2" },
      { playerId: "p", agent: "Raze", tournamentId: "t2", matchId: "m3" },
    ];
    const ts = [
      { id: "t1", date: "2025-01-01", teams: [], matches: [{ id: "m1" }] },
      { id: "t2", date: "2025-02-01", teams: [], matches: [{ id: "m2" }, { id: "m3" }] },
    ];
    expect(usualAgents(plays, ts).get("p")).toBe("Raze");
    expect(usualAgents(plays, ts, { tournamentId: "t1" }).get("p")).toBe("Jett");
    expect(usualAgents(plays, ts, { tournamentId: "t2", matchId: "m2" }).get("p")).toBe("Jett");
  });
});
