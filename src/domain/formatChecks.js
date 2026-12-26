// Contrôle des formats : incohérences entre les matchs saisis et le format de leur phase.
// Ce ne sont que des avertissements (rien n'est bloqué ni modifié) ; chaque fonction renvoie
// une liste de textes à afficher. Les matchs reçus sont ceux de la phase, étiquette sans nom de phase.
import { sortTournamentMatches } from "./matchOrder.js";
import { matchLine } from "./groups.js";
import { parseStage, poolLetter } from "./bracket.js";
import { POOL_LETTERS } from "./phases.js";
import { swissMatches } from "./swiss.js";

const nameOf = (t, id) => t.teams.find((x) => x.id === id)?.name || "?";
const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;
const pairKey = (a, b) => [a, b].sort().join("|");
const loserOf = (m, line) => (line.winner ? (line.winner === m.teamAId ? m.teamBId : m.teamAId) : null);

// tous les matchs du tournoi : même équipe des deux côtés, équipe non inscrite
export function checkMatches(t) {
  const issues = [];
  const ids = new Set(t.teams.map((x) => x.id));
  (t.matches || []).forEach((m) => {
    const label = m.label || "match sans étiquette";
    if (m.teamAId && m.teamAId === m.teamBId) issues.push(`« ${label} » : ${nameOf(t, m.teamAId)} est des deux côtés du match.`);
    [m.teamAId, m.teamBId].forEach((id) => {
      if (id && !ids.has(id)) issues.push(`« ${label} » : une équipe du match n'est plus inscrite au tournoi.`);
    });
  });
  return issues;
}

// poules en round robin (simple ou aller-retour)
//   pools : poules calculées (buildGroupStandings) ; renvoie { issues, progress: Map pool → { played, expected } }
export function checkRoundRobin(t, phase, matches) {
  const issues = [];
  const perPair = phase.mode === "double" ? 2 : 1;
  const poolsOfTeam = new Map();
  const pairs = new Map();
  const byPool = new Map();
  matches.forEach((m) => {
    const pool = poolLetter(m.label);
    if (!byPool.has(pool)) byPool.set(pool, []);
    byPool.get(pool).push(m);
    [m.teamAId, m.teamBId].forEach((id) => {
      if (!id) return;
      if (!poolsOfTeam.has(id)) poolsOfTeam.set(id, new Set());
      poolsOfTeam.get(id).add(pool);
    });
    if (m.teamAId && m.teamBId && m.teamAId !== m.teamBId) {
      const key = `${pool}#${pairKey(m.teamAId, m.teamBId)}`;
      pairs.set(key, { count: (pairs.get(key)?.count || 0) + 1, a: m.teamAId, b: m.teamBId, pool });
    }
  });
  poolsOfTeam.forEach((pools, id) => {
    if (pools.size > 1) issues.push(`${nameOf(t, id)} joue dans plusieurs poules (${[...pools].map((p) => p || "sans lettre").join(", ")}).`);
  });
  pairs.forEach(({ count, a, b }) => {
    if (count > perPair) issues.push(`${nameOf(t, a)} – ${nameOf(t, b)} joué ${count} fois (${perPair === 2 ? "aller-retour : 2 au plus" : "round robin simple : 1 seule fois"}).`);
  });
  [...byPool.keys()].forEach((pool) => {
    const i = POOL_LETTERS.indexOf(pool);
    if (phase.pools > 1 && i >= phase.pools) issues.push(`Poule ${pool} : la phase n'en compte que ${phase.pools} (${POOL_LETTERS.slice(0, phase.pools).join(", ")}).`);
    if (phase.pools > 1 && pool === "") issues.push("Des matchs de poule n'indiquent pas leur poule (« Poule A — J1 »…).");
  });
  const progress = new Map();
  byPool.forEach((list, pool) => {
    const teams = new Set(list.flatMap((m) => [m.teamAId, m.teamBId]).filter(Boolean));
    const n = teams.size;
    const played = list.filter((m) => { const l = matchLine(m); return l.winner || l.draw; }).length;
    progress.set(pool, { played, expected: (n * (n - 1)) / 2 * perPair });
  });
  return { issues, progress };
}

// phase suisse : revanche, équipe qui joue après qualification / élimination, deux matchs dans une ronde
export function checkSwiss(t, phase, matches) {
  const issues = [];
  const scoped = { ...t, matches };
  const wins = new Map(), losses = new Map(), seenPairs = new Map(), inRound = new Map();
  swissMatches(scoped, true).forEach(({ match: m, round }) => {
    const line = matchLine(m);
    const pair = pairKey(m.teamAId, m.teamBId);
    if (seenPairs.has(pair)) issues.push(`Ronde ${round} : ${nameOf(t, m.teamAId)} – ${nameOf(t, m.teamBId)} se sont déjà affrontées (ronde ${seenPairs.get(pair)}).`);
    else seenPairs.set(pair, round);
    [m.teamAId, m.teamBId].forEach((id) => {
      const key = `${round}#${id}`;
      if (inRound.has(key)) issues.push(`Ronde ${round} : ${nameOf(t, id)} joue deux matchs dans la même ronde.`);
      inRound.set(key, true);
      if ((wins.get(id) || 0) >= phase.wins) issues.push(`Ronde ${round} : ${nameOf(t, id)} joue encore alors qu'elle est déjà qualifiée (${plural(phase.wins, "victoire")}).`);
      else if ((losses.get(id) || 0) >= phase.losses) issues.push(`Ronde ${round} : ${nameOf(t, id)} joue encore alors qu'elle est déjà éliminée (${plural(phase.losses, "défaite")}).`);
    });
    if (line.winner) {
      wins.set(line.winner, (wins.get(line.winner) || 0) + 1);
      const loser = loserOf(m, line);
      losses.set(loser, (losses.get(loser) || 0) + 1);
    }
  });
  return [...new Set(issues)];
}

const MAX_PER_ROUND = { r16: 8, qf: 4, sf: 2, final: 1, grand: 2 };
const LIVES = { single: 1, double: 2, triple: 3 };

// élimination : équipe deux fois dans un tour, tour trop rempli, équipe éliminée qui rejoue,
// grande finale en simple élimination
export function checkBracket(t, phase, matches, bracket) {
  const issues = [];
  (bracket?.sections || []).forEach((sec) => {
    sec.columns.forEach((c) => {
      const where = `${sec.title ? `${sec.title} · ` : ""}${c.title}`;
      const seen = new Map();
      c.matches.forEach((box) => [box.teamA.id, box.teamB.id].forEach((id) => { if (id) seen.set(id, (seen.get(id) || 0) + 1); }));
      // grande finale rejouée (bracket reset) : mêmes équipes, normal
      if (c.key !== "grand") seen.forEach((n, id) => { if (n > 1) issues.push(`${where} : ${nameOf(t, id)} apparaît dans ${n} matchs du même tour.`); });
      const max = MAX_PER_ROUND[c.key] ?? null;
      const limit = c.key === "final" && sec.key !== "upper" ? 1 : max;
      if (limit && c.matches.length > limit) issues.push(`${where} : ${c.matches.length} matchs (${limit} au plus).`);
    });
  });
  const stages = matches.map((m) => parseStage(m.label));
  if (phase.elimination === "single" && stages.some((p) => p.grand)) issues.push("Grande finale dans une phase en simple élimination : choisis « Finale », ou passe la phase en double élimination.");
  // vies : défaites avant d'être éliminée (double élimination déduite si un bas de tableau existe)
  const lives = LIVES[phase.elimination] || (stages.some((p) => p.side === "middle") ? 3 : stages.some((p) => p.side === "lower") ? 2 : 1);
  const lost = new Map();
  sortTournamentMatches(matches, t.date).forEach((m) => {
    if (parseStage(m.label).stage === "third") return; // petite finale : entre perdants des demies
    [m.teamAId, m.teamBId].forEach((id) => {
      if ((lost.get(id) || 0) >= lives) issues.push(`« ${m.label} » : ${nameOf(t, id)} rejoue alors qu'elle est éliminée (${lives} défaite${lives > 1 ? "s" : ""}).`);
    });
    const line = matchLine(m);
    const loser = loserOf(m, line);
    if (loser) lost.set(loser, (lost.get(loser) || 0) + 1);
  });
  return [...new Set(issues)];
}

// gauntlet : le vainqueur de chaque match doit jouer le suivant ; numéros en double
export function checkGauntlet(t, gauntlet, matches) {
  const issues = [];
  gauntlet.steps.forEach((s, i) => {
    const prev = gauntlet.steps[i - 1];
    if (prev?.winnerId && ![s.a.id, s.b.id].includes(prev.winnerId)) {
      issues.push(`Match ${s.step} : ${nameOf(t, prev.winnerId)}, vainqueur du match ${prev.step}, ne le joue pas (échelle rompue).`);
    }
  });
  const numbers = new Map();
  matches.forEach((m) => {
    const n = String(m.label || "").match(/(\d+)\s*$/)?.[1];
    if (n) numbers.set(n, (numbers.get(n) || 0) + 1);
  });
  numbers.forEach((count, n) => { if (count > 1) issues.push(`${count} matchs portent le numéro ${n}.`); });
  return issues;
}
