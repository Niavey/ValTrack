import { describe, it, expect } from "vitest";
import { teamNation, regionOf } from "./teamNation.js";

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
