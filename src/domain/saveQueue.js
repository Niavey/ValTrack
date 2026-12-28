// Suivi des sauvegardes en échec, par élément (joueur, match, équipe…).
//
// Chaque écriture porte une ou plusieurs clés ("player:<id>", "match:<tournoi>:<match>"…) et un
// numéro d'ordre croissant. Une écriture réussie efface les échecs plus anciens des mêmes clés :
// la version la plus récente est en base, l'ancien échec n'a plus d'importance. Une nouvelle
// tentative ne rejoue donc jamais une vieille version par-dessus une plus récente : on réécrit
// l'état actuel de chaque élément encore en échec.

export const saveKey = {
  player: (id) => `player:${id}`,
  org: (id) => `org:${id}`,
  tournament: (id) => `tournament:${id}`,
  team: (tournamentId, teamId) => `team:${tournamentId}:${teamId}`,
  match: (tournamentId, matchId) => `match:${tournamentId}:${matchId}`,
  // écritures partielles d'un match : clés à part, pour qu'une réussite partielle n'efface
  // jamais l'échec d'une sauvegarde complète. Une sauvegarde complète couvre aussi ces clés.
  matchOrder: (tournamentId, matchId) => `matchOrder:${tournamentId}:${matchId}`,
  matchApplied: (tournamentId, matchId) => `matchApplied:${tournamentId}:${matchId}`,
  matchPhase: (tournamentId, matchId) => `matchPhase:${tournamentId}:${matchId}`,
  setting: (key) => `setting:${key}`,
  hidden: (key) => `hidden:${key}`,
  logo: (key) => `logo:${key}`,
};

export function parseSaveKey(key) {
  const [kind, ...rest] = String(key).split(":");
  return { kind, parts: rest };
}

// failures : Map clé → { seq, context, write }
export function recordFailure(failures, keys, entry) {
  const next = new Map(failures);
  keys.forEach((k) => {
    const prev = next.get(k);
    if (!prev || prev.seq <= entry.seq) next.set(k, entry);
  });
  return next;
}

export function recordSuccess(failures, keys, seq) {
  let next = failures;
  keys.forEach((k) => {
    const prev = next.get(k);
    if (prev && prev.seq < seq) {
      if (next === failures) next = new Map(failures);
      next.delete(k);
    }
  });
  return next;
}

// Ordre de réécriture : une organisation avant les équipes qui la référencent, un tournoi
// avant ses équipes et ses matchs, les équipes avant les matchs.
const KIND_ORDER = ["org", "player", "tournament", "team", "match", "matchOrder", "matchApplied", "matchPhase", "setting", "hidden", "logo"];

// Clés d'une sauvegarde complète d'un match
export const fullMatchKeys = (tournamentId, matchId) => [
  saveKey.match(tournamentId, matchId), saveKey.matchOrder(tournamentId, matchId), saveKey.matchApplied(tournamentId, matchId),
  saveKey.matchPhase(tournamentId, matchId),
];
export function retryPlan(failures) {
  return [...failures.keys()].sort((a, b) => {
    const ka = KIND_ORDER.indexOf(parseSaveKey(a).kind);
    const kb = KIND_ORDER.indexOf(parseSaveKey(b).kind);
    return ka - kb || failures.get(a).seq - failures.get(b).seq;
  });
}
