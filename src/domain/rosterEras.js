import { isTournamentWinner } from "./winners.js";
import { num } from "./stats.js";
import { computeParticipation, isPlayedMap } from "./participation.js";
import { chronologicalTournaments, computeEloState, matchResultFor, orgKeyOf } from "./elo.js";
import { effectiveMatchIgl } from "./igl.js";

// Rosters et IGL d'une équipe, époque par époque
// ------------------------------------------------------------------
// Pour chaque tournoi joué par l'organisation :
//   - roster : joueurs ayant joué au moins CORE_SHARE de ses maps (compos de map, sinon stats) ;
//     un remplaçant ponctuel n'en fait donc pas partie. Sans compo ni stats : effectif inscrit.
//   - IGL : celui qui a mené le plus de maps (IGL coché dans le match, sinon IGL du tournoi).
// Une nouvelle époque commence quand le roster ou l'IGL change d'un tournoi au suivant. Un IGL
// inconnu n'est pas un changement ; un tournoi sans compos est comparé à son effectif inscrit.
export const ERAS_CONFIG = {
  coreShare: 0.5,  // part des maps de l'équipe à jouer pour faire partie du roster du tournoi
  fewMatches: 5,   // en dessous, la comparaison avant / après est signalée « peu de matchs »
};

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const emptyRecord = () => ({ matches: 0, wins: 0, draws: 0, losses: 0, mapsWon: 0, mapsLost: 0, ratingSum: 0, ratingCount: 0, eloChange: 0 });
const addRecord = (into, r) => Object.keys(into).forEach((k) => { into[k] += r[k]; });

// un tournoi de l'équipe : roster, IGL, bilan
function tournamentEntry(t, team, eloHistory, config) {
  const maps = new Map(); // playerId → maps jouées
  const iglMaps = new Map(); // playerId → maps menées
  let teamMaps = 0;
  const record = emptyRecord();
  (t.matches || []).forEach((m) => {
    if (m.teamAId !== team.id && m.teamBId !== team.id) return;
    const side = m.teamAId === team.id ? "A" : "B";
    const res = matchResultFor(m, team.id);
    if (!res) return;
    record.matches += 1;
    if (res === "W") record.wins += 1;
    if (res === "D") record.draws += 1;
    if (res === "L") record.losses += 1;
    const played = (m.mapScores || []).filter(isPlayedMap);
    played.forEach((map) => {
      const own = num(side === "A" ? map.a : map.b), opp = num(side === "A" ? map.b : map.a);
      if (own > opp) record.mapsWon += 1; else record.mapsLost += 1;
    });
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    const participation = computeParticipation(m, teamA, teamB);
    const own = [...participation].filter(([, p]) => p.side === side);
    if (own.length) {
      teamMaps += played.length;
      own.forEach(([id, p]) => maps.set(id, (maps.get(id) || 0) + p.maps));
    }
    own.forEach(([id]) => {
      const rating = m.stats?.[id]?.rating;
      if (rating !== "" && rating !== undefined && rating !== null && Number.isFinite(Number(rating))) { record.ratingSum += Number(rating); record.ratingCount += 1; }
    });
    const leader = effectiveMatchIgl(m, teamA, teamB)[side];
    if (leader) iglMaps.set(leader, (iglMaps.get(leader) || 0) + Math.max(1, played.length));
  });
  if (!record.matches) return null;
  record.eloChange = eloHistory.filter((h) => h.tournamentId === t.id && h.type === "match").reduce((s, h) => s + num(h.delta), 0);
  const lineupsKnown = teamMaps > 0;
  const core = lineupsKnown
    ? [...maps].filter(([, n]) => n >= teamMaps * config.coreShare).sort((a, b) => b[1] - a[1]).map(([id]) => id)
    : [...team.playerIds];
  const igl = [...iglMaps].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  return {
    tournamentId: t.id, tournamentName: t.name, type: t.type, date: t.date || "",
    title: Boolean(t.finished && isTournamentWinner(t, team.id)),
    core, registered: [...team.playerIds], lineupsKnown, igl, record,
  };
}

// même roster ? un tournoi sans compos est comparé à son effectif inscrit (qui peut compter un
// remplaçant de plus)
function sameRoster(era, entry) {
  // roster inconnu (ni compos, ni effectif inscrit) : pas un changement
  if (!era.core.length || !entry.core.length) return true;
  if (era.lineupsKnown && entry.lineupsKnown) return sameSet(era.core, entry.core);
  if (era.lineupsKnown) return era.core.every((id) => entry.registered.includes(id));
  if (entry.lineupsKnown) return entry.core.every((id) => era.registered.includes(id));
  return sameSet(era.core, entry.core);
}

const rates = (r) => ({
  winRate: r.matches ? r.wins / r.matches : null,
  mapRate: r.mapsWon + r.mapsLost ? r.mapsWon / (r.mapsWon + r.mapsLost) : null,
  rating: r.ratingCount ? r.ratingSum / r.ratingCount : null,
});

// époques dans l'ordre chronologique :
// [{ index, from, to, tournaments[], core[], lineupsKnown, igl, record, titles[], ...rates,
//    change: null | { added[], removed[], iglFrom, iglTo, before, after, few } }]
export function rosterEras(key, tournaments, config = ERAS_CONFIG) {
  const eloHistory = computeEloState(tournaments).teams.get(key)?.history || [];
  const entries = [];
  chronologicalTournaments(tournaments).forEach((t) => {
    const team = t.teams.find((x) => orgKeyOf(x) === key);
    const entry = team && tournamentEntry(t, team, eloHistory, config);
    if (entry) entries.push(entry);
  });
  const eras = [];
  entries.forEach((e) => {
    const era = eras[eras.length - 1];
    const iglChanged = era && era.igl && e.igl && era.igl !== e.igl;
    if (era && !iglChanged && sameRoster(era, e)) {
      era.tournaments.push(e);
      addRecord(era.record, e.record);
      if (!era.igl && e.igl) era.igl = e.igl;
      if ((!era.lineupsKnown && e.lineupsKnown) || (!era.core.length && e.core.length)) {
        era.core = e.core; era.registered = e.registered; era.lineupsKnown = e.lineupsKnown;
      }
      if (e.date) era.to = e.date;
      return;
    }
    const record = emptyRecord();
    addRecord(record, e.record);
    eras.push({ index: eras.length, from: e.date, to: e.date, tournaments: [e], core: e.core, registered: e.registered, lineupsKnown: e.lineupsKnown, igl: e.igl, record });
  });
  return eras.map((era, i) => {
    const out = { ...era, titles: era.tournaments.filter((e) => e.title), ...rates(era.record), change: null };
    delete out.registered;
    const prev = eras[i - 1];
    if (prev) {
      const before = rates(prev.record), after = rates(era.record);
      out.change = {
        added: era.core.filter((id) => !prev.core.includes(id)),
        removed: prev.core.filter((id) => !era.core.includes(id)),
        iglFrom: prev.igl && era.igl && prev.igl !== era.igl ? prev.igl : null,
        iglTo: prev.igl && era.igl && prev.igl !== era.igl ? era.igl : null,
        before, after,
        few: prev.record.matches < config.fewMatches || era.record.matches < config.fewMatches,
      };
    }
    return out;
  });
}
