import { describe, it, expect } from "vitest";
import { viewToHash, hashToView } from "./routing.js";

describe("adresses des pages", () => {
  const views = [
    { name: "leaderboard" }, { name: "player", id: "abc123" }, { name: "tournaments" },
    { name: "tournament", id: "t-1" }, { name: "records" }, { name: "teams" },
    { name: "team", key: "name:team liquid" }, { name: "agents" }, { name: "agent", agent: "KAY/O" },
    { name: "maps" }, { name: "map", map: "Haven" }, { name: "match", id: "m-42" }, { name: "quality" }, { name: "quality", id: "t-1" },
  ];
  it("aller-retour page → adresse → page", () => {
    views.forEach((v) => expect(hashToView(viewToHash(v))).toEqual(v));
  });
  it("adresses lisibles", () => {
    expect(viewToHash({ name: "team", key: "org_drx" })).toBe("#/equipe/org_drx");
    expect(viewToHash({ name: "agent", agent: "KAY/O" })).toBe("#/agent/KAY%2FO");
    expect(viewToHash({ name: "quality", id: "t-1" })).toBe("#/donnees/t-1");
  });
  it("adresse vide ou inconnue → rien (page par défaut)", () => {
    expect(hashToView("")).toBe(null);
    expect(hashToView("#/nimporte")).toBe(null);
    expect(hashToView("#/joueur")).toBe(null);
  });
});
