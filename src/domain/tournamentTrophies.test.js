import { describe, it, expect } from "vitest";
import { updateTournamentTrophies, winnerChoices } from "./tournamentTrophies.js";

const t = { id: "t1", name: "Open", type: "Split", teams: [{ id: "a", playerIds: ["a1", "a2"] }, { id: "b", playerIds: ["b1", "a2"] }] };
const trophy = { id: "x", type: "Split", detail: "Open", tournamentId: "t1" };
const players = [
  { id: "a1", trophies: [trophy] }, { id: "a2", trophies: [trophy] }, { id: "b1", trophies: [] },
  ...Array.from({ length: 50 }, (_, i) => ({ id: `z${i}`, trophies: [] })),
];
const changed = (before, after) => after.filter((p, i) => p !== before[i]).map((p) => p.id);
let n = 0;
const newId = () => `n${++n}`;

describe("trophées après modification d'un tournoi terminé", () => {
  it("changement de vainqueur : seuls les joueurs des deux équipes sont modifiés", () => {
    const next = updateTournamentTrophies(players, t, { oldWinnerId: "a", newWinnerId: "b", type: "Split", name: "Open", newId });
    // a2 est dans les deux équipes : il garde son trophée, sans être modifié
    expect(changed(players, next)).toEqual(["a1", "b1"]);
    expect(next[0].trophies).toEqual([]);
    expect(next[1]).toBe(players[1]);
    expect(next[2].trophies).toMatchObject([{ type: "Split", detail: "Open", tournamentId: "t1" }]);
  });
  it("nom ou type changé : seuls les joueurs ayant un trophée du tournoi", () => {
    const next = updateTournamentTrophies(players, t, { oldWinnerId: "a", newWinnerId: "a", type: "Masters", name: "Open 2", newId });
    expect(changed(players, next)).toEqual(["a1", "a2"]);
    expect(next[0].trophies[0]).toMatchObject({ id: "x", type: "Masters", detail: "Open 2" });
  });
  it("rien de changé : même liste", () => {
    expect(updateTournamentTrophies(players, t, { oldWinnerId: "a", newWinnerId: "a", type: "Split", name: "Open", newId })).toBe(players);
  });
});

describe("choisir un vainqueur pour un tournoi terminé sans vainqueur", () => {
  it("toutes les équipes sont proposées, éliminées en dernier", () => {
    const teams = [{ id: "a", eliminated: true }, { id: "b" }, { id: "c", eliminated: true }];
    expect(winnerChoices(teams).map((x) => x.id)).toEqual(["b", "a", "c"]);
  });
  it("aucun vainqueur → équipe choisie : trophées pour ses joueurs seulement", () => {
    const next = updateTournamentTrophies(players, t, { oldWinnerId: null, newWinnerId: "b", type: "Split", name: "Open", newId });
    // a2 avait déjà le trophée (fixture) : inchangé
    expect(changed(players, next)).toEqual(["b1"]);
    expect(next[2].trophies).toMatchObject([{ tournamentId: "t1", type: "Split", detail: "Open" }]);
    // a2 avait déjà un trophée du tournoi : toujours un seul
    expect(next[1].trophies.filter((tr) => tr.tournamentId === "t1")).toHaveLength(1);
  });
});

describe("plusieurs vainqueurs", () => {
  const t3 = { id: "t1", name: "Open", type: "Split", teams: [{ id: "a", playerIds: ["a1"] }, { id: "b", playerIds: ["b1"] }, { id: "c", playerIds: ["c1"] }] };
  const ps = [{ id: "a1", trophies: [] }, { id: "b1", trophies: [] }, { id: "c1", trophies: [] }];
  it("deux vainqueurs d'un coup, puis un retiré, puis un remplacé", () => {
    const two = updateTournamentTrophies(ps, t3, { oldWinnerIds: [], newWinnerIds: ["a", "b"], type: "Split", name: "Open", newId });
    expect(two.map((p) => p.trophies.length)).toEqual([1, 1, 0]);
    const one = updateTournamentTrophies(two, t3, { oldWinnerIds: ["a", "b"], newWinnerIds: ["a"], type: "Split", name: "Open", newId });
    expect(one.map((p) => p.trophies.length)).toEqual([1, 0, 0]);
    expect(one[0]).toBe(two[0]);
    const swap = updateTournamentTrophies(one, t3, { oldWinnerIds: ["a"], newWinnerIds: ["a", "c"], type: "Split", name: "Open", newId });
    expect(changed(one, swap)).toEqual(["c1"]);
  });
  it("même liste dans un autre ordre : rien ne change", () => {
    expect(updateTournamentTrophies(ps, t3, { oldWinnerIds: ["a", "b"], newWinnerIds: ["b", "a"], type: "Split", name: "Open", newId })).toBe(ps);
  });
});
