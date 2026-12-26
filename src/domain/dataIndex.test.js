import { describe, it, expect } from "vitest";
import { dataIndex, byId } from "./dataIndex.js";
import { findMatch } from "./matchPage.js";

const team = (id, name, playerIds, organizationId) => ({ id, name, playerIds, ...(organizationId ? { organizationId } : {}) });
const match = (id, a, b, date) => ({ id, label: "Finale", date, teamAId: a, teamBId: b, mapScores: [{ a: 13, b: 7, map: "Bind" }], winnerTeamId: a, stats: {} });
const t1 = { id: "t1", name: "Kickoff", date: "2025-01-01", teams: [team("a", "Alpha", ["p1"], "org-a"), team("b", "Beta", ["p2"])], matches: [match("m1", "a", "b", "2025-01-02")] };
const t2 = { id: "t2", name: "Masters", date: "2025-03-01", teams: [team("x", "Alpha Esports", ["p1"], "org-a"), team("y", "Gamma", ["p3"])], matches: [match("m2", "y", "x", "2025-03-02"), match("m3", "x", "y", "2025-03-03")] };

describe("index central des données", () => {
  it("accès direct : tournoi, match avec son tournoi, équipe d'un tournoi", () => {
    const idx = dataIndex([t1, t2]);
    expect(idx.tournament("t2")).toBe(t2);
    expect(idx.tournament("absent")).toBe(null);
    expect(idx.match("m2")).toEqual({ tournament: t2, match: t2.matches[0] });
    expect(idx.match("absent")).toBe(null);
    expect(findMatch([t1, t2], "m1").tournament).toBe(t1);
    expect(idx.teamOf(t2, "x").name).toBe("Alpha Esports");
    expect(idx.teamOf(t2, "a")).toBe(null);
  });

  it("matchs d'une organisation et d'un joueur, dans l'ordre réel ; nom le plus récent", () => {
    const idx = dataIndex([t1, t2]);
    expect(idx.orgMatches("org-a").map((e) => e.m.id)).toEqual(["m1", "m2", "m3"]);
    expect(idx.orgMatches("name:beta").map((e) => e.m.id)).toEqual(["m1"]);
    expect(idx.orgName("org-a")).toBe("Alpha Esports");
    // joueur : d'après les compos de maps (ou les stats) — ici aucune compo ni stat : aucun match
    expect(idx.playerMatches("p1")).toEqual([]);
    const withLineup = { ...t1, matches: [{ ...t1.matches[0], mapScores: [{ a: 13, b: 7, map: "Bind", lineupA: ["p1"], lineupB: ["p2"] }] }] };
    const idx2 = dataIndex([withLineup]);
    expect(idx2.playerMatches("p1").map((e) => [e.m.id, e.participation.side])).toEqual([["m1", "A"]]);
  });

  it("reconstruit quand les données changent (nouveau tableau), réutilisé sinon", () => {
    const list = [t1, t2];
    expect(dataIndex(list)).toBe(dataIndex(list));
    const updated = [t1, { ...t2, matches: [...t2.matches, match("m4", "x", "y", "2025-03-04")] }];
    expect(dataIndex(updated).match("m4")?.match.id).toBe("m4");
    expect(dataIndex(list).match("m4")).toBe(null);
  });

  it("byId : map par identifiant, mise en cache par tableau", () => {
    const players = [{ id: "p1", name: "A" }, { id: "p2", name: "B" }];
    expect(byId(players).get("p2").name).toBe("B");
    expect(byId(players)).toBe(byId(players));
    expect(byId(null).size).toBe(0);
  });
});
