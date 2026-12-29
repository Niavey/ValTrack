import { describe, it, expect } from "vitest";
import { searchKey, matchScore, searchItems } from "./search.js";

describe("recherche", () => {
  it("sans accents ni majuscules", () => {
    expect(searchKey("Säyf")).toBe("sayf");
    expect(matchScore(searchKey("Säyf"), "sayf")).toBe(0);
  });
  it("début, début de mot, contient", () => {
    expect(matchScore("team liquid", "liq")).toBe(1);
    expect(matchScore("fnatic", "nat")).toBe(2);
    expect(matchScore("fnatic", "xyz")).toBe(null);
  });
  it("une faute de frappe à partir de 4 lettres", () => {
    expect(matchScore("chronicle", "chornicle")).toBe(3); // inversion
    expect(matchScore("chronicle", "chronicel")).toBe(3);
    expect(matchScore("chronicle", "chrn")).toBe(3); // début à une lettre près
    expect(matchScore("aspas", "asp")).toBe(0);
    expect(matchScore("aspas", "aspz")).toBe(3);
    expect(matchScore("aspas", "abc")).toBe(null); // moins de 4 lettres : pas de tolérance
    expect(matchScore("chronicle", "chrxxcle")).toBe(null); // deux fautes
  });
  it("tri : exact avant faute de frappe", () => {
    const names = ["Derke", "Dreke", "Derek"];
    const found = searchItems(names, "derk", (x) => x);
    expect(found[0]).toBe("Derke");
    expect([...found].sort()).toEqual(["Derek", "Derke", "Dreke"]);
  });
});
