import { describe, it, expect } from "vitest";
import { buildHome, featuredTournament, HOME_CONFIG } from "./home.js";

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const drx = { id: "a", name: "DRX", playerIds: five("d") };
const t1 = { id: "b", name: "T1", playerIds: five("t") };
const players = [...five("d"), ...five("t")].map((id) => ({ id, name: id.toUpperCase() }));
const map = (a, b) => ({ map: "Ascent", a, b });
const stats = (rd, rt) => Object.fromEntries([...five("d").map((id) => [id, { rating: rd, kill: 20, acs: 200 }]), ...five("t").map((id) => [id, { rating: rt, kill: 10, acs: 150 }])]);
const match = (id, date, scores, s, extra = {}) => ({ id, label: id, date, teamAId: "a", teamBId: "b", mapScores: scores, stats: s, ...extra });

const old = { id: "old", name: "Split 2025", type: "Split", date: "2025-01-01", finished: true, winnerTeamId: "a", teams: [drx, t1], matches: [
  match("o1", "2025-01-02", [map(13, 5), map(13, 7)], stats(1.4, 0.8)),
  match("o2", "2025-01-03", [map(13, 5), map(13, 7)], stats(1.3, 0.8)),
] };
const cur = { id: "cur", name: "Split 2026", type: "Split", date: "2026-03-01", finished: false, teams: [drx, t1], matches: [
  match("c1", "2026-03-01", [map(5, 13), map(7, 13)], stats(0.9, 1.2)),
  match("c2", "2026-03-02", [map(13, 5), map(5, 13)], stats(1.0, 1.1), { outcome: "draw" }),
  match("c3", "2026-03-03", [map(9, 13), map(11, 13)], stats(0.8, 1.5)),
  match("c4", "2026-03-04", [], {}, { outcome: "forfeit", winnerTeamId: "b" }),
] };

describe("page d'accueil", () => {
  const home = buildHome([old, cur], players);

  it("chiffres globaux et date du dernier match", () => {
    expect(home.totals).toEqual({ players: 10, teams: 2, tournaments: 2, matches: 6 });
    expect(home.lastDate).toBe("2026-03-04");
  });

  it("tournoi en cours mis en avant, avec MVP provisoire (meilleur rating, toutes équipes)", () => {
    expect(home.featured).toMatchObject({ id: "cur", finished: false, matches: 4, winner: null });
    expect(home.featured.mvp.id.startsWith("t")).toBe(true);
    expect(home.featured.mvp.rating).toBeCloseTo((1.2 + 1.1 + 1.5) / 3);
    expect(home.featured.teams[0].name).toBe("T1");
  });

  it("sans tournoi en cours : le dernier terminé, avec son vainqueur", () => {
    expect(featuredTournament([old])?.id).toBe("old");
    expect(buildHome([old], players).featured).toMatchObject({ finished: true, winner: "DRX" });
  });

  it("derniers matchs, du plus récent au plus ancien, avec nul et forfait", () => {
    expect(home.latest.map((m) => m.matchId)).toEqual(["c4", "c3", "c2", "c1", "o2"]);
    expect(home.latest[0]).toMatchObject({ outcome: "walkover", winner: "B" });
    expect(home.latest[2]).toMatchObject({ outcome: "draw", winner: null, score: { a: 1, b: 1 } });
    // carte de match commune : forfait, nul, libellé avec le tournoi, organisation de chaque équipe
    expect(home.latest[0].card).toMatchObject({ outcome: "walkover", matchId: "c4" });
    expect(home.latest[2].card.outcome).toBe("draw");
    expect(home.latest[0].card.label).toMatch(/ · /);
    expect(Object.values(home.latest[0].teamKeys).every(Boolean)).toBe(true);
    expect(home.latest[1]).toMatchObject({ winner: "B", score: { a: 0, b: 2 }, teamA: "DRX" });
  });

  it("top Elo avec l'évolution sur les derniers matchs (forfait sans effet), équipes retirées exclues", () => {
    expect(home.topTeams.map((t) => t.name)).toEqual(["T1", "DRX"]);
    expect(home.topTeams[0].trend).toBeGreaterThan(0);
    expect(home.topTeams[0].trendMatches).toBe(5);
    expect(buildHome([old, cur], players, { hiddenTeams: ["t1"] }).topTeams.map((t) => t.name)).toEqual(["DRX"]);
  });

  it("joueurs en forme : matchs des 60 derniers jours seulement, au moins 3 matchs notés", () => {
    expect(home.inForm[0]).toMatchObject({ matches: 3 });
    expect(home.inForm[0].id.startsWith("t")).toBe(true);
    expect(home.inForm[0].rating).toBeCloseTo((1.2 + 1.1 + 1.5) / 3);
    // les vieux matchs (2025) ne comptent pas : les DRX n'ont que 3 matchs récents à ~0,9
    const all = buildHome([old, cur], players, { config: { ...HOME_CONFIG, formTop: 10 } }).inForm;
    expect(all.find((p) => p.id === "d1").rating).toBeCloseTo(0.9);
  });

  it("records récents : seulement ceux établis dans les 30 derniers jours", () => {
    const rating = home.records.filter((r) => r.field === "rating");
    expect(rating).toHaveLength(1);
    expect(rating[0]).toMatchObject({ value: 1.5, matchId: "c3", format: "BO3" });
    // le record de kills (20) date de 2025 : pas mis en avant
    expect(home.records.find((r) => r.field === "kill")).toBeUndefined();
  });

  it("base vide : rien ne plante", () => {
    const empty = buildHome([], []);
    expect(empty).toMatchObject({ featured: null, latest: [], topTeams: [], inForm: [], records: [], totals: { matches: 0 } });
  });
});
