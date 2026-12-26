// Données d'une case de match, communes à toutes les vues (arbre, groupes, suisse, gauntlet,
// listes) : équipes, score en maps, vainqueur, date, et l'état du match :
//   outcome : "draw" (nul), "walkover" (forfait sans map jouée), "abandon" (forfait en cours), null
//   pending : aucun résultat saisi (pas de vainqueur, pas de nul, aucune map jouée) → score « – »
import { matchWinnerTeamId, isDraw, isForfeit, isWalkover } from "./elo.js";
import { isPlayedMap } from "./participation.js";
import { num } from "./stats.js";

export function matchCardData(t, m) {
  const team = (id) => t.teams.find((x) => x.id === id);
  let a = 0, b = 0;
  const played = (m.mapScores || []).filter(isPlayedMap);
  played.forEach((map) => { if (num(map.a) > num(map.b)) a += 1; else if (num(map.b) > num(map.a)) b += 1; });
  const winnerId = matchWinnerTeamId(m) || null;
  const walkover = isWalkover(m);
  const draw = isDraw(m);
  const pending = !winnerId && !draw && played.length === 0;
  const side = (id, score) => {
    const x = team(id);
    return {
      id: x?.id || id || null, name: x?.name || "?",
      score: pending ? "–" : walkover ? (winnerId === id ? "V" : "FF") : score,
      winner: !!winnerId && winnerId === id,
    };
  };
  return {
    matchId: m.id, label: m.fullLabel || m.label || "", date: m.date || "",
    teamA: side(m.teamAId, a), teamB: side(m.teamBId, b),
    winnerId, pending,
    outcome: draw ? "draw" : walkover ? "walkover" : isForfeit(m) ? "abandon" : null,
    maps: played.map((map) => `${num(map.a)}–${num(map.b)}`),
  };
}
