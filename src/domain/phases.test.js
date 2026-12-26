import { describe, it, expect } from "vitest";
import {
  phasesOf, formatFromPhases, cleanPhase, phasesSummary, formatTags, matchPhaseMenu, resolveMatchPhase, matchLabelFor,
  poolChoices, bestOfFor, mapsToWin, PHASE_TEMPLATES, defaultPhase, matchPhaseOf, needsPrefix, splitMatchesByPhase, phaseHeading,
  phaseIdAt, attachMatchesToPhases,
} from "./phases.js";
import { buildGroupStandings } from "./groups.js";
import { buildGslGroups } from "./gsl.js";
import { buildGauntlet } from "./gauntlet.js";
import { buildPhaseViews } from "./phaseViews.js";

const withPhases = (phases, extra = {}) => ({ format: formatFromPhases(phases), teams: [], matches: [], ...extra });
const bracket = (patch = {}) => ({ ...defaultPhase("bracket"), ...patch });
const team = (id) => ({ id, name: id.toUpperCase(), playerIds: [] });
const m = (id, label, a, b, sa, sb) => ({ id, label, teamAId: a, teamBId: b, mapScores: [{ a: sa, b: sb, map: "Bind" }], winnerTeamId: sa > sb ? a : b, outcome: "" });

describe("phases d'un tournoi", () => {
  it("ancien format → phases déduites", () => {
    expect(phasesOf({ format: { groups: true, doubleElim: true } })).toEqual([
      { type: "groups", name: "", mode: "roundrobin", pools: 1, qualifiers: null, bestOf: 3 },
      { type: "bracket", name: "", elimination: "double", bestOf: 3, finalBestOf: 3, lowerFinalBestOf: 3, thirdPlace: false },
    ]);
  });
  it("format enregistré : phases nettoyées, anciens champs d'après la première élimination", () => {
    const f = formatFromPhases([
      { type: "swiss", name: "  Suisse   finale ", wins: "3", losses: 99, bestOf: 4 },
      { type: "bracket", elimination: "gauntlet", bestOf: 5 },
      { type: "bracket", elimination: "triple", bestOf: 3, finalBestOf: 5, thirdPlace: 1 },
    ]);
    expect(f).toMatchObject({ groups: false, doubleElim: false, bracket: "auto" });
    expect(f.phases[0]).toEqual({ id: expect.stringMatching(/^ph_/), type: "swiss", name: "Suisse finale", wins: 3, losses: 9, bestOf: 3 });
    expect(f.phases[2]).toEqual({ id: expect.any(String), type: "bracket", name: "", elimination: "triple", bestOf: 3, finalBestOf: 5, lowerFinalBestOf: 3, thirdPlace: true });
    expect(cleanPhase({ type: "groups", pools: 20, qualifiers: "", mode: "x" })).toMatchObject({ pools: 8, qualifiers: null, mode: "roundrobin" });
    expect(phasesOf({ format: f })).toEqual(f.phases);
  });
  it("résumé, titres, étiquettes d'en-tête, modèles", () => {
    const phases = [bracket({ name: "Phase 1" }), bracket({ elimination: "double", lowerFinalBestOf: 5 })];
    expect(phasesSummary(phases)).toBe("Phase 1 : simple élim., Bo3, finale Bo5 → Phase 2 : double élim., Bo3, grande finale Bo5, finale du bas Bo5");
    expect(phaseHeading({ ...defaultPhase("groups"), mode: "gsl", pools: 2, name: "Play-in" }, 0)).toBe("Play-in — Groupes GSL (2)");
    expect(formatTags(withPhases(phases))).toEqual(["Simple élim.", "Double élim."]);
    expect(formatTags(withPhases([bracket(), bracket()]))).toEqual(["Simple élim."]);
    PHASE_TEMPLATES.forEach((tpl) => expect(formatFromPhases(tpl.phases).phases).toHaveLength(tpl.phases.length));
    expect(PHASE_TEMPLATES.find((x) => x.id === "masters").phases[0]).toMatchObject({ wins: 2, losses: 2 });
  });
});

describe("rattachement d'un match à sa phase", () => {
  const phases = formatFromPhases([defaultPhase("groups"), bracket({ name: "Phase 1" }), bracket({ name: "Phase 2", elimination: "double" })]).phases;
  it("nom de phase en tête d'étiquette, sinon première phase du type", () => {
    expect(matchPhaseOf(phases, "Phase 2 — Upper Final")).toEqual({ index: 2, inner: "Upper Final", prefixed: true });
    expect(matchPhaseOf(phases, "phase 1: Demi-finale 2")).toMatchObject({ index: 1, inner: "Demi-finale 2" });
    expect(matchPhaseOf(phases, "Demi-finale 1")).toMatchObject({ index: 1, prefixed: false });
    expect(matchPhaseOf(phases, "Poule A — J1")).toMatchObject({ index: 0 });
    expect(matchPhaseOf(phases, "Suisse — Ronde 1")).toMatchObject({ index: null });
    // « Phase 10 » n'est pas « Phase 1 »
    expect(matchPhaseOf(phases, "Phase 10 — Finale").index).toBe(1);
    expect(matchPhaseOf(phases, "Phase 10 — Finale").prefixed).toBe(false);
  });
  it("le nom de phase n'est écrit que s'il le faut", () => {
    expect([0, 1, 2].map((i) => needsPrefix(phases, i))).toEqual([false, true, true]);
    expect(needsPrefix([bracket({ elimination: "gauntlet" })], 0)).toBe(true);
  });
  it("répartition des matchs entre les phases", () => {
    const t = withPhases(phases, { matches: [m("1", "Poule A — J1", "a", "b", 13, 2), m("2", "Phase 2 — Grande finale", "a", "b", 13, 2), m("3", "Swiss R1", "a", "b", 13, 2)] });
    const { byPhase, orphans } = splitMatchesByPhase(t);
    expect(byPhase.map((l) => l.map((x) => x.label))).toEqual([["Poule A — J1"], [], ["Grande finale"]]);
    expect(byPhase[2][0].fullLabel).toBe("Phase 2 — Grande finale");
    expect(orphans.map((x) => x.id)).toEqual(["3"]);
  });
});

describe("éditeur de match selon les phases", () => {
  const t = withPhases([
    { ...defaultPhase("groups"), name: "Play-in", mode: "gsl", pools: 2 },
    { ...defaultPhase("groups"), pools: 3, bestOf: 1 },
    bracket({ name: "Phase 1", thirdPlace: false }),
    bracket({ name: "Phase 2", elimination: "double", bestOf: 3, finalBestOf: 5, lowerFinalBestOf: 5 }),
    bracket({ name: "Échelle", elimination: "gauntlet" }),
  ]);
  it("menu groupé par phase", () => {
    const menu = matchPhaseMenu(t);
    expect(menu.map((g) => g.label)).toEqual(["Play-in — Groupes GSL (2)", "Phase 2 — Poules (3)", "Phase 1 — Simple élimination", "Phase 2 — Double élimination", "Échelle — Gauntlet (échelle)"]);
    expect(menu[0].options.map((o) => o.value)).toEqual(["0|gsl-opening", "0|gsl-winners", "0|gsl-elimination", "0|gsl-decider"]);
    expect(menu[2].options.map((o) => o.id)).toEqual(["r16", "qf", "sf", "final"]);
    expect(menu[4].options.map((o) => o.id)).toEqual(["gauntlet"]);
  });
  it("étiquette écrite et relue", () => {
    expect(matchLabelFor(t, 0, "gsl-opening", 2, "B")).toBe("Play-in — Groupe B — Ouverture 2");
    expect(resolveMatchPhase(t, "Play-in — Groupe B — Ouverture 2")).toMatchObject({ value: "0|gsl-opening", n: 2, pool: "B" });
    expect(resolveMatchPhase(t, "Play-in — Groupe A — Match décisif")).toMatchObject({ value: "0|gsl-decider", pool: "A" });
    expect(matchLabelFor(t, 3, "upper-final", null)).toBe("Phase 2 — Upper Final");
    expect(resolveMatchPhase(t, "Phase 2 — Upper Final")).toMatchObject({ value: "3|upper-final" });
    expect(matchLabelFor(t, 4, "gauntlet", 3)).toBe("Échelle — Match 3");
    expect(resolveMatchPhase(t, "Échelle — Match 3")).toMatchObject({ value: "4|gauntlet", n: 3 });
    expect(resolveMatchPhase(t, "Phase 1 — Demi-finale 2")).toMatchObject({ value: "2|sf", n: 2 });
  });
  it("poules proposées et format des matchs", () => {
    expect(poolChoices(t, 1)).toEqual(["A", "B", "C"]);
    expect(poolChoices(t, 2)).toEqual([]);
    expect(poolChoices({ format: { groups: true } })).toHaveLength(8);
    expect(bestOfFor(t, "Phase 2 — Poule B — J2")).toBe(1);
    expect(bestOfFor(t, "Phase 2 — Lower Final")).toBe(5);
    expect(bestOfFor(t, "Phase 2 — Upper Final")).toBe(3);
    expect(bestOfFor(t, "Phase 1 — Finale")).toBe(5);
    expect(bestOfFor({ format: {} }, "Finale")).toBe(null);
    expect([1, 2, 3, 5].map(mapsToWin)).toEqual([1, 2, 2, 3]);
  });
});

describe("groupes GSL", () => {
  it("rôles déduits des équipes, places 1 à 4", () => {
    const t = { teams: ["a", "b", "c", "d"].map(team), matches: [
      m("1", "Groupe A — M1", "a", "b", 13, 5), m("2", "Groupe A — M2", "c", "d", 13, 9),
      m("3", "Groupe A — M3", "b", "d", 13, 7), m("4", "Groupe A — M4", "a", "c", 13, 11),
      m("5", "Groupe A — M5", "c", "b", 13, 10),
    ] };
    const [g] = buildGslGroups(t);
    expect(g.slots.winners.matchId).toBe("4");
    expect(g.slots.elimination.matchId).toBe("3");
    expect(g.slots.decider.matchId).toBe("5");
    expect(g.rows.map((r) => [r.teamId, r.rank, r.status, r.record])).toEqual([
      ["a", 1, "qualified", "2-0"], ["c", 2, "qualified", "2-1"], ["b", 3, "eliminated", "1-2"], ["d", 4, "eliminated", "0-2"],
    ]);
  });
  it("rôles lus dans l'étiquette, groupe en cours", () => {
    const t = { teams: ["a", "b", "c", "d"].map(team), matches: [
      m("1", "Groupe B — Ouverture 1", "a", "b", 13, 5), m("2", "Groupe B — Ouverture 2", "c", "d", 13, 9),
      m("3", "Groupe B — Match des gagnants", "a", "c", 13, 5),
    ] };
    const [g] = buildGslGroups(t);
    expect(g.pool).toBe("B");
    expect(g.rows.map((r) => [r.teamId, r.rank, r.status])).toEqual([["a", 1, "qualified"], ["c", null, null], ["b", null, null], ["d", null, null]]);
  });
});

describe("gauntlet", () => {
  it("le vainqueur monte d'une marche, le dernier gagne", () => {
    const t = { teams: ["a", "b", "c", "d"].map(team), matches: [m("2", "Match 2", "c", "a", 13, 9), m("1", "Match 1", "d", "a", 5, 13), m("3", "Match 3", "b", "c", 13, 4)] };
    const g = buildGauntlet(t);
    expect(g.steps.map((s) => [s.matchId, s.winnerId, s.carried])).toEqual([["1", "a", null], ["2", "c", "a"], ["3", "b", "c"]]);
    expect(g.champion).toEqual({ id: "b", name: "B" });
  });
});

describe("onglet Phases : un tableau par phase", () => {
  it("deux phases d'élimination à la suite, poules qualifiées d'après la phase suivante", () => {
    const t = withPhases([{ ...defaultPhase("groups"), pools: 1, qualifiers: null }, bracket({ name: "Phase 1" }), bracket({ name: "Phase 2" })], {
      teams: ["a", "b", "c", "d"].map(team),
      matches: [
        m("1", "Groupe — J1", "a", "b", 13, 5), m("2", "Groupe — J1", "c", "d", 13, 5), m("3", "Groupe — J2", "a", "c", 13, 5), m("4", "Groupe — J2", "b", "d", 13, 5),
        m("5", "Phase 1 — Finale", "a", "b", 13, 7), m("6", "Phase 2 — Demi-finale 1", "a", "c", 13, 7), m("7", "Phase 2 — Finale", "a", "b", 13, 3),
      ],
    });
    const v = buildPhaseViews(t);
    expect(v.phases.map((p) => [p.kind, p.matchCount])).toEqual([["groups", 4], ["bracket", 1], ["bracket", 2]]);
    expect(v.phases[1].data.champion.id).toBe("a");
    expect(v.phases[2].data.count).toBe(2);
    expect(v.phases[0].data[0].rows.map((r) => [r.teamId, r.status])).toEqual([["a", "qualified"], ["b", "qualified"], ["c", "qualified"], ["d", null]]);
    expect(v.orphans.bracket.count).toBe(0);
    // sans phase suivante : poules classées comme avant (aucune équipe en vert sans qualifiés réglés)
    expect(buildGroupStandings({ ...t, matches: t.matches.slice(0, 4) }, [], { scoped: true, nextTeams: new Set() })[0].rows.every((r) => r.status === null)).toBe(true);
  });
});

describe("contrôle des groupes GSL", () => {
  it("rôle en double : le second match n'efface pas le premier, avertissements", () => {
    const t = { teams: ["a", "b", "c", "d"].map(team), matches: [
      m("1", "Groupe — Ouverture 1", "a", "b", 13, 5), m("2", "Groupe — Ouverture 2", "c", "d", 13, 5),
      m("3", "Groupe — Match des gagnants", "a", "c", 13, 5), m("4", "Groupe — Match des gagnants", "b", "d", 13, 5),
    ] };
    const [g] = buildGslGroups(t);
    expect(g.slots.winners.matchId).toBe("3");
    expect(g.slots.extra.map((x) => x.matchId)).toEqual(["4"]);
    expect(g.issues).toEqual(["1 match en trop (B – D) : vérifie leur étiquette."]);
  });
  it("match des gagnants entre de mauvaises équipes, groupe incomplet", () => {
    const t = { teams: ["a", "b", "c", "d", "e"].map(team), matches: [
      m("1", "Groupe — Ouverture 1", "a", "b", 13, 5), m("2", "Groupe — Ouverture 2", "c", "d", 13, 5),
      m("3", "Groupe — Match des gagnants", "a", "e", 13, 5),
    ] };
    const [g] = buildGslGroups(t);
    expect(g.issues).toEqual(["5 équipes dans ce groupe (un groupe GSL en compte 4).", "Le match des gagnants (A – E) n'oppose pas les vainqueurs des ouvertures."]);
  });
});

describe("case de match commune", () => {
  it("match sans résultat : score « – », nul, abandon, maps", async () => {
    const { matchCardData } = await import("./matchCard.js");
    const t = { teams: ["a", "b"].map(team) };
    const pending = matchCardData(t, { id: "1", label: "Finale", teamAId: "a", teamBId: "b", mapScores: [{ a: "", b: "" }], winnerTeamId: null, outcome: "" });
    expect([pending.pending, pending.teamA.score, pending.teamB.score]).toEqual([true, "–", "–"]);
    const draw = matchCardData(t, { id: "2", teamAId: "a", teamBId: "b", mapScores: [{ a: 13, b: 7 }, { a: 5, b: 13 }], winnerTeamId: null, outcome: "draw" });
    expect([draw.outcome, draw.teamA.score, draw.teamB.score, draw.maps]).toEqual(["draw", 1, 1, ["13–7", "5–13"]]);
    const ab = matchCardData(t, { id: "3", teamAId: "a", teamBId: "b", mapScores: [{ a: 13, b: 7 }], winnerTeamId: "b", outcome: "forfeit" });
    expect([ab.outcome, ab.teamB.winner, ab.teamA.score]).toEqual(["abandon", true, 1]);
  });
});

describe("aucun match invisible", () => {
  it("matchs non reconnus par leur phase et matchs en trop d'un groupe GSL : non classés", () => {
    const t = withPhases([{ ...defaultPhase("groups"), mode: "gsl", pools: 1, name: "Play-in" }, bracket({ name: "Phase 1" }), bracket({ name: "Phase 2" })], {
      teams: ["a", "b", "c", "d"].map(team),
      matches: [
        m("1", "Play-in — Groupe — Ouverture 1", "a", "b", 13, 5), m("2", "Play-in — Groupe — Match des gagnants", "a", "c", 13, 5),
        m("3", "Play-in — Groupe — Match des gagnants", "b", "d", 13, 5),
        m("4", "Phase 2 — Match 1", "a", "b", 13, 5), m("5", "Phase 1 — Finale", "a", "c", 13, 5),
      ],
    });
    const v = buildPhaseViews(t);
    expect(v.all).toHaveLength(5);
    expect(v.unclassified.map((c) => c.matchId).sort()).toEqual(["3", "4"]);
  });
  it("tournoi sans phases réglées : « Match 1 » (ni poule ni arbre) repéré comme non classé", async () => {
    const { legacyCoverage } = await import("./phaseViews.js");
    const { buildBracket } = await import("./bracket.js");
    const t = { teams: ["a", "b", "c"].map(team), format: { groups: true }, matches: [m("1", "Match 1", "a", "b", 13, 5), m("2", "Poule A — J1", "a", "c", 13, 5), m("3", "Finale", "a", "b", 13, 5)] };
    const cov = legacyCoverage(t, { groups: buildGroupStandings(t), swiss: null, bracket: buildBracket(t) });
    expect(cov.unclassified.map((c) => c.matchId)).toEqual(["1"]);
    expect(cov.all).toHaveLength(3);
  });
});

describe("identifiants permanents des phases", () => {
  const base = () => {
    const f = formatFromPhases([bracket({ name: "Phase 1" }), bracket({ name: "Phase 2", elimination: "double" })]);
    const [p1, p2] = f.phases;
    return { f, p1, p2 };
  };
  it("ids attribués une fois, uniques, conservés au renommage et au déplacement", () => {
    const { f, p1, p2 } = base();
    expect(p1.id).not.toBe(p2.id);
    const again = formatFromPhases([{ ...p2, name: "Finale" }, p1]);
    expect(again.phases.map((p) => p.id)).toEqual([p2.id, p1.id]);
    expect(formatFromPhases([p1, { ...p1 }]).phases[1].id).not.toBe(p1.id);
    expect(f.phases).toHaveLength(2);
  });
  it("un match avec phaseId va dans sa phase malgré renommage, déplacement et noms en double", () => {
    const { p1, p2 } = base();
    const renamed = withPhases([{ ...p2, name: "Phase 1" }, { ...p1, name: "Phase 1" }], {
      teams: ["a", "b"].map(team),
      matches: [{ ...m("1", "Demi-finale 1", "a", "b", 13, 5), phaseId: p1.id }, { ...m("2", "Phase 2 — Upper Final", "a", "b", 13, 5), phaseId: p2.id }],
    });
    const { byPhase } = splitMatchesByPhase(renamed);
    expect(byPhase.map((l) => l.map((x) => [x.id, x.label]))).toEqual([[["2", "Phase 2 — Upper Final"]], [["1", "Demi-finale 1"]]]);
    expect(resolveMatchPhase(renamed, "Demi-finale 1", p1.id)).toMatchObject({ value: "1|sf", n: 1 });
    expect(bestOfFor(renamed, "Upper Final", p2.id)).toBe(3);
  });
  it("ancien préfixe retiré quand il désigne la même phase ; phase supprimée → non classé", () => {
    const { p1, p2 } = base();
    const t = withPhases([p1, p2], { teams: ["a", "b"].map(team), matches: [
      { ...m("1", "Phase 2 — Finale", "a", "b", 13, 5), phaseId: p2.id },
      { ...m("2", "Finale", "a", "b", 13, 5), phaseId: "ph_supprimee" },
    ] });
    const { byPhase, lostMatches } = splitMatchesByPhase(t);
    expect(byPhase[1].map((x) => x.label)).toEqual(["Finale"]);
    expect(lostMatches.map((x) => x.id)).toEqual(["2"]);
    expect(buildPhaseViews(t).unclassified.map((c) => c.matchId)).toEqual(["2"]);
  });
  it("étiquette sans nom de phase quand le match enregistre l'identifiant", () => {
    const { p1, p2 } = base();
    const t = withPhases([p1, p2]);
    expect(matchLabelFor(t, 1, "upper-final", null, "", true)).toBe("Upper Final");
    expect(matchLabelFor(t, 1, "upper-final", null, "", false)).toBe("Phase 2 — Upper Final");
    expect(phaseIdAt(t, 1)).toBe(p2.id);
  });
  it("rattacher les matchs : phase actuelle (étiquette) → identifiant, anciens tournois sans id", () => {
    const t = withPhases([bracket({ name: "Phase 1" }), bracket({ name: "Phase 2" })], { teams: ["a", "b"].map(team), matches: [
      m("1", "Phase 2 — Finale", "a", "b", 13, 5), m("2", "Demi-finale 1", "a", "b", 13, 5), m("3", "Suisse — Ronde 1", "a", "b", 13, 5),
    ] });
    t.format.phases = t.format.phases.map(({ id: _id, ...rest }) => rest); // tournoi enregistré avant les identifiants
    const out = attachMatchesToPhases(t, ["id1", "id2"]);
    expect(out.map((x) => [x.id, x.phaseId])).toEqual([["1", "id2"], ["2", "id1"]]);
    expect(attachMatchesToPhases({ ...t, matches: out }, ["id1", "id2"])).toEqual([]);
  });
});
