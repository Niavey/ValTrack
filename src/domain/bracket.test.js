import { describe, it, expect } from "vitest";
import { parseStage, stageLabel, buildBracket, bracketFormatOf, phaseOptions, phaseLabel, phaseOf } from "./bracket.js";

const stage = (label) => parseStage(label).stage;

describe("phase d'un match d'après son étiquette", () => {
  it("phases de groupes", () => {
    ["Groupe — J1", "Poule A - J3", "Round 2", "Match 7", "", "Jour 2"].forEach((l) => expect(stage(l)).toBe("group"));
  });
  it("phase suisse, avec le numéro de ronde", () => {
    expect(parseStage("Swiss R1")).toMatchObject({ stage: "swiss", round: 1 });
    expect(parseStage("Suisse — Ronde 3")).toMatchObject({ stage: "swiss", round: 3 });
    expect(parseStage("Phase suisse")).toMatchObject({ stage: "swiss", round: null });
    expect(stageLabel(parseStage("Suisse — Ronde 3"))).toBe("Phase suisse · Ronde 3");
    expect(phaseOf("Suisse — Ronde 2")).toEqual({ id: "swiss", n: 2 });
    expect(phaseLabel("swiss", 4)).toBe("Suisse — Ronde 4");
  });
  it("quarts, demies, finale, huitièmes, avec variantes", () => {
    ["Quart de finale 2", "quarts de finale", "QF3", "Quarter-final 1", "1/4 de finale"].forEach((l) => expect(stage(l)).toBe("qf"));
    ["Demi-finale 1", "DEMI FINALE", "demi-finale", "SF2", "Semi-final", "1/2 finale"].forEach((l) => expect(stage(l)).toBe("sf"));
    ["Finale", "finale", "Final", "FINALE "].forEach((l) => expect(stage(l)).toBe("final"));
    ["Huitième de finale 4", "Huitieme", "8e de finale", "R16", "Round of 16"].forEach((l) => expect(stage(l)).toBe("r16"));
  });
  it("petite finale et grande finale", () => {
    ["Petite finale", "Match pour la 3e place", "3rd place", "Bronze"].forEach((l) => expect(stage(l)).toBe("third"));
    expect(parseStage("Grande finale")).toMatchObject({ stage: "final", grand: true });
    expect(parseStage("Grand Final")).toMatchObject({ stage: "final", grand: true });
  });
  it("haut et bas de tableau, tours numérotés, numéro du match", () => {
    expect(parseStage("Upper — Demi-finale 2")).toMatchObject({ stage: "sf", side: "upper", index: 2 });
    expect(parseStage("Lower round 2")).toMatchObject({ stage: "round", side: "lower", round: 2 });
    expect(parseStage("LB R1")).toMatchObject({ stage: "round", side: "lower", round: 1 });
    expect(parseStage("Lower final")).toMatchObject({ stage: "final", side: "lower" });
    expect(parseStage("Winners Final")).toMatchObject({ stage: "final", side: "upper" });
    expect(parseStage("Upper Round 1")).toMatchObject({ stage: "round", side: "upper", round: 1 });
    expect(parseStage("Upper Semifinals")).toMatchObject({ stage: "sf", side: "upper" });
    expect(parseStage("Middle Round 2")).toMatchObject({ stage: "round", side: "middle", round: 2 });
    expect(parseStage("Mid bracket final")).toMatchObject({ stage: "final", side: "middle" });
    expect(parseStage("Milieu de tableau — Demi-finale")).toMatchObject({ stage: "sf", side: "middle" });
  });
  it("libellé de la phase reconnue", () => {
    expect(stageLabel(parseStage("Demi-finale 1"))).toBe("Demi-finale");
    expect(stageLabel(parseStage("Groupe — J1"))).toBe("Phase de groupes");
    expect(stageLabel(parseStage("Lower round 2"))).toBe("Bas de tableau · Tour 2");
    expect(stageLabel(parseStage("Grande finale"))).toBe("Grande finale");
    expect(stageLabel(parseStage("Petite finale"))).toBe("Match pour la 3e place");
  });
});


const T = ["her", "ef", "liq", "vit", "fut", "fnc", "bbl", "gm"];
const teams = T.map((id) => ({ id, name: id.toUpperCase(), playerIds: [] }));
const m = (id, label, a, b, scores, extra = {}) => ({ id, label, teamAId: a, teamBId: b, mapScores: scores.map(([x, y]) => ({ a: x, b: y })), stats: {}, ...extra });
const W = [[13, 5], [13, 7]], L = [[5, 13], [7, 13]], W21 = [[13, 5], [5, 13], [13, 9]];
const sec = (br, key) => br.sections.find((s) => s.key === key);
const colIds = (s) => s.columns.map((c) => c.matches.map((x) => x.matchId));

describe("format de phase finale", () => {
  it("ancien champ doubleElim et valeur choisie", () => {
    expect(bracketFormatOf({ format: { doubleElim: true } })).toBe("double");
    expect(bracketFormatOf({ format: {} })).toBe("auto");
    expect(bracketFormatOf({ format: { doubleElim: true, bracket: "triple" } })).toBe("triple");
    expect(bracketFormatOf({ format: { bracket: "nimporte" } })).toBe("auto");
  });
});

describe("arbre d'un tournoi", () => {
  // le tableau de la capture (double élimination à 8 équipes)
  const capture = { id: "t", finished: true, winnerTeamId: "her", format: { bracket: "double" }, teams, matches: [
    m("u1", "Upper Round 1", "ef", "her", W), m("u2", "Upper Round 1", "liq", "vit", L),
    m("l1", "Lower Round 1", "her", "bbl", W), m("l2", "Lower Round 1", "liq", "gm", L),
    m("us1", "Upper Semifinals", "fut", "ef", W21), m("us2", "Upper Semifinals", "fnc", "vit", L),
    m("l3", "Lower Round 2", "fnc", "her", [[5, 13], [13, 9], [5, 13]]), m("l4", "Lower Round 2", "ef", "gm", W),
    m("uf", "Upper Final", "fut", "vit", [[5, 13], [13, 9], [5, 13]]), m("l5", "Lower Round 3", "her", "ef", W21),
    m("lf", "Lower Final", "fut", "her", [[5, 13], [5, 13], [13, 9], [5, 13]]),
    m("gf", "Grand Final", "vit", "her", [[13, 5], [5, 13], [5, 13], [13, 9], [5, 13]]),
  ] };

  it("double élimination : tableaux, colonnes, grande finale au bout du haut de tableau", () => {
    const br = buildBracket(capture);
    expect(br.sections.map((s) => [s.key, s.title])).toEqual([["upper", "Haut de tableau"], ["lower", "Bas de tableau"]]);
    expect(sec(br, "upper").columns.map((c) => c.title)).toEqual(["Tour 1", "Demi-finales", "Finale", "Grande finale"]);
    expect(sec(br, "lower").columns.map((c) => c.title)).toEqual(["Tour 1", "Tour 2", "Tour 3", "Finale"]);
    expect(br.champion).toEqual({ id: "her", name: "HER" });
    expect(br.count).toBe(12);
  });

  it("liaisons : le vainqueur rejoint son match suivant, sur la bonne ligne", () => {
    const up = sec(buildBracket(capture), "upper");
    expect(up.links).toEqual(expect.arrayContaining([
      { from: "u1", to: "us1", slot: "B" }, { from: "u2", to: "us2", slot: "B" },
      { from: "us1", to: "uf", slot: "A" }, { from: "us2", to: "uf", slot: "B" }, { from: "uf", to: "gf", slot: "A" },
    ]));
    // le vainqueur de la grande finale ne rejoue pas ; le perdant tombe en bas de tableau (pas de ligne)
    expect(up.links.some((l) => l.from === "gf")).toBe(false);
  });

  it("disposition en arbre : chaque match est centré entre ceux qui l'alimentent", () => {
    const low = sec(buildBracket(capture), "lower");
    expect(colIds(low)).toEqual([["l1", "l2"], ["l3", "l4"], ["l5"], ["lf"]]);
    expect(low.pos.l1.y).toBe(0); expect(low.pos.l2.y).toBe(1);
    expect(low.pos.l3.y).toBe(0); expect(low.pos.l4.y).toBe(1);
    expect(low.pos.l5.y).toBe(0.5); expect(low.pos.lf.y).toBe(0.5);
    expect(low.height).toBe(2);
  });

  it("les matchs d'un tour sont réordonnés pour se trouver à côté de leur match suivant", () => {
    const t = { id: "t", teams, matches: [
      m("q1", "Quart de finale 1", "her", "ef", W), m("q2", "Quart de finale 2", "liq", "vit", W),
      m("q3", "Quart de finale 3", "fut", "fnc", W), m("q4", "Quart de finale 4", "bbl", "gm", W),
      // demies : 1er quart contre 3e, 2e contre 4e
      m("s1", "Demi-finale 1", "her", "fut", W), m("s2", "Demi-finale 2", "liq", "bbl", W),
      m("f", "Finale", "her", "liq", W),
    ] };
    const up = buildBracket(t).sections[0];
    expect(up.title).toBe("");
    expect(colIds(up)).toEqual([["q1", "q3", "q2", "q4"], ["s1", "s2"], ["f"]]);
    expect([up.pos.s1.y, up.pos.s2.y, up.pos.f.y]).toEqual([0.5, 2.5, 1.5]);
  });

  it("simple élimination : nul, forfait, 3e place, grande finale fusionnée dans la finale", () => {
    const t = { id: "t", date: "2026-01-01", teams, matches: [
      m("g1", "Groupe — J1", "her", "ef", W),
      m("s1", "Demi-finale 1", "her", "ef", [], { outcome: "forfeit", winnerTeamId: "her" }),
      m("s2", "Demi-finale 2", "liq", "vit", W21),
      m("f", "Grande finale", "her", "liq", W),
      m("p", "Petite finale", "ef", "vit", [[13, 11], [11, 13]], { outcome: "draw" }),
    ] };
    const br = buildBracket(t);
    expect(br.sections[0].columns.map((c) => c.title)).toEqual(["Demi-finales", "Finale"]);
    expect(br.sections[0].columns[0].matches[0]).toMatchObject({ outcome: "walkover", teamA: { score: "V", winner: true }, teamB: { score: "FF" } });
    expect(br.third[0]).toMatchObject({ outcome: "draw", teamA: { winner: false }, teamB: { winner: false } });
    expect(br.champion).toBe(null);
    expect(br.count).toBe(4);
  });

  it("le format choisi décide des tableaux : middle bracket, ou tout dans un seul tableau", () => {
    const matches = [
      m("u", "Upper final", "her", "ef", W), m("mi", "Middle final", "liq", "vit", W),
      m("lo", "Lower final", "fut", "fnc", W), m("gf", "Grande finale", "her", "liq", W),
    ];
    const keys = (bracket) => buildBracket({ id: "t", teams, matches, format: { bracket } }).sections.map((s) => s.key);
    expect(keys("triple")).toEqual(["upper", "middle", "lower"]);
    expect(keys("auto")).toEqual(["upper", "middle", "lower"]);
    expect(keys("double")).toEqual(["upper", "lower"]);
    expect(keys("single")).toEqual(["upper"]);
  });

  it("aucun match de phase finale", () => {
    expect(buildBracket({ id: "t", teams, matches: [m("g", "Groupe — J1", "her", "ef", W)] }).count).toBe(0);
  });
});

describe("choix de la phase dans l'éditeur", () => {
  it("phases proposées selon le format", () => {
    const ids = (f) => phaseOptions(f).map((o) => o.id);
    expect(ids("single")).toEqual(["group", "r16", "qf", "sf", "final", "third"]);
    expect(ids("double")).toContain("lower-round");
    expect(ids("double")).not.toContain("middle-round");
    expect(ids("triple")).toContain("middle-final");
    expect(ids("auto")).toContain("qf");
    expect(ids("auto")).toContain("lower-final");
  });
  it("étiquette produite, reconnue ensuite par l'arbre", () => {
    expect(phaseLabel("sf", 2)).toBe("Demi-finale 2");
    expect(phaseLabel("sf", "")).toBe("Demi-finale");
    expect(phaseLabel("upper-round", null)).toBe("Upper Round 1");
    expect(phaseLabel("lower-round", 3)).toBe("Lower Round 3");
    expect(phaseLabel("group", 4)).toBe("Groupe — J4");
    expect(phaseLabel("group", 2, "C")).toBe("Poule C — J2");
    expect(phaseLabel("group", null, "A")).toBe("Poule A");
    expect(phaseLabel("inconnu", 1)).toBe("");
    for (const o of phaseOptions("auto")) {
      [null, 2].forEach((n) => expect(phaseOf(phaseLabel(o.id, n)).id).toBe(o.id));
    }
  });
  it("phase et numéro retrouvés depuis une étiquette existante", () => {
    expect(phaseOf("Demi-finale 2")).toEqual({ id: "sf", n: 2 });
    expect(phaseOf("Lower Round 3")).toEqual({ id: "lower-round", n: 3 });
    expect(phaseOf("Grand Final")).toEqual({ id: "grand", n: null });
    expect(phaseOf("Groupe — J5")).toEqual({ id: "group", n: 5, pool: "" });
    expect(phaseOf("Poule A")).toEqual({ id: "group", n: null, pool: "A" });
    expect(phaseOf("Poule B — J2")).toEqual({ id: "group", n: 2, pool: "B" });
    expect(phaseOf("Lower Quarterfinal 1")).toEqual({ id: null, n: null });
  });
});
