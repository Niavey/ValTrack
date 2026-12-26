import { describe, it, expect } from "vitest";
import { orderedKeys, visibleKeys, cleanPref, moveKey, toggleKey } from "./columnPrefs.js";

const D = ["name", "rating", "acs", "kd", "elo"];
const L = ["name"];

describe("réglage des colonnes d'un tableau", () => {
  it("sans réglage : colonnes d'origine", () => {
    expect(visibleKeys(D, null, L)).toEqual(D);
  });
  it("masquer, déplacer, revenir à l'origine (réglage vide = null)", () => {
    let p = toggleKey(D, null, "acs", L);
    expect(visibleKeys(D, p, L)).toEqual(["name", "rating", "kd", "elo"]);
    p = moveKey(D, p, "elo", -1, L);
    expect(orderedKeys(D, p, L)).toEqual(["name", "rating", "acs", "elo", "kd"]);
    expect(visibleKeys(D, p, L)).toEqual(["name", "rating", "elo", "kd"]);
    p = moveKey(D, p, "elo", 1, L);
    p = toggleKey(D, p, "acs", L);
    expect(p).toBe(null);
  });
  it("la colonne verrouillée reste visible et en tête", () => {
    expect(toggleKey(D, null, "name", L)).toBe(null);
    expect(moveKey(D, null, "rating", -1, L)).toBe(null);
    expect(orderedKeys(D, { order: ["elo", "name", "rating"], hidden: ["name"] }, L)[0]).toBe("name");
    expect(visibleKeys(D, { order: D, hidden: ["name"] }, L)).toContain("name");
  });
  it("colonne supprimée ignorée, colonne nouvelle insérée après sa voisine d'origine", () => {
    const pref = { order: ["name", "kd", "rating", "old"], hidden: ["old"] };
    expect(orderedKeys(D, pref, L)).toEqual(["name", "kd", "elo", "rating", "acs"]);
    expect(cleanPref(D, pref, L)).toEqual({ order: ["name", "kd", "elo", "rating", "acs"], hidden: [] });
  });
});
