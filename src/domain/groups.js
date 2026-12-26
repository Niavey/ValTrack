import { num } from "./stats.js";
import { isPlayedMap } from "./participation.js";
import { matchWinnerTeamId, isDraw, isWalkover } from "./elo.js";
import { parseStage, poolLetter, GROUP_WORDS } from "./bracket.js";
import { groupsPhaseOf } from "./phases.js";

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
function matchLine(m) {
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

const mainKey = (r) => [r.points, r.mapsW - r.mapsL, r.roundsW - r.roundsL];
const cmpKeys = (x, y) => { for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return y[i] - x[i]; return 0; };

// classement : points, différence de maps, différence de rounds, puis face-à-face entre équipes à égalité
function rank(rows, matches) {
  const sorted = [...rows].sort((x, y) => cmpKeys(mainKey(x), mainKey(y)));
  const out = [];
  for (let i = 0; i < sorted.length;) {
    let j = i + 1;
    while (j < sorted.length && cmpKeys(mainKey(sorted[i]), mainKey(sorted[j])) === 0) j += 1;
    const tied = sorted.slice(i, j);
    if (tied.length > 1) {
      // mini-classement sur les seuls matchs entre les équipes à égalité
      const ids = new Set(tied.map((r) => r.teamId));
      const mini = new Map(tied.map((r) => [r.teamId, { ...emptyRow({ id: r.teamId, name: r.name }) }]));
      matches.filter((m) => ids.has(m.teamAId) && ids.has(m.teamBId)).forEach((m) => addLine(mini, m, matchLine(m)));
      tied.sort((x, y) => cmpKeys(mainKey(mini.get(x.teamId)), mainKey(mini.get(y.teamId))) || x.name.localeCompare(y.name, "fr"));
    }
    out.push(...tied);
    i = j;
  }
  return out.map((r, i) => ({ ...r, rank: i + 1, mapDiff: r.mapsW - r.mapsL, roundDiff: r.roundsW - r.roundsL }));
}

// pays d'une équipe : celui de la majorité (au moins 60 %) de ses joueurs dont la nationalité est connue
export function teamCountry(team, playersById) {
  const counts = new Map();
  let known = 0;
  (team.playerIds || []).forEach((id) => {
    const code = playersById.get(id)?.nationality;
    if (!code) return;
    known += 1;
    counts.set(code, (counts.get(code) || 0) + 1);
  });
  const [code, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] || [];
  return code && n / known >= 0.6 ? code : null;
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
// chaque ligne : stats, rang, status (qualified | eliminated | null), country (code ou null)
export function buildGroupStandings(t, players = []) {
  const qualifiers = groupsPhaseOf(t)?.qualifiers || null;
  const playersById = new Map(players.map((p) => [p.id, p]));
  const playoffTeams = new Set();
  (t.matches || []).forEach((m) => {
    const stage = parseStage(m.label).stage;
    if (stage !== "group" && stage !== "swiss") [m.teamAId, m.teamBId].forEach((id) => id && playoffTeams.add(id));
  });
  const pools = new Map();
  (t.matches || []).forEach((m) => {
    const pool = groupOf(m.label);
    if (pool === null) return;
    if (!pools.has(pool)) pools.set(pool, []);
    pools.get(pool).push(m);
  });
  return [...pools.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([pool, matches]) => {
    const rows = new Map();
    matches.forEach((m) => [m.teamAId, m.teamBId].forEach((id) => {
      const team = t.teams.find((x) => x.id === id);
      if (team && !rows.has(id)) rows.set(id, { ...emptyRow(team), country: teamCountry(team, playersById) });
    }));
    matches.forEach((m) => addLine(rows, m, matchLine(m)));
    return { pool, title: pool ? `Poule ${pool}` : "Phase de groupes", rows: rank([...rows.values()], matches).map((r) => ({
      ...r, status: poolStatus(r, t.teams.find((x) => x.id === r.teamId), playoffTeams, qualifiers, playoffTeams.size > 0 || !!t.finished),
    })), matches: matches.length, qualifiers };
  });
}
