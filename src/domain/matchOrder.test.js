import { describe, it, expect } from "vitest";
import { sortTournamentMatches, moveMatch, nextMatchOrder, canMoveMatch, moveAbility } from "./matchOrder.js";

const t = (matches) => ({ id: "t", date: "2025-02-01", matches });

describe("ordre des matchs", () => {
  it("trie par date, puis position, puis ordre de création", () => {
    const list = [
      { id: "a", date: "2025-02-03" },
      { id: "b" },
      { id: "c", order: 1 },
      { id: "d", order: 0 },
    ];
    expect(sortTournamentMatches(list, "2025-02-01").map((m) => m.id)).toEqual(["d", "c", "b", "a"]);
  });
  it("sans date ni position, garde l'ordre de création", () => {
    expect(sortTournamentMatches([{ id: "x" }, { id: "y" }]).map((m) => m.id)).toEqual(["x", "y"]);
  });
  it("déplace un match et renumérote les positions", () => {
    const moved = moveMatch(t([{ id: "a" }, { id: "b" }, { id: "c" }]), "c", -1);
    expect(moved.map((m) => m.id)).toEqual(["a", "c", "b"]);
    expect(moved.map((m) => m.order)).toEqual([0, 1, 2]);
  });
  it("ne déplace pas au-delà d'un autre jour ni hors de la liste", () => {
    const tour = t([{ id: "a" }, { id: "b", date: "2025-02-05" }]);
    expect(canMoveMatch(tour, "a", 1)).toBe(false);
    expect(canMoveMatch(tour, "a", -1)).toBe(false);
  });
  it("un nouveau match passe après les autres", () => {
    expect(nextMatchOrder([{ order: 0 }, { order: 4 }])).toBe(5);
    expect(nextMatchOrder([{}, {}])).toBe(2);
  });
});

describe("déplacements possibles calculés en un seul tri", () => {
  it("mêmes réponses que canMoveMatch pour chaque match et chaque sens", () => {
    const dates = ["2025-01-01", "2025-01-02", ""];
    const matches = Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, date: dates[(i * 7) % 3], order: i % 5 === 0 ? undefined : (i * 13) % 17 }));
    const tour = { date: "2025-01-02", matches };
    const moves = moveAbility(tour);
    matches.forEach((m) => {
      expect(moves.get(m.id).later).toBe(canMoveMatch(tour, m.id, 1));
      expect(moves.get(m.id).earlier).toBe(canMoveMatch(tour, m.id, -1));
    });
  });
});
