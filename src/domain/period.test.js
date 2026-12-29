import { describe, it, expect } from "vitest";
import { parsePeriod, periodMatchIds, restrictTournaments, periodOptions, rosterSinceDate, historyInPeriod } from "./period.js";
import { computeEloState } from "./elo.js";
import { computePlayerSplits } from "./insights.js";
import { teamMemberStatsInPeriod } from "./teamPage.js";

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const teams = () => [{ id: "a", name: "DRX", playerIds: five("d") }, { id: "b", name: "T1", playerIds: five("t") }, { id: "c", name: "Gen.G", playerIds: five("g") }];
const map = (a, b, lineupA, lineupB) => ({ a, b, map: "Ascent", lineupA, lineupB });
const match = (id, teamAId, teamBId, date, win = true) => {
  const lu = { a: five("d"), b: five("t"), c: five("g") };
  return { id, label: id, teamAId, teamBId, date, stats: { d1: { rating: 1.2, acs: 220 } },
    mapScores: [map(win ? 13 : 5, win ? 5 : 13, lu[teamAId], lu[teamBId]), map(win ? 13 : 7, win ? 7 : 13, lu[teamAId], lu[teamBId])] };
};
const t1 = { id: "t1", name: "Split 1 2025", type: "Split", date: "2025-02-01", teams: teams(),
  matches: [match("m1", "a", "b", "2025-02-01"), match("m2", "b", "c", "2025-02-02"), match("m3", "a", "c", "2025-02-03", false)] };
const t2 = { id: "t2", name: "Masters 2026", type: "Masters", date: "2026-03-01", teams: teams(),
  matches: [match("m4", "a", "b", "2026-03-01"), match("m5", "c", "a", "2026-03-02"), match("m6", "b", "c", "2026-03-03")] };
const all = [t1, t2];
const ids = (v, o) => [...(periodMatchIds(all, v, o) || [])];

describe("période", () => {
  it("lecture des valeurs", () => {
    expect(parsePeriod("all")).toEqual({ kind: "all" });
    expect(parsePeriod("year:2025")).toEqual({ kind: "year", value: "2025" });
    expect(parsePeriod("last:20")).toEqual({ kind: "last", n: 20 });
    expect(parsePeriod("n'importe quoi")).toEqual({ kind: "all" });
  });
  it("tout l'historique : aucune restriction", () => {
    expect(periodMatchIds(all, "all")).toBeNull();
    expect(restrictTournaments(all, null)).toBe(all);
  });
  it("année, type, tournoi", () => {
    expect(ids("year:2025")).toEqual(["m1", "m2", "m3"]);
    expect(ids("type:Masters")).toEqual(["m4", "m5", "m6"]);
    expect(ids("tournament:t1", { teamKey: "name:drx" })).toEqual(["m1", "m3"]);
  });
  it("N derniers matchs de l'équipe ou du joueur", () => {
    expect(ids("last:2", { teamKey: "name:drx" })).toEqual(["m4", "m5"]);
    expect(ids("last:3", { playerId: "t1" })).toEqual(["m2", "m4", "m6"]);
  });
  it("roster actuel : matchs depuis l'arrivée du dernier titulaire", () => {
    const since = rosterSinceDate([{ since: "2024-01-01" }, { since: "2026-01-10" }, { since: "2026-06-01", substitute: true }]);
    expect(since).toBe("2026-01-10");
    expect(ids("roster", { teamKey: "name:drx", rosterSince: since })).toEqual(["m4", "m5"]);
    expect(ids("roster", { teamKey: "name:drx", rosterSince: "" })).toEqual(["m1", "m3", "m4", "m5"]);
  });
  it("tournois réduits aux matchs de la période", () => {
    const r = restrictTournaments(all, new Set(["m2", "m5"]));
    expect(r.map((t) => [t.id, t.matches.map((m) => m.id)])).toEqual([["t1", ["m2"]], ["t2", ["m5"]]]);
    expect(r[0].teams).toBe(t1.teams);
    expect(restrictTournaments(all, new Set(["m4"])).map((t) => t.id)).toEqual(["t2"]);
  });
  it("choix proposés limités à l'équipe", () => {
    const opts = periodOptions(all, { teamKey: "name:drx", allowRoster: true, allowLast: true });
    expect(opts.map((o) => o.value)).toEqual(["all", "roster", "year:2026", "year:2025", "type:Split", "type:Masters", "tournament:t2", "tournament:t1"]);
    // 10/20 derniers seulement s'il y a plus de matchs que ça
    expect(periodOptions(all).some((o) => o.value.startsWith("last"))).toBe(false);
  });
});

describe("l'Elo ne dépend pas de la période", () => {
  const full = computeEloState(all).players.get("d1");
  it("historique Elo seulement réduit à l'affichage", () => {
    const period = periodMatchIds(all, "type:Masters", { playerId: "d1" });
    const h = historyInPeriod(full.history, period);
    expect(h.filter((x) => x.type === "match").map((x) => x.matchId)).toEqual(["m4", "m5"]);
    // mêmes valeurs que dans l'historique complet
    h.forEach((x) => expect(full.history).toContain(x));
  });
  it("splits d'un joueur : gains Elo de la période calculés sur tout l'historique", () => {
    const period = periodMatchIds(all, "year:2026", { playerId: "d1" });
    const split = computePlayerSplits("d1", all, { matchIds: period }).byTeam[0];
    const expected = full.history.filter((x) => x.type === "match" && period.has(x.matchId)).reduce((s, x) => s + x.delta, 0);
    expect(split.matches).toBe(2);
    expect(split.eloDelta).toBeCloseTo(expected);
    // et pas l'Elo qu'on obtiendrait en ne rejouant que la période
    const restricted = computeEloState(restrictTournaments(all, period)).players.get("d1").history.filter((x) => x.type === "match").reduce((s, x) => s + x.delta, 0);
    expect(split.eloDelta).not.toBeCloseTo(restricted);
  });
  it("stats des joueurs d'une équipe sur la période", () => {
    const s = teamMemberStatsInPeriod("name:drx", all, new Set(["m4"]));
    expect(s.get("d1")).toMatchObject({ played: 1 });
    expect(s.has("t1")).toBe(false);
    expect(teamMemberStatsInPeriod("name:drx", all, null).get("d2").played).toBe(4);
  });
});

describe("période de plusieurs joueurs (comparateur)", () => {
  it("couvre les matchs de l'un ou de l'autre", () => {
    const team = (id, ids) => ({ id, name: id, playerIds: ids });
    const t = (id, year, a) => ({ id, name: id, type: "Split", date: `${year}-01-01`, teams: [team(id + "a", [a]), team(id + "b", ["z"])],
      matches: [{ id: id + "m", teamAId: id + "a", teamBId: id + "b", date: `${year}-01-02`, mapScores: [{ a: 13, b: 5, lineupA: [a], lineupB: ["z"] }] }] });
    const ts = [t("x", 2024, "p1"), t("y", 2025, "p2")];
    const years = (pid) => periodOptions(ts, { playerId: pid }).map((o) => o.value).filter((v) => v.startsWith("year:"));
    expect(years("p1")).toEqual(["year:2024"]);
    expect(years(["p1", "p2"]).sort()).toEqual(["year:2024", "year:2025"]);
    expect([...periodMatchIds(ts, "year:2025", { playerId: ["p1", "p2"] })]).toEqual(["ym"]);
  });
});
