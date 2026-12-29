import { describe, it, expect } from "vitest";
import { winnersOf, withWinners, isTournamentWinner, winnerTeams } from "./winners.js";
import { computeEloState, ELO_CONFIG } from "./elo.js";
import { tournamentMvp, computeTournamentTeams } from "./tournamentSummary.js";
import { buildTeamPage } from "./teamPage.js";
import { buildSavePayload } from "../valtrackDb.js";
import { makeBatch } from "./saveBatch.js";

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const teams = [
  { id: "a", name: "Alpha", playerIds: five("a") }, { id: "b", name: "Beta", playerIds: five("b") },
  { id: "c", name: "Gamma", playerIds: five("c") }, { id: "d", name: "Delta", playerIds: five("d") },
];
const stats = (ids, rating) => Object.fromEntries(ids.map((id, i) => [id, { rating: rating + i / 100, acs: 200 }]));
const match = (id, A, B, ratingA) => ({ id, label: id, teamAId: A, teamBId: B, winnerTeamId: A, date: "2027-01-0" + id.slice(1),
  mapScores: [{ a: 13, b: 5, lineupA: five(A), lineupB: five(B) }], stats: { ...stats(five(A), ratingA), ...stats(five(B), 0.9) } });
// qualifier en deux groupes : Alpha gagne le groupe A, Gamma le groupe B
const qualifier = {
  id: "q", name: "Qualifier", type: "Split T2", date: "2027-01-01", finished: true, teams,
  matches: [match("m1", "a", "b", 1.2), match("m2", "c", "d", 1.5), match("m3", "a", "b", 1.2), match("m4", "c", "d", 1.5)],
  winnerTeamId: "a", winnerTeamIds: ["a", "c"],
};

describe("plusieurs vainqueurs", () => {
  it("helpers : liste, ancien tournoi à vainqueur unique, doublons retirés", () => {
    expect(winnersOf(qualifier)).toEqual(["a", "c"]);
    expect(winnersOf({ winnerTeamId: "a" })).toEqual(["a"]);
    expect(winnersOf({})).toEqual([]);
    expect(withWinners({}, ["c", "c", "", "a"])).toEqual({ winnerTeamIds: ["c", "a"], winnerTeamId: "c" });
    expect(isTournamentWinner(qualifier, "c")).toBe(true);
    expect(winnerTeams(qualifier).map((t) => t.name)).toEqual(["Alpha", "Gamma"]);
  });
  it("Elo : bonus de victoire en entier pour chaque équipe gagnante", () => {
    const elo = computeEloState([qualifier]);
    const trophies = (id) => elo.players.get(id).history.filter((h) => h.type === "trophy");
    const bonus = ELO_CONFIG.tournamentBonus["Split T2"] ?? 0;
    expect(trophies("a1")).toHaveLength(1);
    expect(trophies("c1")).toHaveLength(1);
    expect(trophies("b1")).toHaveLength(0);
    expect(trophies("a1")[0].delta).toBeCloseTo(trophies("c1")[0].delta);
    if (bonus) expect(trophies("c1")[0].delta).toBeGreaterThan(0);
  });
  it("palmarès, couronne et MVP parmi tous les vainqueurs", () => {
    expect(buildTeamPage("name:gamma", [qualifier], []).palmares.map((p) => p.tournamentId)).toEqual(["q"]);
    expect(buildTeamPage("name:alpha", [qualifier], []).palmares).toHaveLength(1);
    expect(buildTeamPage("name:beta", [qualifier], []).palmares).toHaveLength(0);
    expect(computeTournamentTeams(qualifier, [qualifier]).filter((r) => r.winner).map((r) => r.id).sort()).toEqual(["a", "c"]);
    // meilleur Rating : un joueur de Gamma (1.5) plutôt que d'Alpha (1.2)
    expect(tournamentMvp(qualifier).teamId).toBe("c");
  });
  it("tournoi à un seul vainqueur : inchangé", () => {
    const single = { ...qualifier, winnerTeamIds: undefined };
    expect(tournamentMvp(single).teamId).toBe("a");
    expect(computeTournamentTeams(single, [single]).filter((r) => r.winner).map((r) => r.id)).toEqual(["a"]);
  });
  it("sauvegarde sans le script : premier vainqueur dans winner_team_id, pas de winner_team_ids", () => {
    const row = buildSavePayload(makeBatch({ tournaments: [qualifier] })).tournaments[0];
    expect(row.winner_team_id).toBe("a");
    expect(row).not.toHaveProperty("winner_team_ids");
  });
});
