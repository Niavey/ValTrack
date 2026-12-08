import { describe, it, expect } from "vitest";
import { deriveMatchForm, matchFormProgress, buildMatchPayload } from "./matchForm.js";

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const teamA = { id: "a", name: "DRX", playerIds: [...five("d"), "d6"] };
const teamB = { id: "b", name: "T1", playerIds: five("t") };
const statsFor = (ids) => Object.fromEntries(ids.map((id) => [id, { rating: "1.1", kill: "20" }]));
const baseForm = (over = {}) => ({
  id: "m1", label: "Finale", teamA, teamB, winnerTeamId: "",
  startersA: five("d"), startersB: five("t"),
  mapScores: [
    { a: "13", b: "7", map: "Ascent", pick: "A", agents: { d1: "jett", t1: "Omen" } },
    { a: "13", b: "11", map: "Lotus", pick: "B", lineupA: ["d1", "d2", "d3", "d4", "d6"] },
    { a: "", b: "" },
  ],
  bans: [{ side: "A", map: "Bind" }, { side: "B", map: "" }],
  unplayedDecider: "Haven",
  igl: { A: "d1", B: "t1" },
  rows: statsFor([...five("d"), "d6", ...five("t")]),
  applyToStats: true, alreadyApplied: false,
  ...over,
});

describe("formulaire de match", () => {
  it("compos résolues et participation (remplaçant sur une map)", () => {
    const d = deriveMatchForm(baseForm());
    expect(d.playedMaps).toHaveLength(2);
    expect(d.participation.get("d5").maps).toBe(1);
    expect(d.participation.get("d6")).toMatchObject({ maps: 1, rounds: 24 });
    expect(d.rosterIds).toContain("d6");
    expect([d.totalMaps, d.totalRounds]).toEqual([2, 44]);
  });

  it("avancement des étapes", () => {
    const p = matchFormProgress(baseForm());
    expect(p.match).toEqual({ done: true, igl: true });
    expect(matchFormProgress(baseForm({ startersA: ["d1", "d2"] })).match.done).toBe(false);
    expect(p.maps).toMatchObject({ done: true, count: 2, named: 2 });
    expect(p.lineups).toMatchObject({ done: false, filled: 2, total: 20 });
    expect(p.stats).toMatchObject({ done: true, filled: 11, total: 11 });
  });

  it("construit le match : agents officiels, veto et IGL sur la 1re map, map vide sans compo", () => {
    const { errors, match } = buildMatchPayload(baseForm());
    expect(errors).toEqual([]);
    expect(match.mapScores[0].agents).toEqual({ d1: "Jett", t1: "Omen" });
    expect(match.mapScores[0].veto).toEqual({ bans: [{ side: "A", map: "Bind" }], decider: "Haven" });
    expect(match.mapScores[0].igl).toEqual({ A: "d1", B: "t1" });
    expect(match.mapScores[1].lineupA).toEqual(["d1", "d2", "d3", "d4", "d6"]);
    expect(match.mapScores[2]).toEqual({ a: "", b: "" });
    expect(match.stats.d6).toMatchObject({ maps: 1, round: 24 });
    expect(match.stats.d5).toMatchObject({ maps: 1, round: 20 });
    expect(match.appliedToStats).toBe(true);
  });

  it("erreurs bloquantes : étiquette, égalité, aucune stat", () => {
    expect(buildMatchPayload(baseForm({ label: " " })).errors[0]).toMatch(/étiquette/);
    const tie = buildMatchPayload(baseForm({ mapScores: [{ a: "13", b: "13" }] }));
    expect(tie.match).toBe(null);
    expect(tie.errors.join(" ")).toMatch(/égalité/);
    expect(buildMatchPayload(baseForm({ rows: {} })).errors).toEqual(["Aucune stat saisie (étape Stats)."]);
  });

  it("avertissement à confirmer quand ce n'est pas du 5 contre 5", () => {
    const r = buildMatchPayload(baseForm({ startersA: ["d1", "d2", "d3", "d4"] }));
    expect(r.match).not.toBe(null);
    expect(r.warnings.join(" ")).toMatch(/5 contre 5/);
  });

  it("decider non jouée ignorée si une map jouée est la decider", () => {
    const form = baseForm();
    form.mapScores[1].pick = "decider";
    expect(buildMatchPayload(form).match.mapScores[0].veto).toEqual({ bans: [{ side: "A", map: "Bind" }] });
  });
});

describe("agents préremplis et IGL inconnu", () => {
  const form = baseForm({
    mapScores: [
      { a: "13", b: "7", map: "Ascent", agents: { d1: "Jett", t1: "Omen" } },
      { a: "13", b: "11", map: "Lotus", agents: { d1: "Jett", t1: "Omen" }, _prefilled: { d1: true, t1: true } },
    ],
    igl: { A: "unknown", B: "t1" },
    date: "2025-05-02",
  });
  it("compte les agents préremplis et demande confirmation", () => {
    expect(matchFormProgress(form).lineups.prefilled).toBe(2);
    const out = buildMatchPayload(form);
    expect(out.warnings.some((w) => w.includes("2 agents préremplis"))).toBe(true);
  });
  it("n'enregistre pas le marqueur de préremplissage, garde « IGL inconnu » et la date", () => {
    const { match } = buildMatchPayload(form);
    expect(match.mapScores.every((m) => !("_prefilled" in m))).toBe(true);
    expect(match.mapScores[0].igl).toEqual({ A: "unknown", B: "t1" });
    expect(match.date).toBe("2025-05-02");
  });
});

describe("règles de cohérence à l'enregistrement", () => {
  it("score impossible, map bannie puis jouée et agent en double demandent confirmation", () => {
    const out = buildMatchPayload(baseForm({
      mapScores: [{ a: "13", b: "12", map: "Bind", agents: { d1: "Jett", d2: "Jett" } }],
      bans: [{ side: "A", map: "Bind" }],
    }));
    expect(out.errors).toEqual([]);
    expect(out.warnings.join(" ")).toMatch(/Score de map impossible.*Bind 13-12/);
    expect(out.warnings.join(" ")).toMatch(/Bind bannie puis jouée/);
    expect(out.warnings.join(" ")).toMatch(/même agent deux fois dans une équipe : Jett \(Bind\)/);
  });
  it("un joueur dans les deux équipes bloque l'enregistrement", () => {
    const out = buildMatchPayload(baseForm({ startersB: [...five("t").slice(0, 4), "d1"], mapScores: [{ a: "13", b: "5", map: "Bind" }] }));
    expect(out.errors.join(" ")).toMatch(/dans les deux équipes/);
  });
});
