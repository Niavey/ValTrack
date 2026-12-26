import { num, computeMatchDerived } from "./stats.js";
import { isPlayedMap, resolveLineups, computeParticipation } from "./participation.js";
import { canonicalAgent } from "./valorant.js";
import { validateMatch } from "./matchValidation.js";
import { IGL_UNKNOWN } from "./igl.js";

// Formulaire de match : tout ce qui se calcule à partir de l'état du formulaire, sans React.
//   form = { id, label, date, order, teamA, teamB, winnerTeamId, outcome ("" | "draw" | "forfeit"), startersA, startersB, mapScores (compos
//            compactes), bans, unplayedDecider, igl: { A, B }, rows: { playerId: { champ: valeur } },
//            applyToStats, alreadyApplied }

const filledValue = (v) => v !== "" && v !== undefined && v !== null;
const hasAnyValue = (vals) => Object.values(vals || {}).some(filledValue);

// Compos résolues, joueurs concernés et participation (maps / rounds par joueur)
export function deriveMatchForm(form) {
  const { teamA, teamB, mapScores, startersA, startersB } = form;
  const resolvedMaps = resolveLineups(mapScores, startersA, startersB);
  const playedResolved = resolvedMaps.filter(isPlayedMap);
  const lineupMaps = playedResolved.length ? playedResolved : [{ lineupA: startersA, lineupB: startersB }];
  const rosterIds = Array.from(new Set([...lineupMaps.flatMap((m) => m.lineupA), ...lineupMaps.flatMap((m) => m.lineupB)]));
  const participation = computeParticipation({ mapScores: resolvedMaps, stats: {} }, teamA, teamB);
  const totalMaps = mapScores.filter((m) => filledValue(m.a) || filledValue(m.b)).length;
  const totalRounds = mapScores.reduce((sum, m) => sum + num(m.a) + num(m.b), 0);
  return { resolvedMaps, playedMaps: playedResolved, rosterIds, participation, totalMaps, totalRounds };
}

// Agents préremplis (copiés ou « habituels ») pas encore vérifiés, sur les maps jouées
export function countPrefilled(maps) {
  return maps.reduce((n, m) => n + [...(m.lineupA || []), ...(m.lineupB || [])].filter((id) => m._prefilled?.[id] && m.agents?.[id]).length, 0);
}

// Avancement de chaque étape, pour les pastilles du formulaire
export function matchFormProgress(form, derived = deriveMatchForm(form)) {
  const { teamA, teamB, rows, igl } = form;
  const { playedMaps, rosterIds } = derived;
  const agentSlots = playedMaps.reduce((n, m) => n + m.lineupA.length + m.lineupB.length, 0);
  const agentsFilled = playedMaps.reduce((n, m) => n + [...m.lineupA, ...m.lineupB].filter((id) => canonicalAgent(m.agents?.[id])).length, 0);
  const withStats = rosterIds.filter((id) => hasAnyValue(rows[id])).length;
  const prefilled = countPrefilled(playedMaps);
  return {
    match: {
      done: Boolean(form.label.trim() && teamA && teamB && teamA.id !== teamB.id && form.startersA.length === 5 && form.startersB.length === 5),
      igl: Boolean((igl.A || teamA?.iglId) && (igl.B || teamB?.iglId)),
    },
    maps: { done: playedMaps.length > 0 && playedMaps.every((m) => m.map), count: playedMaps.length, named: playedMaps.filter((m) => m.map).length },
    lineups: { done: agentSlots > 0 && agentsFilled === agentSlots, filled: agentsFilled, total: agentSlots, prefilled },
    stats: { done: rosterIds.length > 0 && withStats === rosterIds.length, filled: withStats, total: rosterIds.length },
  };
}

// Construit le match à enregistrer.
// Renvoie { errors: [], warnings: [], match } — match vaut null s'il y a des erreurs.
export function buildMatchPayload(form, derived = deriveMatchForm(form)) {
  const { id, label, phaseId = null, date = "", order = null, teamA, teamB, winnerTeamId, outcome = "", mapScores, bans, unplayedDecider, igl, rows, applyToStats, alreadyApplied } = form;
  const { resolvedMaps, rosterIds, participation, totalMaps, totalRounds, playedMaps } = derived;
  const errors = [];
  // forfait avant le match : ni maps jouées ni stats
  const walkover = outcome === "forfeit" && playedMaps.length === 0;
  const winner = outcome === "draw" ? null : winnerTeamId || null;
  if (!label.trim()) errors.push("Ajoute une étiquette (étape Match).");
  // validation centrale : erreurs bloquantes, avertissements à confirmer
  const check = validateMatch(
    { teamAId: teamA?.id || "", teamBId: teamB?.id || "", winnerTeamId: winner, outcome, mapScores: resolvedMaps, igl, bans: bans.filter((b) => b.map), stats: rows },
    { teamA, teamB },
  );
  errors.push(...check.errors);
  const prefilled = countPrefilled(resolvedMaps.filter(isPlayedMap));
  if (prefilled) check.warnings.push(`${prefilled} agent${prefilled > 1 ? "s" : ""} prérempli${prefilled > 1 ? "s" : ""} (copie de la map précédente ou agent habituel) pas encore vérifié${prefilled > 1 ? "s" : ""}.`);

  const stats = {};
  Object.entries(rows).forEach(([playerId, vals]) => {
    // un joueur retiré de toutes les compos ne garde pas de stats sur ce match
    if (walkover || !rosterIds.includes(playerId) || !hasAnyValue(vals)) return;
    const played = participation.get(playerId);
    stats[playerId] = computeMatchDerived({
      ...vals,
      maps: played ? played.maps : totalMaps,
      round: played ? played.rounds : totalRounds,
    });
  });
  if (errors.length === 0 && !walkover && Object.keys(stats).length === 0) errors.push("Aucune stat saisie (étape Stats).");
  if (errors.length) return { errors, warnings: check.warnings, match: null };

  const cleanBans = bans.filter((b) => b.map).map((b) => ({ side: b.side === "B" ? "B" : "A", map: b.map }));
  // la decider non jouée n'a de sens que si aucune map jouée n'est marquée decider
  const decider = unplayedDecider && !mapScores.some((mm) => isPlayedMap(mm) && mm.pick === "decider") ? unplayedDecider : "";
  // « IGL inconnu » est gardé tel quel : il empêche l'IGL du tournoi de s'appliquer
  const keepIgl = (v, team) => v && (v === IGL_UNKNOWN || team?.playerIds.includes(v));
  const iglOut = { ...(keepIgl(igl.A, teamA) ? { A: igl.A } : {}), ...(keepIgl(igl.B, teamB) ? { B: igl.B } : {}) };

  // chaque map jouée enregistre sa compo exacte ; une map sans score n'en a pas
  const savedMapScores = resolvedMaps.map(({ _prefilled, ...m }) => {
    if (!isPlayedMap(m)) {
      const { lineupA: _a, lineupB: _b, agents: _ag, pick: _p, ...rest } = m;
      return rest;
    }
    // agents : nom officiel, et seulement pour les joueurs présents sur la map
    const present = new Set([...m.lineupA, ...m.lineupB]);
    const agents = Object.fromEntries(Object.entries(m.agents || {})
      .map(([pid, a]) => [pid, canonicalAgent(a)])
      .filter(([pid, a]) => a && present.has(pid)));
    const { agents: _old, ...rest } = m;
    return Object.keys(agents).length ? { ...rest, agents } : rest;
  }).map((m, i) => {
    const { veto: _v, ...rest } = m;
    if (i !== 0) return rest;
    const { igl: _oldIgl, ...base } = rest;
    return {
      ...base,
      ...(cleanBans.length || decider ? { veto: { bans: cleanBans, ...(decider ? { decider } : {}) } } : {}),
      ...(Object.keys(iglOut).length ? { igl: iglOut } : {}),
    };
  });

  return {
    errors: [],
    warnings: check.warnings,
    match: {
      id,
      label: label.trim(), phaseId: phaseId || null, date: date || "", order: Number.isFinite(order) ? order : null, teamAId: teamA.id, teamBId: teamB.id, winnerTeamId: winner, outcome: outcome || "",
      mapScores: savedMapScores, stats,
      appliedToStats: alreadyApplied ? true : applyToStats,
    },
  };
}
