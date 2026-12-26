import { describe, it, expect } from "vitest";
import { buildHeadToHead, opponentsOf, winChance } from "./headToHead.js";

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const drx = { id: "a", name: "DRX", playerIds: five("d") };
const t1 = { id: "b", name: "T1", playerIds: five("t") };
const geng = { id: "c", name: "GenG", playerIds: five("g") };
const map = (name, a, b) => ({ map: name, a, b });
const stats = (rd, rt) => Object.fromEntries([...five("d").map((id) => [id, { rating: rd }]), ...five("t").map((id) => [id, { rating: rt }])]);
const tour = (id, date, matches) => ({ id, name: "Split " + id, type: "Split", date, teams: [drx, t1, geng], matches });

const tournaments = [
  tour("t1", "2026-01-01", [
    { id: "m1", teamAId: "a", teamBId: "b", mapScores: [map("Ascent", 13, 5), map("Bind", 13, 9)], stats: stats(1.3, 0.8) },
    { id: "m2", teamAId: "a", teamBId: "c", mapScores: [map("Ascent", 13, 5), map("Bind", 13, 9)], stats: {} },
  ]),
  tour("t2", "2026-02-01", [
    // T1 en équipe A du match : le face-à-face doit rester vu du côté de DRX
    { id: "m3", teamAId: "b", teamBId: "a", mapScores: [map("Ascent", 13, 11), map("Haven", 9, 13), map("Bind", 13, 7)], stats: stats(0.9, 1.1) },
    { id: "m4", teamAId: "a", teamBId: "b", outcome: "draw", mapScores: [map("Haven", 13, 3), map("Ascent", 4, 13)], stats: {} },
    { id: "m5", teamAId: "a", teamBId: "b", outcome: "forfeit", winnerTeamId: "b", mapScores: [], stats: {} },
  ]),
];

describe("face-à-face", () => {
  const h = buildHeadToHead("name:drx", "name:t1", tournaments);

  it("bilan vu du côté de A : victoires, nuls, défaites, forfaits, maps et rounds", () => {
    expect(h.record).toMatchObject({ wins: 1, draws: 1, losses: 2, walkovers: 1, mapsWon: 4, mapsLost: 3 });
    expect(h.record.roundsFor).toBe(13 + 13 + 11 + 13 + 7 + 13 + 4);
  });

  it("matchs entre les deux équipes seulement, du plus récent au plus ancien", () => {
    expect(h.matches.map((m) => m.matchId)).toEqual(["m5", "m4", "m3", "m1"]);
    expect(h.matches[0]).toMatchObject({ result: "L", forfeit: "walkover", mapsWon: 0, mapsLost: 0 });
    expect(h.matches[2]).toMatchObject({ result: "L", mapsWon: 1, mapsLost: 2, teamName: "DRX", opponentName: "T1" });
    expect(h.matches[2].maps[0]).toEqual({ map: "Ascent", for: 11, against: 13 });
  });

  it("bilan par map, les plus jouées d'abord", () => {
    expect(h.maps).toEqual([
      { map: "Ascent", played: 3, wins: 1, losses: 2 },
      { map: "Bind", played: 2, wins: 1, losses: 1 },
      { map: "Haven", played: 2, wins: 2, losses: 0 },
    ]);
  });

  it("meilleurs joueurs : rating moyen par côté, même quand l'équipe change de côté", () => {
    expect(h.players.A[0]).toMatchObject({ id: "d1", matches: 2 });
    expect(h.players.A[0].rating).toBeCloseTo(1.1);
    expect(h.players.B[0].rating).toBeCloseTo(0.95);
    expect(h.players.A).toHaveLength(3);
  });

  it("vu de l'autre côté : bilan inversé", () => {
    const r = buildHeadToHead("name:t1", "name:drx", tournaments).record;
    expect(r).toMatchObject({ wins: 2, draws: 1, losses: 1, mapsWon: 3, mapsLost: 4 });
  });

  it("jamais affrontées ou même équipe : bilan vide", () => {
    const none = buildHeadToHead("name:t1", "name:geng", tournaments);
    expect(none.matches).toEqual([]);
    expect(none.record.wins + none.record.losses).toBe(0);
    expect(buildHeadToHead("name:drx", "name:drx", tournaments).matches).toEqual([]);
  });

  it("adversaires déjà affrontés, avec le nombre de matchs", () => {
    expect([...opponentsOf("name:drx", tournaments)]).toEqual([["name:t1", 4], ["name:geng", 1]]);
  });

  it("chance de victoire selon l'Elo", () => {
    expect(winChance(1500, 1500)).toBeCloseTo(0.5);
    expect(winChance(1700, 1500)).toBeGreaterThan(0.5);
    expect(winChance(1700, 1500) + winChance(1500, 1700)).toBeCloseTo(1);
    expect(winChance(NaN, 1500)).toBe(null);
  });
});

describe("face-à-face : cartes de match communes", () => {
  it("l'équipe A du face-à-face toujours à gauche, état du match (forfait) repris", () => {
    const cards = buildHeadToHead("name:drx", "name:t1", tournaments).matches.map((m) => m.card);
    const m3 = cards.find((c) => c.matchId === "m3");
    expect([m3.teamA.name, m3.teamA.score, m3.teamB.name, m3.teamB.score]).toEqual(["DRX", 1, "T1", 2]);
    expect(m3.teamB.winner).toBe(true);
    const m5 = cards.find((c) => c.matchId === "m5");
    expect([m5.outcome, m5.teamA.score, m5.teamB.score]).toEqual(["walkover", "FF", "V"]);
    expect(m5.label).toBe("Split t2 · Match");
  });
});
