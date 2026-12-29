import { describe, it, expect } from "vitest";
import { rosterEras, allRosterEras } from "./rosterEras.js";

// une équipe "A" (organisation name:alpha) contre une équipe "B", un match par tournoi ou plus
const map = (win, lineupA, igl) => ({ a: win ? 13 : 7, b: win ? 7 : 13, map: "Bind", lineupA, lineupB: ["b1", "b2", "b3", "b4", "b5"], ...(igl ? { igl: { A: igl } } : {}) });
const match = (id, { win = true, lineup, igl, maps = 1, rating = 1.1 }) => ({
  id, label: "Match", teamAId: "a", teamBId: "b", winnerTeamId: win ? "a" : "b",
  mapScores: Array.from({ length: maps }, (_, i) => map(win, lineup, i === 0 ? igl : null)),
  stats: lineup ? Object.fromEntries(lineup.map((p) => [p, { rating }])) : {},
});
let n = 0;
const tour = (date, roster, matches, extra = {}) => ({
  id: `t${++n}`, name: `Tournoi ${n}`, type: "Autre", date, finished: true, winnerTeamId: null, format: {},
  teams: [{ id: "a", name: "Alpha", playerIds: roster }, { id: "b", name: "Beta", playerIds: ["b1", "b2", "b3", "b4", "b5"] }],
  matches, ...extra,
});
const R1 = ["p1", "p2", "p3", "p4", "p5"];
const R2 = ["p1", "p2", "p3", "p4", "p6"];
const KEY = "name:alpha";

describe("rosters et IGL : époques", () => {
  it("même roster et même IGL : une seule époque ; bilans cumulés", () => {
    n = 0;
    const ts = [
      tour("2025-01-01", R1, [match("m1", { lineup: R1, igl: "p1" }), match("m2", { lineup: R1, igl: "p1", win: false })]),
      tour("2025-02-01", R1, [match("m3", { lineup: R1, igl: "p1" })], { winnerTeamId: "a" }),
    ];
    const eras = rosterEras(KEY, ts);
    expect(eras).toHaveLength(1);
    expect(eras[0]).toMatchObject({ from: "2025-01-01", to: "2025-02-01", igl: "p1", change: null });
    expect(eras[0].record).toMatchObject({ matches: 3, wins: 2, losses: 1, mapsWon: 2, mapsLost: 1 });
    expect(eras[0].winRate).toBeCloseTo(2 / 3);
    expect(eras[0].rating).toBeCloseTo(1.1);
    expect(eras[0].titles.map((t) => t.tournamentId)).toEqual(["t2"]);
  });

  it("changement de roster : nouvelle époque avec arrivées, départs et avant / après", () => {
    n = 0;
    const ts = [
      tour("2025-01-01", R1, [match("m1", { lineup: R1, igl: "p1", win: false }), match("m2", { lineup: R1, igl: "p1" })]),
      tour("2025-03-01", R2, [match("m3", { lineup: R2, igl: "p1" })]),
    ];
    const [first, second] = rosterEras(KEY, ts);
    expect(first.change).toBe(null);
    expect(second.change).toMatchObject({ added: ["p6"], removed: ["p5"], iglFrom: null, iglTo: null, few: true });
    expect(second.change.before.winRate).toBeCloseTo(0.5);
    expect(second.change.after.winRate).toBe(1);
  });

  it("changement d'IGL seul : nouvelle époque ; IGL inconnu : pas un changement", () => {
    n = 0;
    const ts = [
      tour("2025-01-01", R1, [match("m1", { lineup: R1, igl: "p1" })]),
      tour("2025-02-01", R1, [match("m2", { lineup: R1 })]),
      tour("2025-03-01", R1, [match("m3", { lineup: R1, igl: "p3" })]),
    ];
    const eras = rosterEras(KEY, ts);
    expect(eras).toHaveLength(2);
    expect(eras[0].tournaments.map((t) => t.tournamentId)).toEqual(["t1", "t2"]);
    expect(eras[1].change).toMatchObject({ added: [], removed: [], iglFrom: "p1", iglTo: "p3" });
  });

  it("remplaçant ponctuel (une map sur quatre) : pas dans le roster, pas de changement", () => {
    n = 0;
    const sub = ["p1", "p2", "p3", "p4", "p7"];
    const ts = [
      tour("2025-01-01", R1, [match("m1", { lineup: R1, igl: "p1" })]),
      tour("2025-02-01", [...R1, "p7"], [match("m2", { lineup: R1, igl: "p1", maps: 3 }), match("m3", { lineup: sub, igl: "p1" })]),
    ];
    const eras = rosterEras(KEY, ts);
    expect(eras).toHaveLength(1);
    expect(eras[0].core.sort()).toEqual(R1);
  });

  it("compos non saisies : effectif inscrit, comparé sans créer de faux changement", () => {
    n = 0;
    const ts = [
      tour("2025-01-01", [...R1, "p7"], [match("m1", { lineup: null })]),
      tour("2025-02-01", R1, [match("m2", { lineup: R1, igl: "p1" })]),
      tour("2025-03-01", R2, [match("m3", { lineup: null })]),
    ];
    const eras = rosterEras(KEY, ts);
    expect(eras).toHaveLength(2);
    expect(eras[0]).toMatchObject({ lineupsKnown: true, igl: "p1" });
    expect(eras[0].core.sort()).toEqual(R1);
    expect(eras[1]).toMatchObject({ lineupsKnown: false });
    expect(eras[1].change).toMatchObject({ added: ["p6"], removed: ["p5"] });
  });

  it("roster inconnu (ni compos ni effectif inscrit) : rattaché à l'époque suivante, pas de fausse arrivée", () => {
    n = 0;
    const ts = [
      tour("2025-01-01", [], [match("m1", { lineup: null })]),
      tour("2025-02-01", R1, [match("m2", { lineup: R1, igl: "p1" })]),
    ];
    const eras = rosterEras(KEY, ts);
    expect(eras).toHaveLength(1);
    expect(eras[0].core.sort()).toEqual(R1);
    expect(eras[0].record.matches).toBe(2);
  });

  it("équipe inconnue ou sans match : aucune époque", () => {
    n = 0;
    expect(rosterEras("name:zzz", [tour("2025-01-01", R1, [])])).toEqual([]);
    expect(rosterEras(KEY, [tour("2025-01-01", R1, [])])).toEqual([]);
  });
});

describe("rosters : détails d'une époque et classement", () => {
  it("Rating des joueurs, map pool, Elo max ; toutes les organisations", () => {
    n = 0;
    const ts = [
      tour("2025-01-01", R1, [match("m1", { lineup: R1, igl: "p1", rating: 1.2 }), match("m2", { lineup: R1, igl: "p1", win: false, rating: 0.8 })]),
      tour("2025-03-01", R2, [match("m3", { lineup: R2, igl: "p1", maps: 2 })]),
    ];
    const [first, second] = rosterEras(KEY, ts);
    expect(first.players.find((p) => p.id === "p1")).toEqual({ id: "p1", matches: 2, rating: 1.0 });
    expect(first.maps).toEqual([{ map: "Bind", played: 2, won: 1, winRate: 0.5 }]);
    expect(second.maps[0]).toMatchObject({ map: "Bind", played: 2, won: 2 });
    expect(Number.isFinite(first.eloPeak)).toBe(true);
    const all = allRosterEras(ts);
    expect(all.filter((e) => e.org === KEY).map((e) => e.index)).toEqual([0, 1]);
    expect(all.find((e) => e.org === KEY).teamName).toBe("Alpha");
    expect(all.some((e) => e.teamName === "Beta")).toBe(true);
    expect(allRosterEras(ts)).toBe(all); // mis en cache
  });
});
