import { num } from "./stats.js";
import { coherenceIssues } from "./matchRules.js";

// Règles partagées avec la page Qualité : un joueur dans les deux équipes bloque
// l'enregistrement ; le reste (score inhabituel, map bannie puis jouée, agent en double…)
// demande une confirmation.
const COHERENCE_MESSAGES = {
  playerBothSides: (d) => `Compo : ${d}.`,
  impossibleScore: (d) => `Score de map impossible au Valorant : ${d}.`,
  bannedPlayed: (d) => `Veto : ${d}.`,
  duplicateMap: (d) => `Maps : ${d}.`,
  duplicateAgent: (d) => `Agents : ${d.replace(/^agent en double/, "même agent deux fois")}.`,
  statOutOfRange: (d) => `Stats hors limites : ${d}.`,
};
const BLOCKING = new Set(["playerBothSides"]);

const filled = (v) => v !== "" && v !== undefined && v !== null;

// Vérifie un match AVANT enregistrement.
//   errors   : bloquent l'enregistrement (données incohérentes)
//   warnings : demandent une confirmation (cas rares mais possibles)
// match : { teamAId, teamBId, winnerTeamId, mapScores (compos résolues), igl: { A, B }, bans?, stats? }
export function validateMatch(match, { teamA = null, teamB = null } = {}) {
  const errors = [];
  const warnings = [];
  const nameA = teamA?.name || "l'équipe A";
  const nameB = teamB?.name || "l'équipe B";

  if (!match.teamAId || !match.teamBId) errors.push("Choisis les deux équipes.");
  else if (match.teamAId === match.teamBId) errors.push("L'équipe A et l'équipe B sont identiques.");

  let winsA = 0, winsB = 0;
  const played = [];
  (match.mapScores || []).forEach((m, i) => {
    const label = `Map ${i + 1}${m.map ? ` (${m.map})` : ""}`;
    const hasA = filled(m.a), hasB = filled(m.b);
    if (!hasA && !hasB) return; // map vide : ignorée
    if (hasA !== hasB) { errors.push(`${label} : un seul des deux scores est rempli.`); return; }
    const a = num(m.a), b = num(m.b);
    if (a < 0 || b < 0) { errors.push(`${label} : score négatif.`); return; }
    if (a === b) { errors.push(`${label} : égalité ${a}-${b}, une map a forcément un vainqueur.`); return; }
    played.push(m);
    if (a > b) winsA += 1; else winsB += 1;
    // 5 contre 5 attendu ; un autre effectif est possible (abandon, erreur) mais doit être voulu
    const sizeA = (m.lineupA || []).length, sizeB = (m.lineupB || []).length;
    if (teamA && teamB && (sizeA !== 5 || sizeB !== 5)) {
      warnings.push(`${label} : ${sizeA} joueur${sizeA > 1 ? "s" : ""} pour ${nameA} et ${sizeB} pour ${nameB} (5 contre 5 attendu).`);
    }
  });

  if (match.winnerTeamId && played.length && winsA !== winsB) {
    const scoreWinner = winsA > winsB ? match.teamAId : match.teamBId;
    if (match.winnerTeamId !== scoreWinner) {
      errors.push(`Le vainqueur choisi contredit le score des maps (${winsA}-${winsB}).`);
    }
  }
  if (match.winnerTeamId && played.length && winsA === winsB) {
    warnings.push(`Score des maps à égalité (${winsA}-${winsB}) : le vainqueur choisi à la main sera retenu.`);
  }

  // l'IGL doit avoir joué au moins une map du match
  [["A", "lineupA", nameA], ["B", "lineupB", nameB]].forEach(([side, key, name]) => {
    const igl = match.igl?.[side];
    if (!igl || igl === "unknown" || !played.length) return;
    if (!played.some((m) => (m[key] || []).includes(igl))) errors.push(`L'IGL choisi pour ${name} n'a joué aucune map de ce match.`);
  });

  coherenceIssues({ played, bans: match.bans || [], stats: match.stats || {} }).forEach((i) => {
    const message = (COHERENCE_MESSAGES[i.kind] || ((d) => d))(i.detail);
    (BLOCKING.has(i.kind) ? errors : warnings).push(message);
  });

  return { errors, warnings, ok: errors.length === 0 };
}
