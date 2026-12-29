// Scouting : trouver des profils selon un rôle et des contraintes, chaque stat située en
// percentile par rapport aux joueurs du même rôle, et la progression d'une saison à l'autre.
import { num, computeDerived, normPct, isFreeAgent, currentTeam } from "./stats.js";
import { computeRole } from "./agents.js";
import { chronologicalMatches } from "./elo.js";
import { computeParticipation } from "./participation.js";
import { tournamentSeasonMap, eloSnapshotOptions } from "./eloHistory.js";

const hasValue = (v) => v !== "" && v !== undefined && v !== null;

// stats évaluées (better = "high" : plus haut = mieux)
export const SCOUT_METRICS = [
  { key: "rating", label: "Rating", decimals: 2 },
  { key: "acs", label: "ACS", decimals: 0 },
  { key: "kd", label: "K/D", decimals: 2 },
  { key: "kast", label: "KAST", decimals: 0, suffix: " %" },
  { key: "fkPerMatch", label: "FK / match", decimals: 1 },
  { key: "fkDiffPerMatch", label: "FK diff / match", decimals: 1 },
  { key: "clutchPct", label: "Clutch %", decimals: 0, suffix: " %" },
];

// valeurs d'un joueur à partir de ses stats (totaux du périmètre)
export function scoutValues(stats) {
  const s = computeDerived(stats || {});
  const matches = num(s.match);
  const known = (count) => num(stats?.[count]) > 0 || !hasValue(stats?.[count]); // anciens totaux sans compteur
  return {
    matches,
    rating: matches && hasValue(s.rating) && known("_ratingCount") ? num(s.rating) : null,
    acs: matches && hasValue(s.acs) && known("_acsCount") ? num(s.acs) : null,
    kd: num(s.death) > 0 ? s.kd : null,
    kast: matches && hasValue(s.kast) && known("_kastCount") ? normPct(s.kast) : null,
    fkPerMatch: matches ? num(s.fk) / matches : null,
    fkDiffPerMatch: matches ? (num(s.fk) - num(s.fd)) / matches : null,
    clutchPct: num(s.clutchAttempt) > 0 ? num(s.clutchPct) : null,
  };
}

// percentile d'une valeur dans un groupe : part des valeurs inférieures (égalités pour moitié), 0–100
export function percentile(value, group) {
  const list = group.filter((v) => v !== null && v !== undefined);
  if (value === null || value === undefined || list.length < 2) return null;
  const below = list.filter((v) => v < value).length;
  const equal = list.filter((v) => v === value).length - 1; // sans lui-même
  return Math.round(((below + equal / 2) / (list.length - 1)) * 100);
}

// Rating moyen (par match) de chaque joueur pour chaque saison, en un seul passage
export function ratingsBySeason(tournaments) {
  const seasonOf = tournamentSeasonMap(tournaments);
  const order = eloSnapshotOptions(tournaments).seasons.map((s) => s.year); // plus récente d'abord
  const out = new Map(); // playerId → Map(season → { sum, count })
  chronologicalMatches(tournaments).forEach(({ t, m }) => {
    const season = seasonOf.get(t.id);
    if (!season) return;
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    computeParticipation(m, teamA, teamB).forEach((p, id) => {
      const rating = m.stats?.[id]?.rating;
      if (!p.side || !hasValue(rating)) return;
      if (!out.has(id)) out.set(id, new Map());
      const e = out.get(id).get(season) || { sum: 0, count: 0 };
      e.sum += num(rating); e.count += 1;
      out.get(id).set(season, e);
    });
  });
  return { bySeason: out, order };
}

// progression : Rating de la saison en cours (la plus récente) moins celui de la précédente,
// si le joueur a au moins minMatches matchs notés sur chacune
export function seasonProgression(playerId, { bySeason, order }, { minMatches = 3 } = {}) {
  const [current, previous] = order;
  const seasons = bySeason.get(playerId);
  const avg = (s) => { const e = seasons?.get(s); return e && e.count >= minMatches ? e.sum / e.count : null; };
  const a = current ? avg(current) : null, b = previous ? avg(previous) : null;
  return { current, previous, ratingNow: a, ratingBefore: b, delta: a !== null && b !== null ? a - b : null };
}

// Liste du scouting.
// players : joueurs avec stats du périmètre (déjà filtrés par type / année) ; agentPlays : rôles.
// filters : { role ("all" | rôle), nationality ("all" | code), minMatches, freeAgentsOnly }
// Les percentiles sont calculés parmi les joueurs du même rôle ayant le minimum de matchs,
// avant les filtres de nationalité et d'équipe (le groupe de référence ne change pas).
export function scoutPlayers(players, agentPlays, progression, filters = {}) {
  const { role = "all", nationality = "all", minMatches = 10, freeAgentsOnly = false } = filters;
  const playsBy = new Map();
  agentPlays.forEach((p) => { if (!playsBy.has(p.playerId)) playsBy.set(p.playerId, []); playsBy.get(p.playerId).push(p); });
  const base = players.map((p) => ({ player: p, role: computeRole(playsBy.get(p.id) || []).role, values: scoutValues(p.stats) }))
    .filter((x) => x.values.matches >= Math.max(0, num(minMatches)));
  const groups = new Map();
  base.forEach((x) => { const k = x.role || "none"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); });
  return base
    .filter((x) => role === "all" || x.role === role)
    .filter((x) => nationality === "all" || x.player.nationality === nationality)
    .filter((x) => !freeAgentsOnly || isFreeAgent(x.player) || !currentTeam(x.player))
    .map((x) => {
      const group = groups.get(x.role || "none");
      const pct = Object.fromEntries(SCOUT_METRICS.map((m) => [m.key, percentile(x.values[m.key], group.map((g) => g.values[m.key]))]));
      const known = Object.values(pct).filter((v) => v !== null);
      return {
        id: x.player.id, player: x.player, role: x.role, values: x.values, pct,
        score: known.length ? Math.round(known.reduce((s, v) => s + v, 0) / known.length) : null,
        groupSize: group.length,
        progression: progression ? seasonProgression(x.player.id, progression) : null,
      };
    });
}
