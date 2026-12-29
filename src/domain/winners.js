// Vainqueurs d'un tournoi : un ou plusieurs (ex. qualifiers en deux groupes, un gagnant par groupe).
// tournament.winnerTeamIds est la liste ; tournament.winnerTeamId garde le premier (ancienne
// colonne winner_team_id, toujours remplie pour la compatibilité).

// liste des vainqueurs (anciens tournois : le vainqueur unique)
export function winnersOf(t) {
  if (Array.isArray(t?.winnerTeamIds) && t.winnerTeamIds.length) return t.winnerTeamIds;
  return t?.winnerTeamId ? [t.winnerTeamId] : [];
}
export const isTournamentWinner = (t, teamId) => Boolean(teamId) && winnersOf(t).includes(teamId);
// tournoi avec ces vainqueurs (doublons et vides retirés)
export function withWinners(t, ids) {
  const list = [...new Set((ids || []).filter(Boolean))];
  return { ...t, winnerTeamIds: list, winnerTeamId: list[0] || null };
}
// équipes gagnantes du tournoi
export const winnerTeams = (t) => winnersOf(t).map((id) => (t.teams || []).find((x) => x.id === id)).filter(Boolean);
