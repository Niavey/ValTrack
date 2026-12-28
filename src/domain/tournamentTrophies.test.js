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
    expect(changed(players, next)).toEqual(["a1", "a2", "b1"]);
    expect(next[0].trophies).toEqual([]);
    // dans les deux équipes : trophée retiré puis rendu (un seul)
    expect(next[1].trophies.map((tr) => tr.tournamentId)).toEqual(["t1"]);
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
    expect(changed(players, next)).toEqual(["a2", "b1"]);
    expect(next[2].trophies).toMatchObject([{ tournamentId: "t1", type: "Split", detail: "Open" }]);
    // a2 avait déjà un trophée du tournoi : toujours un seul
    expect(next[1].trophies.filter((tr) => tr.tournamentId === "t1")).toHaveLength(1);
  });
});
