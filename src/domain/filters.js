import { computeMvpMjCounts } from "./records.js";
import { num, emptyStats, hasStatValue, applyMatchToStats } from "./stats.js";
import { orgKeyOf, chronologicalTournaments } from "./elo.js";

// ---------- classement / records filters ----------
export const FILTER_TYPES = ["Split", "Split T2", "Masters", "Champions"];

export const DEFAULT_DATA_FILTERS = {
  minRounds: "",
  types: { Split: true, "Split T2": true, Masters: true, Champions: true },
  year: "all",
  tournamentId: "all",
  team: "all", // clé d'organisation (orgKeyOf) : suit l'équipe même après un changement de nom
};

export function tournamentYear(tournament) {
  const raw = String(tournament?.date || "").trim();
  const match = raw.match(/^(\d{4})/);
  return match ? match[1] : "";
}

export function namedTypeFilterIsDefault(filters) {
  return FILTER_TYPES.every((type) => filters.types?.[type] !== false);
}

export function hasScopedDataFilter(filters) {
  return !namedTypeFilterIsDefault(filters)
    || filters.year !== "all"
    || filters.tournamentId !== "all"
    || filters.team !== "all";
}

export function tournamentPassesDataFilters(tournament, filters) {
  if (!namedTypeFilterIsDefault(filters) && !filters.types?.[tournament.type]) return false;
  if (filters.year !== "all" && tournamentYear(tournament) !== filters.year) return false;
  if (filters.tournamentId !== "all" && tournament.id !== filters.tournamentId) return false;
  return true;
}

export function normalizedTeamName(name) {
  return String(name || "").trim().toLowerCase();
}

// une équipe de tournoi correspond au filtre si elle appartient à l'organisation choisie
const teamMatchesFilter = (team, filters) => orgKeyOf(team) === filters.team;

export function teamIdsMatchingFilter(tournament, filters) {
  if (filters.team === "all") return [];
  return (tournament.teams || []).filter((team) => teamMatchesFilter(team, filters)).map((team) => team.id);
}

// Options des filtres, dépendantes les unes des autres : l'année et les types limitent les
// tournois proposés, et les équipes sont celles des tournois retenus.
// Le nom affiché d'une équipe est celui de son organisation, sinon son nom le plus récent.
export function filterOptions(tournaments, filters, organizations = []) {
  const all = tournaments || [];
  const years = [...new Set(all.map(tournamentYear).filter(Boolean))].sort((a, b) => b.localeCompare(a));
  const base = { ...filters, tournamentId: "all" };
  const tournamentOptions = [...chronologicalTournaments(all.filter((t) => tournamentPassesDataFilters(t, base)))].reverse();
  const scope = all.filter((t) => tournamentPassesDataFilters(t, filters));
  const names = new Map();
  chronologicalTournaments(scope).forEach((t) => (t.teams || []).forEach((team) => names.set(orgKeyOf(team), team.name)));
  organizations.forEach((o) => { if (names.has(o.id)) names.set(o.id, o.name); });
  const teams = [...names].map(([key, name]) => ({ key, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" }));
  return { years, tournamentOptions, teams };
}

export function filterTournamentScope(tournaments, filters, appliedOnly = false) {
  return (tournaments || [])
    .filter((t) => tournamentPassesDataFilters(t, filters))
    .map((t) => {
      const selectedTeamIds = teamIdsMatchingFilter(t, filters);
      const matches = (t.matches || []).filter((m) => {
        if (appliedOnly && !m.appliedToStats) return false;
        if (filters.team !== "all" && !selectedTeamIds.includes(m.teamAId) && !selectedTeamIds.includes(m.teamBId)) return false;
        return true;
      });
      // rien de retiré : le même objet (les calculs gardés en mémoire par tournoi restent valables)
      return matches.length === (t.matches || []).length ? t : { ...t, matches };
    })
    .filter((t) => t.matches.length > 0);
}

export function playerIdsForSelectedTeam(tournament, filters) {
  if (filters.team === "all") return null;
  const ids = new Set();
  (tournament.teams || []).forEach((team) => {
    if (teamMatchesFilter(team, filters)) {
      (team.playerIds || []).forEach((id) => ids.add(id));
    }
  });
  return ids;
}

export function roundsByPlayerInScope(tournaments, filters) {
  const totals = new Map();
  (tournaments || []).forEach((t) => {
    const teamPlayerIds = playerIdsForSelectedTeam(t, filters);
    (t.matches || []).forEach((m) => {
      const fallbackRounds = (m.mapScores || []).reduce((sum, score) => sum + num(score.a) + num(score.b), 0);
      Object.entries(m.stats || {}).forEach(([playerId, vals]) => {
        if (teamPlayerIds && !teamPlayerIds.has(playerId)) return;
        const rounds = hasStatValue(vals?.round) ? num(vals.round) : fallbackRounds;
        totals.set(playerId, (totals.get(playerId) || 0) + rounds);
      });
    });
  });
  return totals;
}

export function eligiblePlayerIdsForFilters(tournaments, filters) {
  const totals = roundsByPlayerInScope(tournaments, filters);
  const minimum = Math.max(0, num(filters.minRounds));
  return new Set([...totals.entries()].filter(([, rounds]) => rounds >= minimum).map(([playerId]) => playerId));
}

export function trimTournamentStatsForFilters(tournaments, filters, eligibleIds = null) {
  return (tournaments || []).map((t) => {
    const teamPlayerIds = playerIdsForSelectedTeam(t, filters);
    const keep = (playerId) => !(teamPlayerIds && !teamPlayerIds.has(playerId)) && !(eligibleIds && !eligibleIds.has(playerId));
    // aucun joueur retiré : le même objet de tournoi (et les mêmes matchs)
    let changed = false;
    const matches = (t.matches || []).map((m) => {
      const entries = Object.entries(m.stats || {});
      if (entries.every(([playerId]) => keep(playerId))) return m;
      changed = true;
      return { ...m, stats: Object.fromEntries(entries.filter(([playerId]) => keep(playerId))) };
    });
    return changed ? { ...t, matches } : t;
  });
}

// minimum de rounds : simple filtre d'affichage, appliqué après le calcul des stats
export const filterMinRounds = (rows, minRounds) => {
  const minimum = Math.max(0, num(minRounds));
  return minimum > 0 ? rows.filter((p) => num(p.stats.round) >= minimum) : rows;
};

export function buildFilteredLeaderboardPlayers(players, tournaments, filters) {
  const minimum = Math.max(0, num(filters.minRounds));

  // With only a rounds threshold active, keep the existing global career totals exactly as stored.
  if (!hasScopedDataFilter(filters)) {
    return players.filter((p) => num(p.stats.round) >= minimum);
  }

  // Once a tournament/year/type/team filter is active, rebuild the ranking from the matching
  // tournament matches so Rating/KAST/KD/etc. truly correspond to that selection.
  const scopedFullMatches = filterTournamentScope(tournaments, filters, true);
  const scopedRows = trimTournamentStatsForFilters(scopedFullMatches, filters);
  const totals = new Map();

  scopedRows.forEach((t) => {
    (t.matches || []).forEach((m) => {
      Object.entries(m.stats || {}).forEach(([playerId, row]) => {
        const hasValue = Object.values(row || {}).some((v) => v !== "" && v !== undefined && v !== null);
        if (!hasValue) return;
        const previous = totals.get(playerId) || emptyStats();
        totals.set(playerId, applyMatchToStats(previous, row));
      });
    });
  });

  // MVP/MJ remain calculated from the complete match, then are assigned only to players that
  // survive the selected team/round filters.
  const scopedMvpMj = computeMvpMjCounts(scopedFullMatches);

  return players
    .filter((p) => totals.has(p.id))
    .map((p) => ({
      ...p,
      stats: {
        ...totals.get(p.id),
        mvp: scopedMvpMj[p.id]?.mvp || 0,
        mj: scopedMvpMj[p.id]?.mj || 0,
        // l'Elo est toujours l'Elo actuel du joueur, quels que soient les filtres
        elo: p.stats.elo,
      },
    }))
    .filter((p) => num(p.stats.round) >= minimum);
}
