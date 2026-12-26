// Ordre réel des matchs d'un tournoi.
// Chaque match peut avoir une date (sinon celle du tournoi) et une position (order) réglée
// avec les flèches de la liste. Tri : date, puis position, puis ordre de création.
// L'Elo, les séries et les courbes rejouent les matchs dans cet ordre.

export const matchDate = (match, tournament) => match?.date || tournament?.date || "";

export function sortTournamentMatches(matches, tournamentDate = "") {
  const pos = (m) => (Number.isFinite(m.order) ? m.order : Infinity);
  return (matches || [])
    .map((m, index) => ({ m, index }))
    .sort((x, y) => String(x.m.date || tournamentDate).localeCompare(String(y.m.date || tournamentDate))
      || pos(x.m) - pos(y.m)
      || x.index - y.index)
    .map(({ m }) => m);
}

export const withSortedMatches = (t) => ({ ...t, matches: sortTournamentMatches(t.matches, t.date) });

// Position d'un nouveau match : après tous les autres
export function nextMatchOrder(matches) {
  const orders = (matches || []).map((m) => m.order).filter(Number.isFinite);
  return orders.length ? Math.max(...orders) + 1 : (matches || []).length;
}

// Déplace un match d'un cran (dir = -1 : plus tôt, +1 : plus tard) parmi les matchs du même
// jour. Renvoie la nouvelle liste triée (positions renumérotées 0..n-1) ou null si impossible.
export function moveMatch(tournament, matchId, dir) {
  const list = sortTournamentMatches(tournament.matches, tournament.date);
  const i = list.findIndex((m) => m.id === matchId);
  const j = i + dir;
  if (i === -1 || j < 0 || j >= list.length) return null;
  if (matchDate(list[i], tournament) !== matchDate(list[j], tournament)) return null;
  const swapped = [...list];
  [swapped[i], swapped[j]] = [swapped[j], swapped[i]];
  return swapped.map((m, k) => (m.order === k ? m : { ...m, order: k }));
}

export const canMoveMatch = (tournament, matchId, dir) => moveMatch(tournament, matchId, dir) !== null;

// Déplacements possibles de tous les matchs, calculés en un seul tri (liste des matchs) :
// Map id → { earlier, later } (earlier = dir -1, later = dir +1), mêmes règles que moveMatch
export function moveAbility(tournament) {
  const list = sortTournamentMatches(tournament.matches, tournament.date);
  const day = list.map((m) => matchDate(m, tournament));
  return new Map(list.map((m, i) => [m.id, {
    earlier: i > 0 && day[i - 1] === day[i],
    later: i < list.length - 1 && day[i + 1] === day[i],
  }]));
}
