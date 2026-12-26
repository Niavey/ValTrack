import { num } from "./stats.js";
import { isPlayedMap } from "./participation.js";
import { matchWinnerTeamId, isDraw, isWalkover, isForfeit } from "./elo.js";
import { sortTournamentMatches } from "./matchOrder.js";

// Phase finale (bracket) d'un tournoi, déduite de l'étiquette des matchs :
//   « Quart de finale 2 », « Demi-finale 1 », « Finale », « Petite finale »,
//   « Upper — Demi-finale », « Lower round 2 », « Grande finale »…
// Rien n'est stocké : renommer un match suffit à le placer ailleurs dans l'arbre.

// étapes de l'arbre, dans l'ordre (round = tour numéroté, surtout dans le bas de tableau)
export const STAGES = {
  r16: { order: 1, label: "Huitièmes de finale", one: "Huitième de finale" },
  qf: { order: 2, label: "Quarts de finale", one: "Quart de finale" },
  sf: { order: 3, label: "Demi-finales", one: "Demi-finale" },
  final: { order: 4, label: "Finale", one: "Finale" },
};

const normalize = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[_—–-]+/g, " ").replace(/\s+/g, " ").trim();

// { stage: "group" | "r16" | "qf" | "sf" | "final" | "third" | "round", side: "upper" | "lower" | null,
//   grand: true pour la grande finale, round: n° de tour (stage "round"), index: n° du match }
export function parseStage(label) {
  const s = normalize(label);
  const last = s.match(/(\d+)\s*$/);
  const index = last ? Number(last[1]) : null;
  const side = /\b(lower|losers?|lb|bas de tableau|tableau perdant|perdants?)\b/.test(s) ? "lower"
    : /\b(upper|winners?|ub|haut de tableau|tableau gagnant|gagnants?)\b/.test(s) ? "upper" : null;
  const base = { side, grand: false, round: null, index };
  if (/petite finale|\b3e place|\b3eme place|troisieme place|3rd place|third place|\bbronze\b/.test(s)) return { ...base, stage: "third" };
  if (/grande? finale|grand final/.test(s)) return { ...base, stage: "final", grand: true };
  if (/huitieme|\b8e de finale|\b8emes? de finale|round of 16|\br16\b|1\/8/.test(s)) return { ...base, stage: "r16" };
  if (/quart|quarter|\bqf\d*\b|1\/4/.test(s)) return { ...base, stage: "qf" };
  if (/demi|semi|\bsf\d*\b|1\/2/.test(s)) return { ...base, stage: "sf" };
  if (/\bfinale?s?\b/.test(s)) return { ...base, stage: "final" };
  // tour numéroté d'un tableau (« Lower round 2 », « UB R1 », « Tour 3 » en bas de tableau)
  const round = s.match(/\b(?:round|tour|r)\s?(\d+)\b/);
  if (side && round) return { ...base, stage: "round", round: Number(round[1]), index: null };
  return { ...base, stage: "group" };
}

export function stageLabel(p) {
  if (!p || p.stage === "group") return "Phase de groupes";
  if (p.stage === "third") return "Match pour la 3e place";
  const sideLabel = p.side === "lower" ? "Bas de tableau" : p.side === "upper" ? "Haut de tableau" : "";
  const name = p.grand ? "Grande finale" : p.stage === "round" ? `Tour ${p.round}` : STAGES[p.stage].one;
  return sideLabel && !p.grand ? `${sideLabel} · ${name}` : name;
}

function matchBox(t, m) {
  const teamA = t.teams.find((x) => x.id === m.teamAId);
  const teamB = t.teams.find((x) => x.id === m.teamBId);
  let a = 0, b = 0;
  (m.mapScores || []).filter(isPlayedMap).forEach((map) => { if (num(map.a) > num(map.b)) a += 1; else b += 1; });
  const winnerId = matchWinnerTeamId(m);
  const walkover = isWalkover(m);
  const side = (team, score, id) => ({ id: team?.id || null, name: team?.name || "?", score: walkover ? (winnerId === id ? "V" : "FF") : score, winner: Boolean(winnerId) && winnerId === id });
  return {
    matchId: m.id, label: m.label, date: m.date || t.date || "",
    teamA: side(teamA, a, m.teamAId), teamB: side(teamB, b, m.teamBId),
    outcome: isDraw(m) ? "draw" : walkover ? "walkover" : isForfeit(m) ? "abandon" : null,
  };
}

// Arbre d'un tournoi :
//   upper : colonnes du tableau principal (ou haut de tableau), de gauche à droite
//   lower : colonnes du bas de tableau (double élimination), vide sinon
//   grandFinal : colonne de la grande finale quand il y a un bas de tableau (sinon la finale
//                est la dernière colonne de upper)
//   third : matchs pour la 3e place ; champion : vainqueur du tournoi s'il est terminé
export function buildBracket(t) {
  const columns = { upper: new Map(), lower: new Map() };
  const third = [];
  const grand = [];
  sortTournamentMatches(t.matches || [], t.date).forEach((m) => {
    const p = parseStage(m.label);
    if (p.stage === "group") return;
    const box = { ...matchBox(t, m), index: p.index };
    if (p.stage === "third") { third.push(box); return; }
    if (p.grand) { grand.push(box); return; }
    const side = p.side === "lower" ? "lower" : "upper";
    // tour numéroté : avant les étapes nommées (huitièmes = 1)
    const key = p.stage === "round" ? `round${p.round}` : p.stage;
    const order = p.stage === "round" ? p.round / 100 : STAGES[p.stage].order;
    if (!columns[side].has(key)) columns[side].set(key, { key, order, title: p.stage === "round" ? `Tour ${p.round}` : STAGES[p.stage].label, matches: [] });
    columns[side].get(key).matches.push(box);
  });
  const sorted = (map) => [...map.values()].sort((a, b) => a.order - b.order).map((c) => ({
    ...c, matches: [...c.matches].sort((a, b) => (a.index ?? 999) - (b.index ?? 999)),
  }));
  const upper = sorted(columns.upper);
  const lower = sorted(columns.lower);
  // une « Grande finale » sans bas de tableau est la finale du tableau principal
  let grandFinal = null;
  if (grand.length && lower.length) grandFinal = { key: "grand", title: "Grande finale", matches: grand };
  else if (grand.length) {
    const final = upper.find((c) => c.key === "final");
    if (final) final.matches.push(...grand);
    else upper.push({ key: "final", order: STAGES.final.order, title: "Finale", matches: grand });
  }
  const champion = t.finished ? t.teams.find((x) => x.id === t.winnerTeamId)?.name || null : null;
  const count = upper.reduce((s, c) => s + c.matches.length, 0) + lower.reduce((s, c) => s + c.matches.length, 0) + (grandFinal ? grand.length : 0) + third.length;
  return { upper, lower, grandFinal, third, champion, count };
}
