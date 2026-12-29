import { describe, it, expect } from "vitest";
import { viewToHash, hashToView, pageKey, restoredView } from "./routing.js";

describe("adresses des pages", () => {
  const views = [
    { name: "home" }, { name: "leaderboard" }, { name: "player", id: "abc123" }, { name: "tournaments" },
    { name: "tournament", id: "t-1" }, { name: "records" }, { name: "teams" },
    { name: "team", key: "name:team liquid" }, { name: "agents" }, { name: "agent", agent: "KAY/O" },
    { name: "maps" }, { name: "map", map: "Haven" }, { name: "match", id: "m-42" }, { name: "quality" }, { name: "quality", id: "t-1" },
    { name: "compare", a: "p1" }, { name: "compare", a: "p1", b: "p 2" },
  ];
  it("aller-retour page → adresse → page", () => {
    views.forEach((v) => expect(hashToView(viewToHash(v))).toEqual(v));
  });
  it("adresses lisibles", () => {
    expect(viewToHash({ name: "team", key: "org_drx" })).toBe("#/equipe/org_drx");
    expect(viewToHash({ name: "agent", agent: "KAY/O" })).toBe("#/agent/KAY%2FO");
    expect(viewToHash({ name: "quality", id: "t-1" })).toBe("#/donnees/t-1");
    expect(viewToHash({ name: "compare", a: "p1", b: "p2", period: "year:2026" })).toBe("#/comparer/p1/p2?periode=year:2026");
    // depuis le menu : sans joueur
    expect(viewToHash({ name: "compare" })).toBe("#/comparer");
    expect(hashToView("#/comparer")).toEqual({ name: "compare" });
    // page IGL et fiche d'un IGL
    expect(hashToView("#/igl")).toEqual({ name: "igl" });
    expect(hashToView("#/igl/p1?periode=year:2026")).toEqual({ name: "iglPlayer", id: "p1", period: "year:2026" });
    expect(viewToHash({ name: "iglPlayer", id: "p1" })).toBe("#/igl/p1");
  });
  it("adresse vide ou inconnue → rien (page par défaut)", () => {
    expect(hashToView("")).toBe(null);
    expect(hashToView("#/nimporte")).toBe(null);
    expect(hashToView("#/joueur")).toBe(null);
  });
});

describe("onglets et période dans l'adresse", () => {
  it("onglet en 3e segment, absent pour l'onglet par défaut", () => {
    expect(viewToHash({ name: "player", id: "nova0", tab: "matches" })).toBe("#/joueur/nova0/matchs");
    expect(viewToHash({ name: "player", id: "nova0", tab: "profile" })).toBe("#/joueur/nova0");
    expect(viewToHash({ name: "team", key: "name:nova esports", tab: "best" })).toBe("#/equipe/name%3Anova%20esports/meilleurs-5");
    expect(viewToHash({ name: "tournament", id: "t3", tab: "agents" })).toBe("#/tournoi/t3/agents");
  });
  it("période en paramètre, lisible", () => {
    expect(viewToHash({ name: "agents", period: "type:Split T2" })).toBe("#/agents?periode=type:Split%20T2");
    expect(viewToHash({ name: "team", key: "org_drx", tab: "players", period: "roster" })).toBe("#/equipe/org_drx/joueurs?periode=roster");
    expect(viewToHash({ name: "maps", period: "all" })).toBe("#/maps");
    // pas de période sur les autres pages
    expect(viewToHash({ name: "tournament", id: "t1", period: "year:2025" })).toBe("#/tournoi/t1");
  });
  it("aller-retour avec onglet et période", () => {
    [
      { name: "player", id: "nova0", tab: "performance", period: "last:10" },
      { name: "team", key: "name:team liquid", tab: "matches", period: "tournament:t-1" },
      { name: "tournament", id: "t-1", tab: "records" },
      { name: "agents", period: "year:2026" },
      { name: "maps", period: "type:Split T2" },
    ].forEach((v) => expect(hashToView(viewToHash(v))).toEqual(v));
  });
  it("anciennes adresses et onglet inconnu", () => {
    expect(hashToView("#/tournoi/t1/phase-finale")).toEqual({ name: "tournament", id: "t1", tab: "bracket" });
    expect(hashToView("#/joueur/nova0")).toEqual({ name: "player", id: "nova0" });
    expect(hashToView("#/joueur/nova0/nimporte")).toEqual({ name: "player", id: "nova0" });
    expect(hashToView("#/equipe/org_drx/apercu")).toEqual({ name: "team", key: "org_drx" });
    expect(hashToView("#/agents?periode=year%3A2026")).toEqual({ name: "agents", period: "year:2026" });
  });
  it("clé de page sans onglet ni période", () => {
    expect(pageKey({ name: "team", key: "org_drx", tab: "matches", period: "roster" })).toBe("#/equipe/org_drx");
  });
});

describe("phase choisie dans l'onglet Phases", () => {
  it("aller-retour dans l'adresse, seulement sur l'onglet Phases d'un tournoi", () => {
    const view = { name: "tournament", id: "t1", tab: "bracket", phase: "ph_abc" };
    expect(viewToHash(view)).toBe("#/tournoi/t1/phases?phase=ph_abc");
    expect(hashToView("#/tournoi/t1/phases?phase=ph_abc")).toEqual(view);
    expect(viewToHash({ name: "tournament", id: "t1", phase: "ph_abc" })).toBe("#/tournoi/t1");
    expect(hashToView("#/tournoi/t1/agents?phase=x")).toEqual({ name: "tournament", id: "t1", tab: "agents" });
    expect(pageKey(view)).toBe("#/tournoi/t1");
  });
});

describe("état de page retrouvé au retour", () => {
  it("même page : filtres et tris gardés, onglet / période / phase pris de l'adresse", () => {
    const stored = { name: "player", id: "p1", tab: "matches", "ui:history-player": { result: "L" }, "ui:sort:historique-player": { key: "rating", dir: "desc" } };
    const fromHash = hashToView("#/joueur/p1/matchs");
    expect(restoredView(stored, fromHash)).toEqual(stored);
    // l'état de page n'apparaît pas dans l'adresse
    expect(viewToHash(stored)).toBe("#/joueur/p1/matchs");
    expect(pageKey(stored)).toBe("#/joueur/p1");
  });
  it("autre page, ou rien en mémoire : page par défaut", () => {
    const stored = { name: "player", id: "p1", "ui:history-player": { result: "L" } };
    expect(restoredView(stored, { name: "player", id: "p2" })).toEqual({ name: "player", id: "p2" });
    expect(restoredView(undefined, { name: "home" })).toEqual({ name: "home" });
  });
  it("onglet changé dans l'adresse (navigateur) : l'adresse l'emporte, l'état de page reste", () => {
    const stored = { name: "team", key: "k", tab: "matches", "ui:x": 1 };
    expect(restoredView(stored, { name: "team", key: "k" })).toEqual({ name: "team", key: "k", "ui:x": 1 });
  });
});
