import { computeEloState, ELO_CONFIG } from "./elo.js";

// Classement Elo historique : le classement tel qu'il était à la fin de chaque tournoi
// (photos prises pendant le rejeu chronologique de l'Elo, voir computeEloState).

// Photos disponibles, de la plus récente à la plus ancienne, avec les fins de saison
// (dernier tournoi terminé de chaque année).
export function eloSnapshotOptions(tournaments) {
  const snapshots = computeEloState(tournaments).snapshots || [];
  const seasons = new Map();
  snapshots.forEach((s) => { const y = String(s.date || "").slice(0, 4); if (/^\d{4}$/.test(y)) seasons.set(y, s); });
  const last = snapshots[snapshots.length - 1];
  return {
    tournaments: [...snapshots].reverse(),
    // saison en cours : sa dernière photo est la plus récente et son tournoi n'est pas terminé
    seasons: [...seasons].map(([year, s]) => ({ year, tournamentId: s.tournamentId, ongoing: s === last && !s.finished }))
      .sort((a, b) => b.year.localeCompare(a.year)),
  };
}

// Classement à la fin d'un tournoi : rang, Elo, variation et évolution du rang depuis la
// photo précédente, meilleur Elo atteint jusque-là, équipe du moment.
// minMatches : joueurs ayant joué au moins ce nombre de matchs à cette date.
export function historicalRanking(tournaments, tournamentId, { minMatches = 0 } = {}) {
  const snapshots = computeEloState(tournaments).snapshots || [];
  const index = snapshots.findIndex((s) => s.tournamentId === tournamentId);
  if (index === -1) return null;
  const snapshot = snapshots[index];
  const previous = index > 0 ? snapshots[index - 1] : null;
  const rank = (snap) => {
    const ranks = new Map();
    [...snap.players].filter(([, p]) => p.matches >= minMatches)
      .sort((a, b) => b[1].elo - a[1].elo).forEach(([id], i) => ranks.set(id, i + 1));
    return ranks;
  };
  const now = rank(snapshot);
  const before = previous ? rank(previous) : new Map();
  const rows = [...now].map(([id, r]) => {
    const p = snapshot.players.get(id);
    const prev = previous?.players.get(id);
    return {
      id, rank: r, ...p,
      delta: p.elo - (prev ? prev.elo : ELO_CONFIG.start),
      rankChange: before.has(id) ? before.get(id) - r : null, // positif = gagne des places
      isNew: !prev,
    };
  }).sort((a, b) => a.rank - b.rank);
  return { snapshot, previous, rows };
}
