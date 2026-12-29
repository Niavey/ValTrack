import { describe, it, expect } from "vitest";
import { computeMvpMjCounts, collectMatchRecords, collectMatchDurationRecords, computeMvpMj } from "./records.js";
import { buildFilteredLeaderboardPlayers, filterMinRounds, filterTournamentScope, trimTournamentStatsForFilters, DEFAULT_DATA_FILTERS } from "./filters.js";

// 2 tournois, 2 équipes de 5, Ratings complets
const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const line = (r) => ({ rating: r, kill: 20, death: 15, assist: 5, acs: 220, round: 40, kast: 70 });
const match = (id, ra, rb) => ({ id, label: id, teamAId: "a", teamBId: "b", winnerTeamId: "a", appliedToStats: true,
  mapScores: [{ a: 13, b: 7, lineupA: five("a"), lineupB: five("b") }, { a: 13, b: 9, lineupA: five("a"), lineupB: five("b") }],
  stats: Object.fromEntries([...five("a").map((x, i) => [x, line(ra + i / 100)]), ...five("b").map((x, i) => [x, line(rb + i / 100)])]) });
const tour = (id, year, matches) => ({ id, name: id, type: "Split", date: `${year}-01-01`, teams: [{ id: "a", name: "A", playerIds: five("a") }, { id: "b", name: "B", playerIds: five("b") }], matches });
const players = [...five("a"), ...five("b")].map((id) => ({ id, name: id.toUpperCase(), stats: { round: 80 } }));

// calcul de référence, sans aucune mémoire
const naiveMvp = (ts) => {
  const c = {};
  ts.forEach((t) => t.matches.forEach((m) => {
    const { mvpId, mjId } = computeMvpMj(m.stats, t.teams[0], t.teams[1]);
    if (mvpId) { c[mvpId] = c[mvpId] || { mvp: 0, mj: 0 }; c[mvpId].mvp += 1; }
    if (mjId) { c[mjId] = c[mjId] || { mvp: 0, mj: 0 }; c[mjId].mj += 1; }
  }));
  return c;
};

describe("calculs gardés en mémoire par tournoi : résultats identiques", () => {
  it("MVP / MJ : identiques avant et après la modification d'un tournoi", () => {
    const t1 = tour("t1", 2025, [match("m1", 1.4, 1.0)]), t2 = tour("t2", 2026, [match("m2", 1.0, 1.5)]);
    expect(computeMvpMjCounts([t1, t2])).toEqual(naiveMvp([t1, t2]));
    // le tournoi 2 est remplacé (match modifié) : seul lui change, le résultat reste exact
    const t2b = { ...t2, matches: [match("m2", 1.6, 1.0)] };
    expect(computeMvpMjCounts([t1, t2b])).toEqual(naiveMvp([t1, t2b]));
    expect(computeMvpMjCounts([t1, t2])).toEqual(naiveMvp([t1, t2]));
  });
  it("records : un joueur renommé est pris en compte sans recalcul du tournoi", () => {
    const t1 = tour("t1", 2025, [match("m1", 1.4, 1.0)]);
    expect(collectMatchRecords([t1], players).BO3[0].playerName).toBe("A1");
    const renamed = players.map((p) => (p.id === "a1" ? { ...p, name: "Nouveau" } : p));
    expect(collectMatchRecords([t1], renamed).BO3.find((e) => e.playerId === "a1").playerName).toBe("Nouveau");
    expect(collectMatchDurationRecords([t1]).BO3[0].totalRounds).toBe(42);
  });
  it("filtres sans effet : mêmes objets de tournoi", () => {
    const ts = [tour("t1", 2025, [match("m1", 1.4, 1.0)])];
    const scoped = filterTournamentScope(ts, DEFAULT_DATA_FILTERS, false);
    expect(scoped[0]).toBe(ts[0]);
    expect(trimTournamentStatsForFilters(scoped, DEFAULT_DATA_FILTERS, new Set(players.map((p) => p.id)))[0]).toBe(ts[0]);
    // un joueur exclu : nouvel objet, sans sa ligne
    const trimmed = trimTournamentStatsForFilters(scoped, DEFAULT_DATA_FILTERS, new Set(["a1"]));
    expect(Object.keys(trimmed[0].matches[0].stats)).toEqual(["a1"]);
  });
  it("minimum de rounds appliqué après coup = même résultat qu'avant", () => {
    const ts = [tour("t1", 2025, [match("m1", 1.4, 1.0), match("m2", 1.2, 1.1)]), tour("t2", 2026, [match("m3", 1.0, 1.3)])];
    const ps = players.map((p, i) => ({ ...p, stats: { round: 30 + i * 10 } }));
    [{}, { year: "2025" }].forEach((extra) => {
      ["", "60", "100"].forEach((minRounds) => {
        const filters = { ...DEFAULT_DATA_FILTERS, ...extra, minRounds };
        const direct = buildFilteredLeaderboardPlayers(ps, ts, filters);
        const split = filterMinRounds(buildFilteredLeaderboardPlayers(ps, ts, { ...filters, minRounds: "" }), minRounds);
        expect(split).toEqual(direct);
      });
    });
  });
});
