import { num } from "./stats.js";
import { isPlayedMap } from "./participation.js";
import { matchWinnerTeamId, isDraw, isWalkover } from "./elo.js";
import { parseStage, poolLetter, GROUP_WORDS } from "./bracket.js";
import { groupsPhaseOf } from "./phases.js";
import { teamNation } from "./teamNation.js";
import { sortTournamentMatches } from "./matchOrder.js";

// Classement de la phase de groupes, déduit de l'étiquette des matchs :
//   « Poule A — J1 », « Groupe B », « Group C » → poule A, B, C
//   « Groupe — J1 » (sans lettre) → poule unique
// Rien n'est stocké : renommer un match suffit à le changer de poule.

export const GROUP_POINTS = { win: 3, draw: 1, loss: 0 };
// forfait sans map jouée : compté comme une victoire 2-0 en maps, sans rounds
export const WALKOVER_MAPS = 2;

const normalize = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// poule d'un match : "A", "B"… ; "" pour la poule unique ; null si ce n'est pas un match de poule
export function groupOf(label) {
  if (parseStage(label).stage !== "group") return null;
  if (!GROUP_WORDS.test(normalize(label))) return null;
  return poolLetter(label);
}

const emptyRow = (team) => ({
  teamId: team.id, name: team.name, eliminated: !!team.eliminated,
  played: 0, wins: 0, draws: 0, losses: 0, mapsW: 0, mapsL: 0, roundsW: 0, roundsL: 0, points: 0,
});

// résultat d'un match pour le classement : maps et rounds de chaque équipe, vainqueur
export function matchLine(m) {
  const played = (m.mapScores || []).filter(isPlayedMap);
  let mapsA = 0, mapsB = 0, roundsA = 0, roundsB = 0;
  played.forEach((map) => {
    const a = num(map.a), b = num(map.b);
    roundsA += a; roundsB += b;
    if (a > b) mapsA += 1; else if (b > a) mapsB += 1;
  });
  const winner = matchWinnerTeamId(m);
  if (isWalkover(m) && winner) {
    if (winner === m.teamAId) mapsA = WALKOVER_MAPS; else mapsB = WALKOVER_MAPS;
  }
  return { mapsA, mapsB, roundsA, roundsB, winner, draw: isDraw(m) };
}

function addLine(rows, m, line) {
  const a = rows.get(m.teamAId), b = rows.get(m.teamBId);
  if (!a || !b) return;
  const apply = (row, mapsW, mapsL, roundsW, roundsL, res) => {
    row.played += 1;
    row.mapsW += mapsW; row.mapsL += mapsL; row.roundsW += roundsW; row.roundsL += roundsL;
    row[res] += 1;
    row.points += GROUP_POINTS[res === "wins" ? "win" : res === "draws" ? "draw" : "loss"];
  };
  const resA = line.draw ? "draws" : line.winner === m.teamAId ? "wins" : line.winner === m.teamBId ? "losses" : null;
  const resB = line.draw ? "draws" : line.winner === m.teamBId ? "wins" : line.winner === m.teamAId ? "losses" : null;
  if (!resA || !resB) return; // résultat inconnu : pas compté
  apply(a, line.mapsA, line.mapsB, line.roundsA, line.roundsB, resA);
  apply(b, line.mapsB, line.mapsA, line.roundsB, line.roundsA, resB);
}

const cmpKeys = (x, y) => { for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return y[i] - x[i]; return 0; };
const diffKey = (r) => [r.mapsW - r.mapsL, r.roundsW - r.roundsL];

// regroupe des lignes déjà triées par une valeur, en paquets de valeur égale
function chunks(rows, value) {
  const out = [];
  rows.forEach((r) => {
    const last = out[out.length - 1];
    if (last && value(last[0]) === value(r)) last.push(r); else out.push([r]);
  });
  return out;
}

// départage des équipes à égalité de points :
// 1. face-à-face : points sur leurs seuls matchs entre elles (à deux : le vainqueur de leur match) ;
//    si cela sépare une partie du groupe, le face-à-face est rejoué entre celles qui restent à égalité
// 2. différence de maps, puis de rounds, sur toute la poule ; 3. ordre alphabétique
function breakTie(tied, matches) {
  if (tied.length < 2) return tied;
  const ids = new Set(tied.map((r) => r.teamId));
  const mini = new Map(tied.map((r) => [r.teamId, emptyRow({ id: r.teamId, name: r.name })]));
  matches.filter((m) => ids.has(m.teamAId) && ids.has(m.teamBId)).forEach((m) => addLine(mini, m, matchLine(m)));
  const h2h = (r) => mini.get(r.teamId).points;
  const groups = chunks([...tied].sort((x, y) => h2h(y) - h2h(x)), h2h);
  if (groups.length > 1) return groups.flatMap((g) => breakTie(g, matches));
  return [...tied].sort((x, y) => cmpKeys(diffKey(x), diffKey(y)) || x.name.localeCompare(y.name, "fr"));
}

// classement : points, face-à-face entre équipes à égalité, différence de maps, de rounds
function rank(rows, matches) {
  const byPoints = [...rows].sort((x, y) => y.points - x.points);
  const out = chunks(byPoints, (r) => r.points).flatMap((g) => breakTie(g, matches));
  return out.map((r, i) => ({ ...r, rank: i + 1, mapDiff: r.mapsW - r.mapsL, roundDiff: r.roundsW - r.roundsL }));
}

// statut d'une équipe à l'issue des poules : « qualified » | « eliminated » | null
// - nombre de qualifiés par poule réglé : les N premiers sont qualifiés ; les suivants sont éliminés
//   dès que la suite du tournoi a commencé (ou qu'il est terminé, ou que l'équipe est marquée éliminée)
// - sinon : qualifiée si elle joue un match après les poules, éliminée si marquée éliminée
function poolStatus(row, team, playoffTeams, qualifiers, phaseOver) {
  if (playoffTeams.has(team.id)) return "qualified";
  if (qualifiers) {
    if (row.rank <= qualifiers) return "qualified";
    return team.eliminated || phaseOver ? "eliminated" : null;
  }
  return team.eliminated ? "eliminated" : null;
}

// tables des poules d'un tournoi : [{ pool, title, rows, matches }], poules dans l'ordre alphabétique
// chaque ligne : stats, rang, status (qualified | eliminated | null), nation (voir teamNation.js)
// opts (phase d'un tournoi) : { scoped: tous les matchs donnés sont des matchs de poule,
//   qualifiers: qualifiés par poule, nextTeams: équipes présentes dans les phases suivantes }
export function buildGroupStandings(t, players = [], opts = {}) {
  const qualifiers = (opts.scoped ? opts.qualifiers : groupsPhaseOf(t)?.qualifiers) || null;
  const playersById = new Map(players.map((p) => [p.id, p]));
  let playoffTeams = opts.nextTeams;
  if (!playoffTeams) {
    playoffTeams = new Set();
    (t.matches || []).forEach((m) => {
      const stage = parseStage(m.label).stage;
      if (stage !== "group" && stage !== "swiss") [m.teamAId, m.teamBId].forEach((id) => id && playoffTeams.add(id));
    });
  }
  const pools = new Map();
  (t.matches || []).forEach((m) => {
    const pool = opts.scoped ? poolLetter(m.label) : groupOf(m.label);
    if (pool === null) return;
    if (!pools.has(pool)) pools.set(pool, []);
    pools.get(pool).push(m);
  });
  return [...pools.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([pool, matches]) => {
    const rows = new Map();
    matches.forEach((m) => [m.teamAId, m.teamBId].forEach((id) => {
      const team = t.teams.find((x) => x.id === id);
      if (team && !rows.has(id)) rows.set(id, { ...emptyRow(team), nation: teamNation(team, playersById) });
    }));
    matches.forEach((m) => addLine(rows, m, matchLine(m)));
    return { pool, title: pool ? `Poule ${pool}` : "Phase de groupes", rows: rank([...rows.values()], matches).map((r) => ({
      ...r, status: poolStatus(r, t.teams.find((x) => x.id === r.teamId), playoffTeams, qualifiers, playoffTeams.size > 0 || !!t.finished),
    })), matches: matches.length, games: poolGames(t, matches), qualifiers };
  });
}

// matchs d'une poule, du plus récent au plus ancien : équipes, score en maps, vainqueur
function poolGames(t, matches) {
  const name = (id) => t.teams.find((x) => x.id === id)?.name || "?";
  return sortTournamentMatches(matches, t.date).reverse().map((m) => {
    const line = matchLine(m);
    return {
      matchId: m.id, label: m.fullLabel || m.label, date: m.date || "", winnerId: line.winner || null,
      draw: line.draw, walkover: isWalkover(m),
      a: { id: m.teamAId, name: name(m.teamAId), score: line.mapsA },
      b: { id: m.teamBId, name: name(m.teamBId), score: line.mapsB },
    };
  });
}
