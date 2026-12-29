import { chronologicalMatches, orgKeyOf } from "./elo.js";
import { computeParticipation } from "./participation.js";
import { FILTER_TYPES } from "./filters.js";

// Période d'analyse des pages Équipe, Joueur, Agents et Maps.
// Une période ne fait que choisir des MATCHS : les stats sont recalculées sur ces matchs,
// mais l'Elo reste toujours celui calculé sur tout l'historique (on n'en montre qu'une partie).
//
// Valeur (texte, pour un <select>) :
//   "all"                tout l'historique
//   "year:2025"          matchs joués en 2025 (date du match, sinon du tournoi)
//   "type:Masters"       matchs des tournois de ce type
//   "tournament:<id>"    un tournoi
//   "last:10"            les 10 derniers matchs de l'équipe ou du joueur
//   "roster"             équipe : depuis l'arrivée du dernier joueur du roster actuel
export const ALL_PERIOD = "all";

export function parsePeriod(value) {
  const [kind, ...rest] = String(value || ALL_PERIOD).split(":");
  const arg = rest.join(":");
  if (kind === "last") return { kind, n: Math.max(1, Number(arg) || 10) };
  if (["year", "type", "tournament"].includes(kind) && arg) return { kind, value: arg };
  if (kind === "roster") return { kind };
  return { kind: "all" };
}

export const matchDate = (t, m) => m.date || t.date || "";

// Matchs concernés (dans l'ordre réel) : ceux d'une organisation, d'un joueur, ou tous
function entityMatches(tournaments, { teamKey = null, playerId = null } = {}) {
  return chronologicalMatches(tournaments).filter(({ t, m }) => {
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    if (teamKey) return (teamA && orgKeyOf(teamA) === teamKey) || (teamB && orgKeyOf(teamB) === teamKey);
    // playerId : un joueur, ou plusieurs (comparateur : matchs de l'un OU de l'autre)
    if (playerId) {
      const participation = computeParticipation(m, teamA, teamB);
      return (Array.isArray(playerId) ? playerId : [playerId]).some((id) => Boolean(participation.get(id)?.side));
    }
    return true;
  });
}

// Identifiants des matchs de la période ; null = tout l'historique (aucune restriction)
export function periodMatchIds(tournaments, value, { teamKey = null, playerId = null, rosterSince = "" } = {}) {
  const p = parsePeriod(value);
  if (p.kind === "all") return null;
  let list = entityMatches(tournaments, { teamKey, playerId });
  if (p.kind === "year") list = list.filter(({ t, m }) => matchDate(t, m).startsWith(p.value));
  if (p.kind === "type") list = list.filter(({ t }) => (t.type || "Autre") === p.value);
  if (p.kind === "tournament") list = list.filter(({ t }) => t.id === p.value);
  if (p.kind === "roster") list = rosterSince ? list.filter(({ t, m }) => matchDate(t, m) >= rosterSince) : list;
  if (p.kind === "last") list = list.slice(-p.n);
  return new Set(list.map(({ m }) => m.id));
}

// Tournois réduits aux matchs de la période (les équipes et le reste sont gardés)
export function restrictTournaments(tournaments, ids) {
  if (!ids) return tournaments;
  return tournaments
    .map((t) => ({ ...t, matches: (t.matches || []).filter((m) => ids.has(m.id)) }))
    .filter((t) => t.matches.length);
}

// Choix proposés : seulement les années, types et tournois où l'équipe ou le joueur a joué
export function periodOptions(tournaments, { teamKey = null, playerId = null, allowLast = false, allowRoster = false } = {}) {
  const list = entityMatches(tournaments, { teamKey, playerId });
  const years = new Set(), types = new Set(), tours = new Map();
  list.forEach(({ t, m }) => {
    const y = matchDate(t, m).slice(0, 4);
    if (/^\d{4}$/.test(y)) years.add(y);
    types.add(t.type || "Autre");
    tours.set(t.id, t.name);
  });
  const opts = [{ value: ALL_PERIOD, label: "Tout l'historique" }];
  if (allowRoster) opts.push({ value: "roster", label: "Roster actuel" });
  if (allowLast) [10, 20].filter((n) => list.length > n).forEach((n) => opts.push({ value: `last:${n}`, label: `${n} derniers matchs` }));
  [...years].sort((a, b) => b.localeCompare(a)).forEach((y) => opts.push({ value: `year:${y}`, label: y, group: "Année" }));
  const typeOrder = (x) => { const i = FILTER_TYPES.indexOf(x); return i === -1 ? 99 : i; };
  [...types].sort((a, b) => typeOrder(a) - typeOrder(b) || a.localeCompare(b)).forEach((ty) => opts.push({ value: `type:${ty}`, label: ty, group: "Type de tournoi" }));
  [...tours].reverse().forEach(([id, name]) => opts.push({ value: `tournament:${id}`, label: name, group: "Tournoi" }));
  return opts;
}

// Roster actuel : date d'arrivée du dernier titulaire arrivé (lignes « active » de la page équipe)
export function rosterSinceDate(activeRows = []) {
  return activeRows.filter((r) => !r.substitute && r.since).reduce((d, r) => (r.since > d ? r.since : d), "");
}

// Historique Elo (équipe ou joueur) limité à la période : ses matchs, et les trophées des
// tournois où elle compte au moins un match. Les valeurs d'Elo restent celles de tout l'historique.
export function historyInPeriod(history = [], ids) {
  if (!ids) return history;
  const tours = new Set(history.filter((h) => h.type === "match" && ids.has(h.matchId)).map((h) => h.tournamentId));
  return history.filter((h) => (h.type === "match" ? ids.has(h.matchId) : tours.has(h.tournamentId)));
}

