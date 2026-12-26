// Contenu de l'onglet Phases d'un tournoi aux phases réglées : un tableau par phase, calculé sur
// ses seuls matchs (poules, groupes GSL, suisse, arbre, gauntlet), puis les matchs rattachés à
// aucune phase, rangés d'après leur étiquette.
import { splitMatchesByPhase, phaseHeading, phaseDetail, labelType } from "./phases.js";
import { buildGroupStandings } from "./groups.js";
import { buildSwissStandings } from "./swiss.js";
import { buildBracket } from "./bracket.js";
import { buildGslGroups } from "./gsl.js";
import { buildGauntlet } from "./gauntlet.js";

const teamsIn = (matches) => {
  const ids = new Set();
  matches.forEach((m) => [m.teamAId, m.teamBId].forEach((id) => id && ids.add(id)));
  return ids;
};

// { phases: [{ index, phase, heading, detail, kind, data, matchCount }], orphans: { groups, swiss, bracket } }
export function buildPhaseViews(t, players = []) {
  const { phases, byPhase, orphans } = splitMatchesByPhase(t);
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
  return {
    phases: views,
    orphans: {
      groups: of("groups").length ? buildGroupStandings(orphanT("groups"), players) : [],
      swiss: of("swiss").length ? buildSwissStandings(orphanT("swiss"), players) : null,
      bracket: of("bracket").length ? buildBracket(orphanT("bracket")) : { count: 0 },
    },
  };
}
