import { num, hasStatValue, normPct } from "./stats.js";
import { isPlayedMap } from "./participation.js";
import { dataIndex } from "./dataIndex.js";
import { computeEloState, matchResultFor, isForfeit, isWalkover, orgKeyOf } from "./elo.js";

// Historique des matchs d'un joueur ou d'une équipe : une ligne par match, de la plus récente à
// la plus ancienne (ordre réel des matchs : dates, puis ordre dans le tournoi).

const statOrNull = (row, key, normalize = num) => (hasStatValue(row?.[key]) ? normalize(row[key]) : null);

function mapScore(m, side) {
  let won = 0, lost = 0, roundsFor = 0, roundsAgainst = 0;
  (m.mapScores || []).filter(isPlayedMap).forEach((map) => {
    const own = num(side === "A" ? map.a : map.b), opp = num(side === "A" ? map.b : map.a);
    if (own > opp) won += 1; else lost += 1;
    roundsFor += own;
    roundsAgainst += opp;
  });
  return { mapsWon: won, mapsLost: lost, roundsFor, roundsAgainst };
}

// résultat "W" / "D" / "L" (null = inconnu) ; forfeit : "walkover" (forfait avant le match),
// "abandon" (en cours de match) ou null
function result(m, team) {
  return {
    result: team ? matchResultFor(m, team.id) : null,
    forfeit: isWalkover(m) ? "walkover" : isForfeit(m) ? "abandon" : null,
  };
}

export function playerMatchHistory(playerId, tournaments) {
  const elo = computeEloState(tournaments).players.get(playerId)?.history || [];
  const eloByMatch = new Map(elo.filter((h) => h.type === "match").map((h) => [h.matchId, h.delta]));
  const rows = [];
  // seulement les matchs du joueur (index central), dans l'ordre réel
  const index = dataIndex(tournaments);
  index.playerMatches(playerId).forEach(({ t, m, seq, participation: p }) => {
    const teamA = index.teamOf(t, m.teamAId);
    const teamB = index.teamOf(t, m.teamBId);
    const team = p.side === "A" ? teamA : teamB;
    const opponent = p.side === "A" ? teamB : teamA;
    // agents joués, dans l'ordre des maps, sans doublon
    const agents = [...new Set((m.mapScores || [])
      .filter((map, i) => isPlayedMap(map) && p.mapIndexes.includes(i))
      .map((map) => map.agents?.[playerId])
      .filter(Boolean))];
    const s = m.stats?.[playerId];
    rows.push({
      seq, matchId: m.id, label: m.label, date: m.date || t.date || "",
      tournamentId: t.id, tournamentName: t.name, tournamentType: t.type,
      teamName: team?.name || "?", teamKey: team ? orgKeyOf(team) : null,
      opponentName: opponent?.name || "?", opponentKey: opponent ? orgKeyOf(opponent) : null,
      ...result(m, team), ...mapScore(m, p.side), maps: p.maps, agents,
      rating: statOrNull(s, "rating"), acs: statOrNull(s, "acs"), kast: statOrNull(s, "kast", normPct),
      kill: statOrNull(s, "kill"), death: statOrNull(s, "death"), assist: statOrNull(s, "assist"),
      eloDelta: eloByMatch.has(m.id) ? eloByMatch.get(m.id) : null,
    });
  });
  return rows.reverse();
}

export function teamMatchHistory(teamKey, tournaments) {
  const elo = computeEloState(tournaments).teams.get(teamKey)?.history || [];
  const eloByMatch = new Map(elo.filter((h) => h.type === "match").map((h) => [h.matchId, h.delta]));
  const rows = [];
  // seulement les matchs de l'organisation (index central), dans l'ordre réel
  const index = dataIndex(tournaments);
  index.orgMatches(teamKey).forEach(({ t, m, seq }) => {
    const teamA = index.teamOf(t, m.teamAId);
    const teamB = index.teamOf(t, m.teamBId);
    const side = teamA && orgKeyOf(teamA) === teamKey ? "A" : teamB && orgKeyOf(teamB) === teamKey ? "B" : null;
    if (!side) return;
    const team = side === "A" ? teamA : teamB;
    const opponent = side === "A" ? teamB : teamA;
    const score = mapScore(m, side);
    rows.push({
      seq, matchId: m.id, label: m.label, date: m.date || t.date || "",
      tournamentId: t.id, tournamentName: t.name, tournamentType: t.type,
      teamName: team.name, opponentName: opponent?.name || "?", opponentKey: opponent ? orgKeyOf(opponent) : null,
      ...result(m, team), ...score, roundDiff: score.roundsFor - score.roundsAgainst,
      mapNames: (m.mapScores || []).filter(isPlayedMap).map((map) => map.map).filter(Boolean),
      // forfait avant le match : sans effet sur l'Elo (pas de « +0 »)
      eloDelta: eloByMatch.has(m.id) && !isWalkover(m) ? eloByMatch.get(m.id) : null,
    });
  });
  return rows.reverse();
}

// Filtres de l'historique (tournoi, agent, adversaire, résultat) ; valeur vide = pas de filtre
export function filterMatchHistory(rows, { tournamentId = "", agent = "", opponentKey = "", result = "" } = {}) {
  return rows.filter((r) => (!tournamentId || r.tournamentId === tournamentId)
    && (!agent || (r.agents || []).includes(agent))
    && (!opponentKey || r.opponentKey === opponentKey)
    && (!result || r.result === result));
}

// Options des filtres, à partir des lignes elles-mêmes
export function matchHistoryOptions(rows) {
  const tournaments = new Map(), opponents = new Map(), agents = new Map();
  rows.forEach((r) => {
    if (!tournaments.has(r.tournamentId)) tournaments.set(r.tournamentId, r.tournamentName);
    if (r.opponentKey && !opponents.has(r.opponentKey)) opponents.set(r.opponentKey, r.opponentName);
    (r.agents || []).forEach((a) => agents.set(a, (agents.get(a) || 0) + 1));
  });
  const byName = (a, b) => a[1].localeCompare(b[1], "fr", { sensitivity: "base" });
  return {
    tournaments: [...tournaments], // déjà du plus récent au plus ancien
    opponents: [...opponents].sort(byName),
    agents: [...agents].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([a]) => a),
    draws: rows.filter((r) => r.result === "D").length,
  };
}
