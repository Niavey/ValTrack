import { computeEloState, ELO_CONFIG } from "./elo.js";
import { hadTeamOn } from "./tenure.js";

// Classement Elo historique : le classement tel qu'il était à la fin de chaque tournoi
// (photos prises pendant le rejeu chronologique de l'Elo, voir computeEloState).

// Photos disponibles, de la plus récente à la plus ancienne, avec les fins de saison.
// Une saison se termine à chaque tournoi Champions terminé (photo juste après) et porte son
// année ; les tournois d'après comptent pour la saison suivante (« en cours » jusqu'aux
// prochains Champions). Sans aucun Champions terminé : une saison par année civile (dernier
// tournoi de l'année).
export function eloSnapshotOptions(tournaments) {
  const snapshots = computeEloState(tournaments).snapshots || [];
  const yearOf = (snap) => { const y = String(snap?.date || "").slice(0, 4); return /^\d{4}$/.test(y) ? y : null; };
  const champions = snapshots.filter((snap) => snap.tournamentType === "Champions" && snap.finished && yearOf(snap));
  const last = snapshots[snapshots.length - 1];
  let seasons;
  if (champions.length) {
    const seen = new Map();
    seasons = champions.map((snap) => {
      const y = yearOf(snap);
      seen.set(y, (seen.get(y) || 0) + 1);
      return { year: seen.get(y) > 1 ? `${y} (${seen.get(y)})` : y, tournamentId: snap.tournamentId, ongoing: false };
    });
    const lastChampions = champions[champions.length - 1];
    if (last && last !== lastChampions) {
      seasons.push({ year: String(Number(yearOf(lastChampions)) + 1), tournamentId: last.tournamentId, ongoing: true });
    }
    seasons.reverse();
  } else {
    const byYear = new Map();
    snapshots.forEach((snap) => { const y = yearOf(snap); if (y) byYear.set(y, snap); });
    // saison en cours : sa dernière photo est la plus récente et son tournoi n'est pas terminé
    seasons = [...byYear].map(([year, snap]) => ({ year, tournamentId: snap.tournamentId, ongoing: snap === last && !snap.finished }))
      .sort((a, b) => b.year.localeCompare(a.year));
  }
  return { tournaments: [...snapshots].reverse(), seasons };
}

// Classement à la fin d'un tournoi : rang, Elo, variation et évolution du rang depuis la
// photo précédente, meilleur Elo atteint jusque-là, équipe du moment.
// minMatches : joueurs ayant joué au moins ce nombre de matchs à cette date.
// hideTeamless + players : sans les joueurs qui n'avaient pas d'équipe à la date de la photo
// (historique d'équipes du profil) ; un joueur sans historique connu reste affiché.
export function historicalRanking(tournaments, tournamentId, { minMatches = 0, hideTeamless = false, players = [] } = {}) {
  const snapshots = computeEloState(tournaments).snapshots || [];
  const index = snapshots.findIndex((s) => s.tournamentId === tournamentId);
  if (index === -1) return null;
  const snapshot = snapshots[index];
  const previous = index > 0 ? snapshots[index - 1] : null;
  const byId = hideTeamless ? new Map(players.map((p) => [p.id, p])) : null;
  const shown = (snap, id, p) => p.matches >= minMatches && (!byId || hadTeamOn(byId.get(id), snap.date) !== false);
  const rank = (snap) => {
    const ranks = new Map();
    [...snap.players].filter(([id, p]) => shown(snap, id, p))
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

// Saison de chaque tournoi (tournamentId → libellé, ex. « 2026 »), mêmes coupures que les
// fins de saison ci-dessus : un tournoi appartient à la saison qui se termine à ou après lui.
export function tournamentSeasonMap(tournaments) {
  const { tournaments: snaps, seasons } = eloSnapshotOptions(tournaments);
  const chrono = [...snaps].reverse();
  const ends = [...seasons].reverse();
  const out = new Map();
  let i = 0;
  chrono.forEach((snap) => {
    if (i >= ends.length) return;
    out.set(snap.tournamentId, ends[i].year);
    if (snap.tournamentId === ends[i].tournamentId) i += 1;
  });
  return out;
}
