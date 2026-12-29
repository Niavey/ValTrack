import { winnerTeams } from "./winners.js";
import { num, hasStatValue, RECORD_FIELDS } from "./stats.js";
import { matchCardData } from "./matchCard.js";
import { computeParticipation, isPlayedMap } from "./participation.js";
import { chronologicalTournaments, chronologicalMatches, computeTeamElo, matchWinnerTeamId, isDraw, isWalkover, isForfeit, orgKeyOf } from "./elo.js";
import { computeTournamentPlayers, computeTournamentTeams, tournamentMvp, ratingCount, TOURNAMENT_AWARDS_CONFIG } from "./tournamentSummary.js";
import { collectMatchRecords, pickBest } from "./records.js";

// Page d'accueil : un résumé de l'actualité.
// Les périodes (« récent ») se comptent depuis le DERNIER MATCH enregistré, pas depuis
// aujourd'hui : une base qui n'a pas eu de match depuis un moment garde une page vivante.

export const HOME_CONFIG = {
  latestMatches: 5,
  topTeams: 5,
  teamTrendMatches: 5, // évolution de l'Elo d'une équipe sur ses N derniers matchs
  formMatches: 5, // joueurs en forme : rating moyen sur leurs N derniers matchs…
  formMinMatches: 3, // … avec au moins ce nombre de matchs notés…
  formDays: 60, // … dans les N derniers jours
  formTop: 5,
  recordDays: 30, // records battus dans les N derniers jours
  recordFields: ["rating", "acs", "kill", "kda", "multiKill", "fk"], // records mis en avant (les plus parlants)
};

const DAY = 24 * 3600 * 1000;
const daysBefore = (date, days) => (date ? new Date(new Date(date).getTime() - days * DAY).toISOString().slice(0, 10) : "");
const hasDate = (d) => Boolean(d) && d !== "\uffff";

// score aux maps d'un match, vu de l'équipe A
function mapCount(m) {
  let a = 0, b = 0;
  (m.mapScores || []).filter(isPlayedMap).forEach((map) => { if (num(map.a) > num(map.b)) a += 1; else b += 1; });
  return { a, b };
}

// Tournoi à mettre en avant : le plus récent en cours (avec au moins un match),
// sinon le dernier terminé
export function featuredTournament(tournaments) {
  const list = chronologicalTournaments(tournaments).filter((t) => (t.matches || []).length);
  const ongoing = [...list].reverse().find((t) => !t.finished);
  return ongoing || [...list].reverse().find((t) => t.finished) || null;
}

// Meilleur rating du tournoi (mêmes seuils que le MVP), toutes équipes confondues :
// « MVP provisoire » d'un tournoi en cours
export function provisionalMvp(t, players = computeTournamentPlayers(t), config = TOURNAMENT_AWARDS_CONFIG) {
  return players
    .filter((r) => r.matches >= Math.ceil(config.minShare * r.teamMatches) && hasStatValue(r.stats.rating) && ratingCount(r) >= Math.ceil(config.minRatingShare * r.matches))
    .sort((a, b) => num(b.stats.rating) - num(a.stats.rating) || b.matches - a.matches)[0] || null;
}

export function buildHome(tournaments, players, { organizations = [], hiddenTeams = [], config = HOME_CONFIG } = {}) {
  const timeline = chronologicalMatches(tournaments);
  const lastDate = [...timeline].reverse().map((e) => e.date).find(hasDate) || "";

  // ---- chiffres globaux
  const orgKeys = new Set();
  (tournaments || []).forEach((t) => t.teams.forEach((team) => orgKeys.add(orgKeyOf(team))));
  const totals = { players: players.length, teams: orgKeys.size, tournaments: (tournaments || []).length, matches: timeline.length };

  // ---- tournoi mis en avant
  const ft = featuredTournament(tournaments);
  let featured = null;
  if (ft) {
    const rows = computeTournamentPlayers(ft);
    const mvp = ft.finished ? tournamentMvp(ft, rows) : provisionalMvp(ft, rows);
    featured = {
      id: ft.id, name: ft.name, type: ft.type, date: ft.date, finished: Boolean(ft.finished),
      matches: ft.matches.length, winner: winnerTeams(ft).map((x) => x.name).join(" · ") || null,
      teams: computeTournamentTeams(ft, tournaments).slice(0, 4),
      mvp: mvp ? { id: mvp.id, teamName: mvp.teamName, rating: num(mvp.stats.rating), matches: mvp.matches } : null,
    };
  }

  // ---- derniers matchs
  const latest = [...timeline].reverse().slice(0, config.latestMatches).map(({ t, m }) => {
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    const winnerId = matchWinnerTeamId(m);
    return {
      matchId: m.id, label: m.label, date: m.date || t.date || "", tournamentName: t.name,
      teamA: teamA?.name || "?", teamB: teamB?.name || "?", score: mapCount(m),
      winner: winnerId === m.teamAId ? "A" : winnerId === m.teamBId ? "B" : null,
      outcome: isDraw(m) ? "draw" : isWalkover(m) ? "walkover" : isForfeit(m) ? "abandon" : null,
      // carte de match commune (components/MatchList.jsx) ; teamKeys : id d'équipe → organisation
      card: { ...matchCardData(t, m), date: m.date || t.date || "", label: `${t.name} · ${m.label || "Match"}` },
      teamKeys: { [m.teamAId]: teamA ? orgKeyOf(teamA) : null, [m.teamBId]: teamB ? orgKeyOf(teamB) : null },
    };
  });

  // ---- top Elo des équipes (sans les équipes retirées), avec l'Elo gagné sur leurs derniers matchs
  const hidden = new Set(hiddenTeams);
  const topTeams = computeTeamElo(tournaments, undefined, organizations, players)
    .filter((r) => !hidden.has(r.name.trim().toLowerCase()) && r.history.some((h) => h.type === "match"))
    .slice(0, config.topTeams)
    .map((r) => {
      const recent = r.history.filter((h) => h.type === "match" && !h.walkover).slice(-config.teamTrendMatches);
      return { key: r.key, name: r.name, elo: r.elo, trend: recent.reduce((s, h) => s + num(h.delta), 0), trendMatches: recent.length };
    });

  // ---- joueurs en forme : rating moyen sur leurs derniers matchs récents
  const since = daysBefore(lastDate, config.formDays);
  const ratings = new Map(); // id → [rating…] dans l'ordre chronologique
  timeline.forEach(({ t, m, date }) => {
    if (since && hasDate(date) && date < since) return;
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    computeParticipation(m, teamA, teamB).forEach((p, id) => {
      const rating = m.stats?.[id]?.rating;
      if (!p.side || !hasStatValue(rating)) return;
      if (!ratings.has(id)) ratings.set(id, []);
      ratings.get(id).push(num(rating));
    });
  });
  const playerById = new Map(players.map((p) => [p.id, p]));
  const inForm = [...ratings]
    .map(([id, list]) => ({ id, list: list.slice(-config.formMatches) }))
    .filter((r) => r.list.length >= config.formMinMatches && playerById.has(r.id))
    .map((r) => ({ id: r.id, name: playerById.get(r.id).name, rating: r.list.reduce((a, b) => a + b, 0) / r.list.length, matches: r.list.length }))
    .sort((a, b) => b.rating - a.rating || b.matches - a.matches)
    .slice(0, config.formTop);

  // ---- records récents : record (BO3 / BO5) établi sur un match des derniers jours
  const recordSince = daysBefore(lastDate, config.recordDays);
  const recentMatches = new Set(timeline.filter((e) => hasDate(e.date) && (!recordSince || e.date >= recordSince)).map((e) => e.m.id));
  const buckets = collectMatchRecords(tournaments || [], players);
  const records = [];
  Object.entries(buckets).forEach(([format, entries]) => {
    RECORD_FIELDS.filter((f) => config.recordFields.includes(f.key)).forEach((field) => {
      const best = pickBest(entries, field);
      if (best && recentMatches.has(best.matchId)) {
        records.push({ format, field: field.key, label: field.label, decimals: field.decimals, suffix: field.suffix || "", value: best[field.key], playerId: best.playerId, playerName: best.playerName, matchId: best.matchId, opponentName: best.opponentName, tournamentName: best.tournamentName });
      }
    });
  });

  return { lastDate, totals, featured, latest, topTeams, inForm, records };
}
