import { num, normPct, hasStatValue } from "./stats.js";
import { byId } from "./dataIndex.js";

// a match is BO3 if the winning side took exactly 2 maps, BO5 if it took exactly 3 —
// works whether it was a sweep or went the distance
export function classifyMatchFormat(mapScores) {
  if (!mapScores || mapScores.length === 0) return null;
  let winsA = 0, winsB = 0;
  mapScores.forEach((m) => {
    const a = num(m.a), b = num(m.b);
    if (a === 0 && b === 0) return;
    if (a > b) winsA++; else if (b > a) winsB++;
  });
  const maxWins = Math.max(winsA, winsB);
  if (maxWins === 2) return "BO3";
  if (maxWins === 3) return "BO5";
  return null;
}

// flattens every player-in-a-match stat line across all tournaments into BO3/BO5 buckets,
// each entry carrying enough context (tournament, match label, opponent) to trace the record
// MVP = meilleur Rating du match, toutes équipes confondues. MJ = meilleur Rating de l'équipe
// adverse au MVP. Égalité de Rating : KDA, puis ACS, puis KD diff, puis FK diff.
// Fiabilité : il faut un Rating pour au moins 80 % des joueurs du match (8 sur 10) ; sinon le
// MVP est indéterminé (status "undetermined") : un seul Rating saisi sur dix ne désigne personne.
// (5 titulaires par équipe ; moins si l'équipe a moins de joueurs inscrits)
export const MVP_CONFIG = { minRatedShare: 0.8, startersPerTeam: 5 };
const MVP_TIEBREAK = [
  (v) => num(v.rating),
  (v) => (num(v.death) > 0 ? (num(v.kill) + num(v.assist)) / num(v.death) : num(v.kill) + num(v.assist)),
  (v) => num(v.acs),
  (v) => num(v.kill) - num(v.death),
  (v) => num(v.fk) - num(v.fd),
];
const byMvpOrder = (a, b) => {
  for (const key of MVP_TIEBREAK) {
    const d = key(b.vals) - key(a.vals);
    if (Math.abs(d) > 1e-9) return d;
  }
  return 0;
};

export function computeMvpMj(matchStats, teamA, teamB = null, config = MVP_CONFIG) {
  // avec teamB connue, un joueur qui n'est dans aucune des deux équipes est ignoré
  const lines = Object.entries(matchStats || {})
    .filter(([pid]) => !teamB || teamA?.playerIds.includes(pid) || teamB.playerIds.includes(pid));
  const entries = lines
    .filter(([, vals]) => hasStatValue(vals?.rating))
    .map(([pid, vals]) => ({ pid, vals, onTeamA: !!teamA?.playerIds.includes(pid) }));
  if (entries.length === 0) return { mvpId: null, mjId: null, status: "none" };
  const starters = (team) => (team ? Math.min(config.startersPerTeam, team.playerIds.length) : config.startersPerTeam);
  const players = Math.max(starters(teamA) + starters(teamB), lines.length);
  if (entries.length < Math.ceil(config.minRatedShare * players - 1e-9)) {
    return { mvpId: null, mjId: null, status: "undetermined", rated: entries.length, players };
  }
  const mvp = [...entries].sort(byMvpOrder)[0];
  const opponents = entries.filter((e) => e.onTeamA !== mvp.onTeamA);
  const mj = opponents.length ? [...opponents].sort(byMvpOrder)[0] : null;
  return { mvpId: mvp.pid, mjId: mj?.pid || null, status: "confirmed" };
}

// Calculs par tournoi gardés en mémoire : les tournois ne sont jamais modifiés en place (une
// modification remplace l'objet du tournoi), donc modifier un match ne recalcule que son tournoi.
const perTournament = (compute) => {
  const cache = new WeakMap();
  return (t) => {
    let v = cache.get(t);
    if (v === undefined) { v = compute(t); cache.set(t, v); }
    return v;
  };
};

const tournamentMvpMj = perTournament((t) => {
  const counts = {};
  (t.matches || []).forEach((m) => {
    if (!m.stats || Object.keys(m.stats).length === 0) return;
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    const { mvpId, mjId } = computeMvpMj(m.stats, teamA, teamB);
    if (mvpId) { counts[mvpId] = counts[mvpId] || { mvp: 0, mj: 0 }; counts[mvpId].mvp += 1; }
    if (mjId) { counts[mjId] = counts[mjId] || { mvp: 0, mj: 0 }; counts[mjId].mj += 1; }
  });
  return counts;
});

// live tally across every recorded match, applied to the classement or not — same philosophy
// as the BO3/BO5 records, which also don't care about the "applied" toggle
export function computeMvpMjCounts(tournaments) {
  const counts = {};
  tournaments.forEach((t) => {
    Object.entries(tournamentMvpMj(t)).forEach(([id, c]) => {
      const total = counts[id] || (counts[id] = { mvp: 0, mj: 0 });
      total.mvp += c.mvp;
      total.mj += c.mj;
    });
  });
  return counts;
}

// lignes de records d'un tournoi (sans le nom du joueur, ajouté ensuite : une modification de
// joueur ne recalcule donc pas les records)
const tournamentRecordRows = perTournament((t) => {
  const rows = [];
  (t.matches || []).forEach((m) => {
    const format = classifyMatchFormat(m.mapScores);
    if (!format) return;
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    Object.entries(m.stats || {}).forEach(([playerId, vals]) => {
      const onTeamA = teamA?.playerIds.includes(playerId);
      const kill = num(vals.kill), death = num(vals.death), assist = num(vals.assist);
      const clutch = num(vals.clutch), clutchAttempt = num(vals.clutchAttempt);
      rows.push({ format, entry: {
        playerId,
        matchId: m.id,
        tournamentName: t.name,
        matchLabel: m.label,
        opponentName: (onTeamA ? teamB?.name : teamA?.name) || "",
        kill, death, assist,
        multiKill: num(vals.multiKill) || (num(vals.doubleKill) + num(vals.tripleKill) + num(vals.quadKill) + num(vals.ace)),
        acs: num(vals.acs),
        rating: hasStatValue(vals.rating) ? num(vals.rating) : null,
        kast: hasStatValue(vals.kast) ? normPct(vals.kast) : null,
        fk: num(vals.fk),
        fd: num(vals.fd),
        clutch, clutchAttempt,
        kd: death > 0 ? kill / death : kill,
        kda: death > 0 ? (kill + assist) / death : kill + assist,
        clutchPct: clutchAttempt > 0 ? (clutch / clutchAttempt) * 100 : 0,
      } });
    });
  });
  return rows;
});

export function collectMatchRecords(tournaments, players) {
  const buckets = { BO3: [], BO5: [] };
  const index = byId(players);
  tournaments.forEach((t) => {
    tournamentRecordRows(t).forEach(({ format, entry }) => {
      const player = index.get(entry.playerId);
      if (player) buckets[format].push({ ...entry, playerName: player.name });
    });
  });
  return buckets;
}

// match-level (not player-level) records: which BO3/BO5 went the longest or shortest, by rounds
const tournamentDurations = perTournament((t) => {
  const rows = [];
  (t.matches || []).forEach((m) => {
    const format = classifyMatchFormat(m.mapScores);
    if (!format) return;
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    const totalRounds = (m.mapScores || []).reduce((s, ms) => s + num(ms.a) + num(ms.b), 0);
    rows.push({ format, entry: { matchId: m.id, tournamentName: t.name, matchLabel: m.label, teamAName: teamA?.name || "?", teamBName: teamB?.name || "?", totalRounds } });
  });
  return rows;
});

export function collectMatchDurationRecords(tournaments) {
  const buckets = { BO3: [], BO5: [] };
  tournaments.forEach((t) => tournamentDurations(t).forEach(({ format, entry }) => buckets[format].push(entry)));
  return buckets;
}

// for single-match records: Death and FD are bad stats — the lowest value is the "record"
export const RECORD_LOWER_BETTER = new Set(["death", "fd"]);

// picks the standout entry for a stat: highest for most fields, lowest for Death/FD.
// ties on Clutch % are broken by who actually won/lost more clutches, not just the percentage.
export function validRecordEntries(entries, field) {
  return entries.filter((entry) => entry[field.key] !== null && entry[field.key] !== undefined && entry[field.key] !== "");
}

export function pickBest(entries, field) {
  const valid = validRecordEntries(entries, field);
  const lowerIsBetter = RECORD_LOWER_BETTER.has(field.key);
  return [...valid].sort((a, b) => {
    const diff = lowerIsBetter ? a[field.key] - b[field.key] : b[field.key] - a[field.key];
    if (diff !== 0) return diff;
    if (field.key === "clutchPct") return b.clutch - a.clutch;
    return 0;
  })[0];
}
export function pickWorst(entries, field) {
  const valid = validRecordEntries(entries, field);
  const lowerIsBetter = RECORD_LOWER_BETTER.has(field.key);
  return [...valid].sort((a, b) => {
    const diff = lowerIsBetter ? b[field.key] - a[field.key] : a[field.key] - b[field.key];
    if (diff !== 0) return diff;
    if (field.key === "clutchPct") return b.clutchAttempt - a.clutchAttempt;
    return 0;
  })[0];
}
