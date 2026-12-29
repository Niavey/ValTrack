import { winnersOf, isTournamentWinner } from "./winners.js";
import { num, emptyStats, applyMatchToStats } from "./stats.js";
import { computeParticipation, isPlayedMap } from "./participation.js";
import { computeEloState, matchWinnerTeamId, matchResultFor, isDraw, isWalkover, orgKeyOf } from "./elo.js";
import { computeRole } from "./agents.js";
import { computeBestFive } from "./bestFive.js";

// Résumé d'un tournoi : stats des joueurs sur le tournoi, bilan des équipes, MVP du tournoi
// et équipe-type. Tout est calculé à partir des matchs : rien n'est enregistré.

export const TOURNAMENT_AWARDS_CONFIG = {
  minShare: 0.5,        // il faut avoir joué au moins la moitié des matchs de son équipe
  minRatingShare: 0.7,  // et avoir un Rating saisi sur au moins 70 % de ses matchs joués
};

const filled = (v) => v !== "" && v !== undefined && v !== null;
const hasAnyValue = (row) => Object.values(row || {}).some(filled);

// Une ligne par joueur aligné : équipe, matchs, maps, rounds, victoires et stats cumulées
export function computeTournamentPlayers(t) {
  const rows = new Map();
  const teamMatches = new Map();
  (t.matches || []).forEach((m) => {
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    const winnerId = matchWinnerTeamId(m);
    // un forfait avant le match ne compte pas dans les matchs joués (seuil du MVP et de l'équipe-type)
    if (!isWalkover(m)) [teamA, teamB].forEach((team) => team && teamMatches.set(team.id, (teamMatches.get(team.id) || 0) + 1));
    computeParticipation(m, teamA, teamB).forEach((p, id) => {
      if (!p.side) return;
      const team = p.side === "A" ? teamA : teamB;
      if (!rows.has(id)) rows.set(id, { id, teamId: team?.id || null, teamName: team?.name || "", matches: 0, maps: 0, rounds: 0, wins: 0, draws: 0, stats: emptyStats(), statMatches: 0 });
      const r = rows.get(id);
      r.matches += 1;
      r.maps += p.maps;
      r.rounds += p.rounds;
      if (winnerId && winnerId === team?.id) r.wins += 1;
      if (isDraw(m)) r.draws += 1;
      const row = m.stats?.[id];
      if (hasAnyValue(row)) { r.stats = applyMatchToStats(r.stats, row); r.statMatches += 1; }
    });
  });
  return [...rows.values()].map((r) => ({ ...r, teamMatches: teamMatches.get(r.teamId) || 0 }));
}

// nombre de matchs où le Rating a été saisi (compteur des moyennes de stats.js)
export const ratingCount = (r) => num(r.stats._ratingCount);
const eligible = (r, config) => r.matches >= Math.ceil(config.minShare * r.teamMatches)
  && filled(r.stats.rating)
  && ratingCount(r) >= Math.ceil(config.minRatingShare * r.matches);
const byRating = (a, b) => num(b.stats.rating) - num(a.stats.rating) || num(b.stats.acs) - num(a.stats.acs) || b.matches - a.matches;

// MVP du tournoi : le meilleur Rating des équipes qui ont gagné le tournoi (une ou plusieurs)
// (parmi ceux qui ont joué au moins la moitié de ses matchs, avec un Rating saisi sur au moins
// 70 % de leurs matchs : un Rating sur un seul match n'est pas représentatif). null tant qu'il n'y a pas de vainqueur.
export function tournamentMvp(t, players = computeTournamentPlayers(t), config = TOURNAMENT_AWARDS_CONFIG) {
  const winners = winnersOf(t);
  if (!winners.length) return null;
  const candidates = players.filter((r) => winners.includes(r.teamId) && eligible(r, config)).sort(byRating);
  return candidates[0] || null;
}

// Équipe-type du tournoi : un Smoker, un Duelliste, un Initiateur, une Sentinelle et un Flex,
// les meilleurs Ratings du tournoi à chaque poste (au moins la moitié des matchs de son équipe).
// Poste = rôle joué pendant le tournoi ; s'il n'y a pas assez de maps renseignées dans le
// tournoi, rôle de la carrière jusqu'à la fin de ce tournoi.
export function tournamentAllStar(t, plays, players = computeTournamentPlayers(t), config = TOURNAMENT_AWARDS_CONFIG) {
  const end = (t.matches || []).reduce((d, m) => ((m.date || t.date || "") > d ? m.date || t.date || "" : d), t.date || "");
  const members = players.filter((r) => eligible(r, config)).map((r) => {
    let role = computeRole(plays.filter((p) => p.playerId === r.id && p.tournamentId === t.id));
    if (!role.role) role = computeRole(plays.filter((p) => p.playerId === r.id && (!end || !p.date || p.date <= end)));
    return { ...r, stats: { ...r.stats, match: r.matches }, role: role.role, roleShares: role.shares };
  });
  return computeBestFive(null, members, [], { minMatches: 1, candidatesPerRole: 6 });
}

// Bilan des équipes : matchs, maps, rounds, Elo gagné ou perdu pendant le tournoi
export function computeTournamentTeams(t, tournaments) {
  const elo = computeEloState(tournaments);
  const matchIds = new Set((t.matches || []).map((m) => m.id));
  return t.teams.map((team) => {
    const r = { id: team.id, name: team.name, orgKey: orgKeyOf(team), matches: 0, wins: 0, draws: 0, losses: 0, forfeits: 0, mapsWon: 0, mapsLost: 0, roundsFor: 0, roundsAgainst: 0, eliminated: Boolean(team.eliminated), winner: isTournamentWinner(t, team.id) };
    (t.matches || []).forEach((m) => {
      const side = m.teamAId === team.id ? "A" : m.teamBId === team.id ? "B" : null;
      if (!side) return;
      r.matches += 1;
      const res = matchResultFor(m, team.id);
      if (res === "W") r.wins += 1;
      if (res === "D") r.draws += 1;
      if (res === "L") r.losses += 1;
      if (isWalkover(m)) r.forfeits += 1;
      (m.mapScores || []).filter(isPlayedMap).forEach((map) => {
        const own = num(side === "A" ? map.a : map.b), opp = num(side === "A" ? map.b : map.a);
        if (own > opp) r.mapsWon += 1; else r.mapsLost += 1;
        r.roundsFor += own;
        r.roundsAgainst += opp;
      });
    });
    const history = elo.teams.get(r.orgKey)?.history || [];
    // Elo gagné ou perdu sur les matchs reçus (tout le tournoi, ou une phase seule)
    r.eloChange = history.filter((h) => h.tournamentId === t.id && h.type === "match" && matchIds.has(h.matchId)).reduce((s, h) => s + num(h.delta), 0);
    return { ...r, roundDiff: r.roundsFor - r.roundsAgainst };
  }).sort((a, b) => Number(b.winner) - Number(a.winner) || b.wins - a.wins || b.draws - a.draws || (b.mapsWon - b.mapsLost) - (a.mapsWon - a.mapsLost) || b.roundDiff - a.roundDiff);
}
