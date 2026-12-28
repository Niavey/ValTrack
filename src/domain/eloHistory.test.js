import { describe, it, expect } from "vitest";
import { computeEloState, chronologicalMatches } from "./elo.js";
import { historicalRanking, eloSnapshotOptions } from "./eloHistory.js";
import { hadTeamOn } from "./tenure.js";

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const teamsOf = (s) => [{ id: "a" + s, name: "DRX", playerIds: five("d") }, { id: "b" + s, name: "T1", playerIds: five("t") }];
const win = (id, date, winnerA = true) => ({ id, label: id, teamAId: "a" + id[0], teamBId: "b" + id[0], date, stats: {},
  mapScores: [{ a: winnerA ? 13 : 5, b: winnerA ? 5 : 13, lineupA: five("d"), lineupB: five("t") }] });

// Split de janvier à mars ; Masters en plein milieu (février), terminé et gagné par T1
const split = { id: "s", name: "Split", type: "Split", date: "2025-01-10", teams: teamsOf("s"),
  matches: [win("s1", "2025-01-10"), win("s2", "2025-03-01")] };
const masters = { id: "m", name: "Masters", type: "Masters", date: "2025-02-01", teams: teamsOf("m"), finished: true, winnerTeamId: "bm",
  matches: [win("m1", "2025-02-01", false)] };
const all = [split, masters];

describe("chronologie Elo globale", () => {
  it("rejoue les matchs dans l'ordre des dates, même entre tournois qui se chevauchent", () => {
    expect(chronologicalMatches(all).map(({ m }) => m.id)).toEqual(["s1", "m1", "s2"]);
    const history = computeEloState(all).players.get("d1").history.filter((h) => h.type === "match");
    expect(history.map((h) => h.matchId)).toEqual(["s1", "m1", "s2"]);
  });
  it("une photo du classement à la fin de chaque tournoi, dans l'ordre", () => {
    const snaps = computeEloState(all).snapshots;
    expect(snaps.map((s) => [s.tournamentId, s.date])).toEqual([["m", "2025-02-01"], ["s", "2025-03-01"]]);
  });
  it("chaque photo : meilleur Elo, matchs et dernière équipe à ce moment-là", () => {
    const state = computeEloState(all);
    const [afterMasters, end] = state.snapshots;
    const t1 = state.players.get("t1").history;
    // après le Masters : 2 matchs (s1, m1), titre compris dans le meilleur Elo
    const upTo = t1.slice(0, 3);
    expect(afterMasters.players.get("t1")).toEqual({
      elo: upTo.at(-1).eloAfter, peak: Math.max(...upTo.map((h) => h.eloAfter)), teamName: "T1", orgKey: upTo[1].orgKey, matches: 2,
    });
    expect(end.players.get("t1").matches).toBe(3);
    expect(end.players.get("t1").peak).toBe(Math.max(...t1.map((h) => h.eloAfter)));
  });
});

describe("classement historique", () => {
  it("rang, variation depuis la photo précédente et évolution du rang", () => {
    const afterMasters = historicalRanking(all, "m");
    // T1 a gagné le Masters (match + bonus de titre) : devant DRX
    expect(afterMasters.rows[0].id.startsWith("t")).toBe(true);
    expect(afterMasters.rows.every((r) => r.isNew)).toBe(true);
    const end = historicalRanking(all, "s");
    const d1 = end.rows.find((r) => r.id === "d1");
    expect(d1.isNew).toBe(false);
    expect(d1.delta).toBeGreaterThan(0); // victoire en mars
    expect(d1.rankChange).toBeGreaterThan(0); // remonte
    expect(d1.peak).toBeGreaterThanOrEqual(d1.elo);
    expect(d1.teamName).toBe("DRX");
  });
  it("options : tournois du plus récent au plus ancien et fins de saison", () => {
    const opts = eloSnapshotOptions(all);
    expect(opts.tournaments.map((s) => s.tournamentId)).toEqual(["s", "m"]);
    expect(opts.seasons).toEqual([{ year: "2025", tournamentId: "s", ongoing: true }]);
  });
  it("filtre par nombre de matchs joués à cette date", () => {
    expect(historicalRanking(all, "m", { minMatches: 3 }).rows).toHaveLength(0);
  });
});

describe("saisons terminées aux Champions", () => {
  const tour = (id, type, date, finished = true) => ({ id, name: id, type, date, teams: teamsOf(id[0]), finished, winnerTeamId: finished ? "a" + id[0] : null,
    matches: [win(id[0] + "1", date)] });
  // ids : la 1re lettre sert de préfixe d'équipe, donc une lettre différente par tournoi
  const s25 = tour("a25", "Split", "2025-02-01");
  const c25 = tour("c25", "Champions", "2025-08-20");
  const q25 = tour("q25", "Split T2", "2025-11-10"); // après les Champions 2025 → saison 2026
  const s26 = tour("s26", "Split", "2026-02-01");
  const c26 = tour("x26", "Champions", "2026-08-20");
  const seasonsOf = (ts) => eloSnapshotOptions(ts).seasons;

  it("fin de saison = photo juste après les Champions, à l'année des Champions", () => {
    expect(seasonsOf([s25, c25, q25, s26, c26])).toEqual([
      { year: "2026", tournamentId: "x26", ongoing: false },
      { year: "2025", tournamentId: "c25", ongoing: false },
    ]);
  });
  it("tournois après les derniers Champions : saison suivante, en cours", () => {
    expect(seasonsOf([s25, c25, q25, s26])).toEqual([
      { year: "2026", tournamentId: "s26", ongoing: true },
      { year: "2025", tournamentId: "c25", ongoing: false },
    ]);
  });
  it("Champions pas encore terminés : restent dans la saison en cours", () => {
    expect(seasonsOf([s25, c25, q25, { ...c26, finished: false, winnerTeamId: null }])).toEqual([
      { year: "2026", tournamentId: "x26", ongoing: true },
      { year: "2025", tournamentId: "c25", ongoing: false },
    ]);
  });
  it("deux Champions la même année : « (2) » pour le second", () => {
    const c25b = tour("z25", "Champions", "2025-12-01");
    expect(seasonsOf([s25, c25, c25b]).map((s) => s.year)).toEqual(["2025 (2)", "2025"]);
  });
  it("aucun Champions : saisons par année civile, comme avant", () => {
    expect(seasonsOf([s25, q25, s26])).toEqual([
      { year: "2026", tournamentId: "s26", ongoing: false },
      { year: "2025", tournamentId: "q25", ongoing: false },
    ]);
  });
});

describe("masquer les joueurs sans équipe à la date de la photo", () => {
  const tour = (id, type, date) => ({ id, name: id, type, date, teams: teamsOf(id[0]), finished: true, winnerTeamId: "a" + id[0], matches: [win(id[0] + "1", date)] });
  const ts = [tour("a25", "Split", "2025-02-01"), tour("c25", "Champions", "2025-08-20"), tour("s26", "Split", "2026-02-01")];
  const players = [
    { id: "d1", teamHistory: [{ team: "DRX", since: "2020-01", until: "2025-12" }] }, // retraité fin 2025
    { id: "d2", teamHistory: [{ team: "DRX", since: "2020", until: "2025-03" }, { team: "T1", since: "2025-12", until: "" }] }, // libre de mars à décembre 2025
    { id: "d3", teamHistory: [] }, // aucun historique : on ne sait pas
    { id: "d4", teamHistory: [{ team: "DRX", since: "2020-01", until: "" }] },
  ];
  const ids = (id, hide = true) => historicalRanking(ts, id, { hideTeamless: hide, players }).rows.map((r) => r.id).filter((x) => x.startsWith("d")).sort();

  it("retraité ensuite : présent dans les photos d'avant, absent après son départ", () => {
    expect(ids("a25")).toContain("d1");
    expect(ids("c25")).toContain("d1");
    expect(ids("s26")).not.toContain("d1");
  });
  it("agent libre entre deux équipes : absent seulement pendant cette période", () => {
    expect(ids("a25")).toContain("d2");
    expect(ids("c25")).not.toContain("d2");
    expect(ids("s26")).toContain("d2");
  });
  it("sans historique : toujours affiché ; case décochée : tout le monde", () => {
    expect(ids("s26")).toContain("d3");
    expect(ids("s26", false)).toEqual(["d1", "d2", "d3", "d4", "d5"]);
  });
  it("rangs recalculés sans les joueurs masqués", () => {
    const rows = historicalRanking(ts, "s26", { hideTeamless: true, players }).rows;
    expect(rows.map((r) => r.rank)).toEqual(rows.map((_, i) => i + 1));
  });
});

describe("hadTeamOn", () => {
  it("passages, dates souples et cas inconnus", () => {
    const p = { teamHistory: [{ team: "A", since: "Jan. 2021", until: "06/2022" }, { team: "B", since: "2023-01-15", until: "" }] };
    expect(hadTeamOn(p, "2021-03-01")).toBe(true);
    expect(hadTeamOn(p, "2022-09-01")).toBe(false);
    expect(hadTeamOn(p, "2024-05-01", "2026-01-01")).toBe(true);
    expect(hadTeamOn({ teamHistory: [] }, "2024-05-01")).toBe(null);
    expect(hadTeamOn({ teamHistory: [{ team: "A", since: "?", until: "" }] }, "2024-05-01")).toBe(null);
    expect(hadTeamOn(p, "")).toBe(null);
  });
});
