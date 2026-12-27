import { describe, it, expect } from "vitest";
import { teamNation, regionOf, nationOfPlayers, nationFilterOptions, matchesNation } from "./teamNation.js";

const nation = (codes) => {
  const players = codes.map((c, i) => ({ id: `p${i}`, nationality: c }));
  return teamNation({ playerIds: players.map((p) => p.id).concat("inconnu") }, new Map(players.map((p) => [p.id, p])));
};

describe("pays d'une équipe", () => {
  it("pays le plus représenté (au moins 2 joueurs, devant les autres)", () => {
    expect(nation(["FR", "FR", "FR", "BE", "DE"])).toMatchObject({ kind: "country", code: "FR", label: "France" });
    expect(nation(["RU", "RU", "UA", "KZ", "PL"])).toMatchObject({ kind: "country", code: "RU" });
    expect(nation(["JP"])).toMatchObject({ kind: "country", code: "JP" });
  });
  it("égalité ou aucun pays majoritaire : région, continent, puis international", () => {
    expect(nation(["FR", "FR", "DE", "DE", "ES"])).toMatchObject({ kind: "region", id: "europe", label: "Europe", flag: "eu" });
    expect(nation(["TH", "PH", "ID", "SG", "VN"])).toMatchObject({ kind: "region", id: "sea", flag: "asean" });
    expect(nation(["KR", "JP", "SG", "TH", "CN"])).toMatchObject({ kind: "region", id: "asia", label: "Asie", flag: null });
    expect(nation(["US", "CA", "BR", "AR", "MX"])).toMatchObject({ kind: "region", id: "americas", label: "Amériques" });
    expect(nation(["FR", "US", "KR", "BR", "AU"])).toMatchObject({ kind: "region", id: "international", flag: "un" });
    expect(nation(["FR", "XX"])).toMatchObject({ id: "international" });
  });
  it("aucune nationalité connue", () => {
    expect(nation([])).toBe(null);
    expect(regionOf("fr")).toBe("europe");
  });
});

describe("pays des équipes : roster actuel et filtre", () => {
  const byId = new Map([["a", "FR"], ["b", "FR"], ["c", "DE"], ["d", "KR"], ["e", "KR"], ["f", "BR"]].map(([id, nationality]) => [id, { id, nationality }]));
  it("pays d'après une liste de joueurs", () => {
    expect(nationOfPlayers(["a", "b", "c"], byId)).toMatchObject({ kind: "country", code: "FR" });
    expect(nationOfPlayers(["a", "c"], byId)).toMatchObject({ kind: "region", id: "europe" });
    expect(nationOfPlayers(["x"], byId)).toBe(null);
  });
  it("choix du filtre et correspondance", () => {
    const fr = nationOfPlayers(["a", "b"], byId), de = nationOfPlayers(["c"], byId), eu = nationOfPlayers(["a", "c"], byId), kr = nationOfPlayers(["d", "e"], byId), world = nationOfPlayers(["a", "d", "f"], byId);
    const { regions, countries } = nationFilterOptions([fr, de, eu, kr, world, null]);
    expect(regions.map((r) => [r.key, r.count])).toEqual([["r:asia", 1], ["r:eastasia", 1], ["r:europe", 3], ["r:international", 1]]);
    expect(countries.map((c) => c.key).sort()).toEqual(["c:DE", "c:FR", "c:KR"]);
    expect([fr, de, eu, kr, world, null].map((n) => matchesNation(n, "r:europe"))).toEqual([true, true, true, false, false, false]);
    expect([fr, de, eu].map((n) => matchesNation(n, "c:FR"))).toEqual([true, false, false]);
    expect(matchesNation(null, "")).toBe(true);
    // un continent regroupe ses régions
    const br = nationOfPlayers(["f"], byId), asia = nationOfPlayers(["d", "f2"], new Map([...byId, ["f2", { id: "f2", nationality: "SG" }]]));
    const opts = nationFilterOptions([kr, br, asia]).regions.map((r) => [r.key, r.count]);
    expect(opts).toEqual([["r:southamerica", 1], ["r:americas", 1], ["r:asia", 2], ["r:eastasia", 1]]);
    expect([kr, asia, br].map((n) => matchesNation(n, "r:asia"))).toEqual([true, true, false]);
  });
});
