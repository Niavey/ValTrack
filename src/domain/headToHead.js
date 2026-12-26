import { num, hasStatValue } from "./stats.js";
import { matchCardData } from "./matchCard.js";
import { computeParticipation, isPlayedMap } from "./participation.js";
import { ELO_CONFIG, chronologicalMatches, matchResultFor, isForfeit, isWalkover, orgKeyOf } from "./elo.js";

// Face-à-face entre deux équipes (organisations) A et B, vu du côté de A :
//   - bilan des matchs (victoires A / nuls / victoires B) et des maps
//   - bilan par map jouée entre elles
//   - liste des matchs, du plus récent au plus ancien
//   - meilleurs joueurs de chaque côté (rating moyen sur ces matchs)
// Un forfait avant le match (aucune map jouée) compte dans le bilan des matchs, comme partout
// ailleurs, mais n'apporte ni map ni stat.

// chance de victoire de A d'après l'Elo actuel des deux équipes (même formule que le calcul de l'Elo)
export function winChance(eloA, eloB, config = ELO_CONFIG) {
  if (!Number.isFinite(eloA) || !Number.isFinite(eloB)) return null;
  return 1 / (1 + Math.pow(10, (eloB - eloA) / config.scale));
}

// équipes déjà affrontées par `key`, avec le nombre de matchs, les plus fréquentes d'abord
export function opponentsOf(key, tournaments) {
  const counts = new Map();
  chronologicalMatches(tournaments).forEach(({ t, m }) => {
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    if (!teamA || !teamB) return;
    const ka = orgKeyOf(teamA), kb = orgKeyOf(teamB);
    if (ka === kb) return;
    const other = ka === key ? kb : kb === key ? ka : null;
    if (other) counts.set(other, (counts.get(other) || 0) + 1);
  });
  return counts;
}

const orient = (card, side) => (side === "A" ? card : { ...card, teamA: card.teamB, teamB: card.teamA });

export function buildHeadToHead(keyA, keyB, tournaments) {
  const record = { wins: 0, draws: 0, losses: 0, walkovers: 0, mapsWon: 0, mapsLost: 0, roundsFor: 0, roundsAgainst: 0 };
  const maps = new Map(); // nom → { map, played, wins, losses }
  const players = { A: new Map(), B: new Map() }; // id → { id, sum, count }
  const matches = [];
  if (!keyA || !keyB || keyA === keyB) return { record, maps: [], matches, players: { A: [], B: [] } };

  chronologicalMatches(tournaments).forEach(({ t, m }, seq) => {
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    if (!teamA || !teamB) return;
    const ka = orgKeyOf(teamA), kb = orgKeyOf(teamB);
    // côté du match où joue l'équipe A du face-à-face
    const side = ka === keyA && kb === keyB ? "A" : ka === keyB && kb === keyA ? "B" : null;
    if (!side) return;
    const own = side === "A" ? teamA : teamB;
    const opp = side === "A" ? teamB : teamA;
    const result = matchResultFor(m, own.id);
    if (result === "W") record.wins += 1;
    else if (result === "D") record.draws += 1;
    else if (result === "L") record.losses += 1;
    const walkover = isWalkover(m);
    if (walkover) record.walkovers += 1;

    let mapsWon = 0, mapsLost = 0;
    const mapRows = [];
    (m.mapScores || []).filter(isPlayedMap).forEach((map) => {
      const a = num(side === "A" ? map.a : map.b), b = num(side === "A" ? map.b : map.a);
      const won = a > b;
      if (won) mapsWon += 1; else mapsLost += 1;
      record.roundsFor += a;
      record.roundsAgainst += b;
      mapRows.push({ map: map.map || "", for: a, against: b });
      if (map.map) {
        if (!maps.has(map.map)) maps.set(map.map, { map: map.map, played: 0, wins: 0, losses: 0 });
        const row = maps.get(map.map);
        row.played += 1;
        if (won) row.wins += 1; else row.losses += 1;
      }
    });
    record.mapsWon += mapsWon;
    record.mapsLost += mapsLost;

    computeParticipation(m, teamA, teamB).forEach((p, id) => {
      const rating = m.stats?.[id]?.rating;
      if (!p.side || !hasStatValue(rating)) return;
      // côté du face-à-face : celui de l'équipe A si le joueur est du même côté qu'elle dans ce match
      const group = players[p.side === side ? "A" : "B"];
      if (!group.has(id)) group.set(id, { id, sum: 0, count: 0 });
      const g = group.get(id);
      g.sum += num(rating);
      g.count += 1;
    });

    matches.push({
      seq, matchId: m.id, label: m.label, date: m.date || t.date || "",
      tournamentId: t.id, tournamentName: t.name,
      teamName: own.name, opponentName: opp.name,
      result, forfeit: walkover ? "walkover" : isForfeit(m) ? "abandon" : null,
      mapsWon, mapsLost, maps: mapRows,
      // carte de match commune, l'équipe A du face-à-face toujours à gauche
      card: orient({ ...matchCardData(t, m), date: m.date || t.date || "", label: `${t.name} · ${m.label || "Match"}` }, side),
    });
  });

  const top = (group) => [...group.values()]
    .map((g) => ({ id: g.id, rating: g.sum / g.count, matches: g.count }))
    .sort((a, b) => b.rating - a.rating || b.matches - a.matches)
    .slice(0, 3);

  return {
    record,
    maps: [...maps.values()].sort((a, b) => b.played - a.played || a.map.localeCompare(b.map)),
    matches: matches.reverse(),
    players: { A: top(players.A), B: top(players.B) },
  };
}
