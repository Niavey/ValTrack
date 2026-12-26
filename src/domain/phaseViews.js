// Contenu de l'onglet Phases d'un tournoi aux phases réglées : un tableau par phase, calculé sur
// ses seuls matchs (poules, groupes GSL, suisse, arbre, gauntlet), puis les matchs rattachés à
// aucune phase, rangés d'après leur étiquette.
import { splitMatchesByPhase, phaseHeading, phaseDetail, labelType } from "./phases.js";
import { buildGroupStandings } from "./groups.js";
import { buildSwissStandings } from "./swiss.js";
import { buildBracket } from "./bracket.js";
import { buildGslGroups } from "./gsl.js";
import { buildGauntlet } from "./gauntlet.js";
import { matchCardData } from "./matchCard.js";
import { sortTournamentMatches } from "./matchOrder.js";

// identifiants des matchs réellement affichés par une vue (les matchs en trop d'un groupe GSL
// et les étiquettes non reconnues par l'arbre n'y sont pas)
export function shownMatchIds(kind, data) {
  if (!data) return [];
  if (kind === "groups") return data.flatMap((g) => (g.games || []).map((x) => x.matchId));
  if (kind === "swiss") return data.rounds.flatMap((r) => r.buckets.flatMap((b) => b.matches.map((x) => x.matchId)));
  if (kind === "gsl") return data.flatMap((g) => [...g.slots.opening, g.slots.winners, g.slots.elimination, g.slots.decider].filter(Boolean).map((x) => x.matchId));
  if (kind === "gauntlet") return data.steps.map((x) => x.matchId);
  return [...(data.sections || []).flatMap((sec) => sec.columns.flatMap((c) => c.matches.map((x) => x.matchId))), ...(data.third || []).map((x) => x.matchId)];
}

// tous les matchs du tournoi, du plus récent au plus ancien, et ceux qu'aucune vue n'affiche
export function matchCoverage(t, shown) {
  const ids = new Set(shown);
  const all = sortTournamentMatches(t.matches || [], t.date).reverse().map((m) => matchCardData(t, m));
  return { all, unclassified: all.filter((c) => !ids.has(c.matchId)) };
}

// tournoi sans phases réglées : vues poules / suisse / arbre d'après les étiquettes
export const legacyCoverage = (t, { groups, swiss, bracket }) => matchCoverage(t, [
  ...shownMatchIds("groups", groups), ...shownMatchIds("swiss", swiss), ...shownMatchIds("bracket", bracket),
]);

const teamsIn = (matches) => {
  const ids = new Set();
  matches.forEach((m) => [m.teamAId, m.teamBId].forEach((id) => id && ids.add(id)));
  return ids;
};

// { phases: [{ index, phase, heading, detail, kind, data, matchCount }], orphans: { groups, swiss, bracket },
//   all: tous les matchs (cases, du plus récent), unclassified: matchs affichés par aucune vue }
export function buildPhaseViews(t, players = []) {
  const { phases, byPhase, orphans, lostMatches } = splitMatchesByPhase(t);
  const views = phases.map((phase, index) => {
    const matches = byPhase[index];
    const scoped = { ...t, matches };
    const nextTeams = teamsIn(byPhase.slice(index + 1).flat());
    const base = { index, phase, heading: phaseHeading(phase, index), detail: phaseDetail(phase), matchCount: matches.length };
    if (phase.type === "groups" && phase.mode === "gsl") {
      return { ...base, kind: "gsl", data: matches.length ? buildGslGroups(scoped, players, { qualifiers: phase.qualifiers ?? 2, nextTeams }) : [] };
    }
    if (phase.type === "groups") {
      return { ...base, kind: "groups", data: buildGroupStandings(scoped, players, { scoped: true, qualifiers: phase.qualifiers, nextTeams }) };
    }
    if (phase.type === "swiss") return { ...base, kind: "swiss", data: buildSwissStandings(scoped, players, { scoped: true, phase }) };
    if (phase.elimination === "gauntlet") return { ...base, kind: "gauntlet", data: buildGauntlet(scoped) };
    // vainqueur de la phase : celui de sa finale, sauf pour la dernière phase d'un tournoi terminé
    const last = index === phases.length - 1;
    return { ...base, kind: "bracket", data: buildBracket(scoped, phase.elimination, { phaseWinner: !(last && t.finished) }) };
  });
  const of = (type) => orphans.filter((m) => labelType(m.label) === type);
  const orphanT = (type) => ({ ...t, matches: of(type) });
  const orphanViews = {
    groups: of("groups").length ? buildGroupStandings(orphanT("groups"), players) : [],
    swiss: of("swiss").length ? buildSwissStandings(orphanT("swiss"), players) : null,
    bracket: of("bracket").length ? buildBracket(orphanT("bracket")) : { count: 0 },
  };
  const shown = [
    ...views.flatMap((v) => shownMatchIds(v.kind, v.data)),
    ...shownMatchIds("groups", orphanViews.groups), ...shownMatchIds("swiss", orphanViews.swiss), ...shownMatchIds("bracket", orphanViews.bracket),
  ];
  // matchs d'une phase supprimée : jamais affichés par une vue, donc « non classés »
  return { phases: views, orphans: orphanViews, lostCount: lostMatches.length, ...matchCoverage(t, shown) };
}
