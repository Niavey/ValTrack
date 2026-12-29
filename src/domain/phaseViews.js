// Contenu de l'onglet Phases d'un tournoi aux phases réglées : un tableau par phase, calculé sur
// ses seuls matchs (poules, groupes GSL, suisse, arbre, gauntlet), puis les matchs rattachés à
// aucune phase, rangés d'après leur étiquette.

import { splitMatchesByPhase, phaseHeading, phaseDetail, labelType, hasConfiguredPhases, phaseName, phaseTitle } from "./phases.js";
import { buildGroupStandings, groupOf } from "./groups.js";
import { buildSwissStandings } from "./swiss.js";
import { buildBracket, parseStage } from "./bracket.js";
import { buildGslGroups } from "./gsl.js";
import { buildGauntlet } from "./gauntlet.js";
import { matchCardData } from "./matchCard.js";
import { checkMatches, checkRoundRobin, checkSwiss, checkBracket, checkGauntlet } from "./formatChecks.js";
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
    // issues : avertissements du contrôle des formats (les groupes GSL ont les leurs, par groupe)
    if (phase.type === "groups" && phase.mode === "gsl") {
      const data = matches.length ? buildGslGroups(scoped, players, { qualifiers: phase.qualifiers ?? 2, nextTeams }) : [];
      return { ...base, kind: "gsl", data, issues: [], issueCount: data.reduce((n, g) => n + g.issues.length, 0) };
    }
    if (phase.type === "groups") {
      const { issues, progress } = checkRoundRobin(t, phase, matches);
      const data = buildGroupStandings(scoped, players, { scoped: true, qualifiers: phase.qualifiers, nextTeams })
        .map((g) => ({ ...g, progress: progress.get(g.pool) || null }));
      return { ...base, kind: "groups", data, issues, issueCount: issues.length };
    }
    if (phase.type === "swiss") {
      const issues = checkSwiss(t, phase, matches);
      return { ...base, kind: "swiss", data: buildSwissStandings(scoped, players, { scoped: true, phase }), issues, issueCount: issues.length };
    }
    if (phase.elimination === "gauntlet") {
      const data = buildGauntlet(scoped);
      const issues = checkGauntlet(t, data, matches);
      return { ...base, kind: "gauntlet", data, issues, issueCount: issues.length };
    }
    // vainqueur de la phase : celui de sa finale, sauf pour la dernière phase d'un tournoi terminé
    const last = index === phases.length - 1;
    const data = buildBracket(scoped, phase.elimination, { phaseWinner: !(last && t.finished) });
    const issues = checkBracket(t, phase, matches, data);
    return { ...base, kind: "bracket", data, issues, issueCount: issues.length };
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
  return { phases: views, orphans: orphanViews, lostCount: lostMatches.length, matchIssues: checkMatches(t), ...matchCoverage(t, shown) };
}

// l'onglet Phases a-t-il quelque chose à montrer ? (lecture des étiquettes, sans rien calculer)
// mêmes règles que les vues : phases réglées, sinon un match de poule, de suisse ou d'élimination
export function hasPhasesContent(t) {
  if (hasConfiguredPhases(t)) return true;
  return (t.matches || []).some((m) => {
    // tout ce qui n'est pas une poule va dans l'arbre ou la phase suisse ; une poule doit être reconnue
    return parseStage(m.label).stage !== "group" || groupOf(m.label) !== null;
  });
}

// puces de navigation de l'onglet Phases, la plus récente d'abord :
//   [{ key, label, detail, matchCount, issueCount }]
// phases réglées : une par phase (clé = identifiant, sinon position) ; sinon phase finale / poules / suisse
export function phaseChoices(views, legacy = null) {
  if (views) {
    return [...views.phases].reverse().map((v) => ({
      key: v.phase.id || `n${v.index}`, label: phaseName(v.phase, v.index), detail: phaseTitle(v.phase),
      matchCount: v.matchCount, issueCount: v.issueCount || 0,
    }));
  }
  const { bracket, groups, swiss } = legacy;
  return [
    bracket.count > 0 && { key: "bracket", label: "Phase finale", detail: "Élimination", matchCount: bracket.count, issueCount: 0 },
    groups.length > 0 && { key: "groups", label: "Poules", detail: groups.length > 1 ? `${groups.length} poules` : "Poule unique", matchCount: groups.reduce((n, g) => n + g.matches, 0), issueCount: 0 },
    swiss && { key: "swiss", label: "Phase suisse", detail: `${swiss.wins}-${swiss.losses}`, matchCount: swiss.matches || 0, issueCount: 0 },
  ].filter(Boolean);
}

// puce affichée : celle choisie si elle existe encore (« all » = toutes), sinon la plus récente
// qui a des matchs, sinon la plus récente
export function pickPhaseChoice(choices, stored) {
  if (stored === "all" || choices.some((c) => c.key === stored)) return stored;
  return (choices.find((c) => c.matchCount > 0) || choices[0])?.key || "all";
}

// ---------- stats par phase (onglets Joueurs, Équipes, Agents, Maps, Records d'un tournoi) ----------
// périmètres possibles, la phase la plus récente d'abord : [{ key, label, detail, matchIds, matchCount }]
// phases réglées : rangement de l'onglet Phases (identifiant de phase, sinon étiquette) ; sinon d'après
// les étiquettes (phase finale, poules, phase suisse). Les matchs non classés ne sont dans aucune phase.
export function phaseScopes(t) {
  const ids = (list) => new Set(list.map((m) => m.id));
  if (hasConfiguredPhases(t)) {
    const { phases, byPhase } = splitMatchesByPhase(t);
    return phases.map((phase, index) => ({
      key: phase.id || `n${index}`, label: phaseName(phase, index), detail: phaseTitle(phase),
      matchIds: ids(byPhase[index]), matchCount: byPhase[index].length,
    })).filter((s) => s.matchCount > 0).reverse();
  }
  const of = (type) => (t.matches || []).filter((m) => labelType(m.label) === type);
  return [
    { key: "bracket", label: "Phase finale", detail: "Élimination", list: of("bracket") },
    { key: "groups", label: "Poules", detail: "Groupes", list: of("groups") },
    { key: "swiss", label: "Phase suisse", detail: "Suisse", list: of("swiss") },
  ].filter((s) => s.list.length).map(({ list, ...s }) => ({ ...s, matchIds: ids(list), matchCount: list.length }));
}

// tournoi réduit aux matchs d'un périmètre (« all » ou inconnu : tout le tournoi) ; le vainqueur du
// tournoi n'a pas de sens pour une phase seule
export function scopeTournament(t, scopes, key) {
  const scope = key && key !== "all" ? scopes.find((s) => s.key === key) : null;
  if (!scope) return t;
  return { ...t, winnerTeamId: null, winnerTeamIds: [], matches: (t.matches || []).filter((m) => scope.matchIds.has(m.id)) };
}
