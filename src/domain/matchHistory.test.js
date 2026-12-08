import { describe, it, expect } from "vitest";
import { sortRows, nextSort, isMissing } from "./tableSort.js";
import { playerMatchHistory, teamMatchHistory, filterMatchHistory, matchHistoryOptions } from "./matchHistory.js";

describe("tri des tableaux", () => {
  const rows = [{ n: "a", v: 1.1 }, { n: "b", v: null }, { n: "c", v: 0 }, { n: "d", v: 2 }, { n: "e", v: "" }, { n: "f", v: 1.1 }];
  it("valeurs absentes toujours en bas, 0 compté comme une vraie valeur", () => {
    expect(sortRows(rows, (r) => r.v, "desc").map((r) => r.n)).toEqual(["d", "a", "f", "c", "b", "e"]);
    expect(sortRows(rows, (r) => r.v, "asc").map((r) => r.n)).toEqual(["c", "a", "f", "d", "b", "e"]);
  });
  it("texte : ordre alphabétique sans tenir compte des accents ni de la casse", () => {
    const names = [{ n: "Éclair" }, { n: "alpha" }, { n: "Delta" }];
    expect(sortRows(names, (r) => r.n, "asc").map((r) => r.n)).toEqual(["alpha", "Delta", "Éclair"]);
  });
  it("clic sur les en-têtes", () => {
    expect(nextSort(null, "acs")).toEqual({ key: "acs", dir: "desc" });
    expect(nextSort({ key: "acs", dir: "desc" }, "acs")).toEqual({ key: "acs", dir: "asc" });
    expect(nextSort({ key: "acs", dir: "asc" }, "name", "asc")).toEqual({ key: "name", dir: "asc" });
  });
  it("valeur absente", () => {
    expect([null, undefined, "", NaN].every(isMissing)).toBe(true);
    expect([0, "0", false].some(isMissing)).toBe(false);
  });
});

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const teams = [{ id: "a", name: "DRX", playerIds: [...five("d"), "d6"] }, { id: "b", name: "T1", playerIds: five("t") }, { id: "c", name: "Gen.G", playerIds: five("g") }];
const map = (a, b, lineupA, agents = {}, name = "Ascent") => ({ a, b, map: name, lineupA, lineupB: five("t"), agents });
const t = {
  id: "t1", name: "Masters", type: "Masters", date: "2026-03-01", teams,
  matches: [
    { id: "m1", label: "J1", teamAId: "a", teamBId: "b", date: "2026-03-01", stats: { d1: { rating: 1.3, acs: 250, kill: 40, death: 30, assist: 10, kast: 0.75 } },
      mapScores: [map(13, 7, five("d"), { d1: "Jett" }), map(10, 13, five("d"), { d1: "Raze" }, "Bind"), map(13, 11, five("d"), { d1: "Jett" }, "Lotus")] },
    // d1 remplacé par d6 : il ne joue pas ce match
    { id: "m2", label: "J2", teamAId: "c", teamBId: "a", date: "2026-03-02", stats: {},
      mapScores: [{ a: 13, b: 5, map: "Haven", lineupA: five("g"), lineupB: ["d6", "d2", "d3", "d4", "d5"] }, { a: 13, b: 9, map: "Split", lineupA: five("g"), lineupB: ["d6", "d2", "d3", "d4", "d5"] }] },
    { id: "m3", label: "J3", teamAId: "a", teamBId: "c", date: "2026-03-03", stats: {},
      mapScores: [map(13, 2, five("d"), { d1: "Jett" }), map(13, 4, five("d"), { d1: "Jett" }, "Haven")].map((m) => ({ ...m, lineupB: five("g") })) },
  ],
};

describe("historique des matchs d'un joueur", () => {
  const rows = playerMatchHistory("d1", [t]);
  it("seulement les matchs joués, du plus récent au plus ancien", () => {
    expect(rows.map((r) => r.matchId)).toEqual(["m3", "m1"]);
  });
  it("résultat, score, agents, stats et Elo", () => {
    const m1 = rows.find((r) => r.matchId === "m1");
    expect(m1).toMatchObject({ result: "W", mapsWon: 2, mapsLost: 1, opponentName: "T1", teamName: "DRX", agents: ["Jett", "Raze"], rating: 1.3, acs: 250, kast: 75, kill: 40 });
    expect(m1.eloDelta).toBeGreaterThan(0);
    // stats absentes : null, pas 0
    expect(rows.find((r) => r.matchId === "m3")).toMatchObject({ rating: null, acs: null, kast: null });
  });
  it("filtres", () => {
    expect(filterMatchHistory(rows, { agent: "Raze" }).map((r) => r.matchId)).toEqual(["m1"]);
    expect(filterMatchHistory(rows, { opponentKey: "name:gen.g" }).map((r) => r.matchId)).toEqual(["m3"]);
    expect(filterMatchHistory(rows, { result: "L" })).toEqual([]);
    const o = matchHistoryOptions(rows);
    expect(o.agents).toEqual(["Jett", "Raze"]);
    expect(o.opponents.map(([, n]) => n)).toEqual(["Gen.G", "T1"]);
  });
});

describe("historique des matchs d'une équipe", () => {
  const rows = teamMatchHistory("name:drx", [t]);
  it("tous les matchs de l'organisation, côté A ou B", () => {
    expect(rows.map((r) => [r.matchId, r.result, `${r.mapsWon}-${r.mapsLost}`])).toEqual([["m3", "W", "2-0"], ["m2", "L", "0-2"], ["m1", "W", "2-1"]]);
    expect(rows.find((r) => r.matchId === "m2")).toMatchObject({ roundsFor: 14, roundsAgainst: 26, roundDiff: -12, mapNames: ["Haven", "Split"] });
    expect(rows.every((r) => typeof r.eloDelta === "number")).toBe(true);
  });
});
