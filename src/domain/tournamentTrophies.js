// Trophées des joueurs après la modification d'un tournoi terminé (vainqueur, nom ou type).
// Un joueur dont les trophées ne changent pas garde le même objet : seuls les joueurs
// réellement modifiés sont donc enregistrés (changedPlayers compare les objets). Avant, chaque
// joueur était recopié, et TOUTE la base partait à Supabase (délai de requête dépassé).
//   change : { oldWinnerId, newWinnerId, type, name, newId }
export function updateTournamentTrophies(players, tournament, { oldWinnerId, newWinnerId, type, name, newId }) {
  const tournamentId = tournament.id;
  if (oldWinnerId !== newWinnerId) {
    const oldIds = new Set(tournament.teams.find((x) => x.id === oldWinnerId)?.playerIds || []);
    const newIds = new Set(tournament.teams.find((x) => x.id === newWinnerId)?.playerIds || []);
    return players.map((p) => {
      if (!oldIds.has(p.id) && !newIds.has(p.id)) return p;
      let trophies = p.trophies || [];
      if (oldIds.has(p.id)) trophies = trophies.filter((tr) => tr.tournamentId !== tournamentId);
      // jamais deux trophées du même tournoi
      if (newIds.has(p.id)) trophies = [...trophies.filter((tr) => tr.tournamentId !== tournamentId), { id: newId(), type, detail: name, tournamentId }];
      return { ...p, trophies };
    });
  }
  if (type === tournament.type && name === tournament.name) return players;
  return players.map((p) => {
    if (!(p.trophies || []).some((tr) => tr.tournamentId === tournamentId)) return p;
    return { ...p, trophies: p.trophies.map((tr) => (tr.tournamentId === tournamentId ? { ...tr, type, detail: name } : tr)) };
  });
}

// équipes proposées comme vainqueur : toutes, celles encore en lice d'abord
export const winnerChoices = (teams) => [...teams.filter((t) => !t.eliminated), ...teams.filter((t) => t.eliminated)];
