// Trophées des joueurs après la modification d'un tournoi terminé (vainqueur, nom ou type).
// Un joueur dont les trophées ne changent pas garde le même objet : seuls les joueurs
// réellement modifiés sont donc enregistrés (changedPlayers compare les objets). Avant, chaque
// joueur était recopié, et TOUTE la base partait à Supabase (délai de requête dépassé).
//   change : { oldWinnerIds, newWinnerIds, type, name, newId } (anciens appels : oldWinnerId / newWinnerId)
// Un tournoi peut avoir plusieurs vainqueurs : un joueur a le trophée s'il est dans au moins une
// équipe gagnante (jamais deux trophées du même tournoi).
export function updateTournamentTrophies(players, tournament, change) {
  const { type, name, newId } = change;
  const tournamentId = tournament.id;
  const list = (ids, id) => (ids ? ids : id ? [id] : []).filter(Boolean);
  const oldWinners = list(change.oldWinnerIds, change.oldWinnerId);
  const newWinners = list(change.newWinnerIds, change.newWinnerId);
  const sameWinners = oldWinners.length === newWinners.length && oldWinners.every((id) => newWinners.includes(id));
  if (!sameWinners) {
    const playersOf = (ids) => new Set(ids.flatMap((id) => tournament.teams.find((x) => x.id === id)?.playerIds || []));
    const before = playersOf(oldWinners), after = playersOf(newWinners);
    return players.map((p) => {
      // seulement les joueurs des équipes gagnantes avant ou après, dont le trophée doit changer
      if (!before.has(p.id) && !after.has(p.id)) return p;
      const has = (p.trophies || []).some((tr) => tr.tournamentId === tournamentId);
      if (has === after.has(p.id)) return p;
      const others = (p.trophies || []).filter((tr) => tr.tournamentId !== tournamentId);
      return { ...p, trophies: after.has(p.id) ? [...others, { id: newId(), type, detail: name, tournamentId }] : others };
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
