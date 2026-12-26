// Index central des données : accès direct à un tournoi, un match, un joueur, ou aux matchs
// d'un joueur ou d'une organisation, sans reparcourir toutes les listes.
//
// L'index est construit une fois par version des données : les tableaux sont remplacés (jamais
// modifiés en place) à chaque ajout ou modification, donc un cache par tableau suffit et se
// reconstruit tout seul quand les données changent.
import { chronologicalMatches, orgKeyOf } from "./elo.js";
import { computeParticipation } from "./participation.js";

const indexCache = new WeakMap();
const byIdCache = new WeakMap();

// Map id → élément d'une liste (joueurs, organisations…), mise en cache par tableau
export function byId(list) {
  if (!list) return new Map();
  let map = byIdCache.get(list);
  if (!map) {
    map = new Map(list.map((x) => [x.id, x]));
    byIdCache.set(list, map);
  }
  return map;
}

// index des tournois :
//   tournament(id) · match(id) → { tournament, match } · teamOf(tournament, teamId)
//   orgMatches(key) → [{ t, m, seq }] (ordre chronologique) · orgName(key) (dernier nom porté)
//   playerMatches(id) → [{ t, m, seq, participation }] (ordre chronologique, calculé à la 1re demande)
export function dataIndex(tournaments) {
  const list = tournaments || [];
  const cached = indexCache.get(list);
  if (cached) return cached;
  const tournamentsById = new Map();
  const matches = new Map();
  const teams = new Map(); // `${tournamentId}|${teamId}` → équipe
  list.forEach((t) => {
    tournamentsById.set(t.id, t);
    (t.teams || []).forEach((team) => teams.set(`${t.id}|${team.id}`, team));
    (t.matches || []).forEach((m) => matches.set(m.id, { tournament: t, match: m }));
  });
  const teamOf = (t, teamId) => (t && teamId ? teams.get(`${t.id}|${teamId}`) || null : null);

  const timeline = chronologicalMatches(list).map(({ t, m }, seq) => ({ t, m, seq }));
  const orgs = new Map();
  const orgNames = new Map();
  timeline.forEach((entry) => {
    const keys = new Set();
    [entry.m.teamAId, entry.m.teamBId].forEach((id) => {
      const team = teamOf(entry.t, id);
      if (team) keys.add(orgKeyOf(team));
    });
    keys.forEach((key) => {
      if (!orgs.has(key)) orgs.set(key, []);
      orgs.get(key).push(entry);
    });
  });
  // nom d'une organisation : celui de son équipe la plus récente (tournois dans l'ordre reçu)
  list.forEach((t) => (t.teams || []).forEach((team) => orgNames.set(orgKeyOf(team), team.name)));

  let players = null;
  const playerIndex = () => {
    if (players) return players;
    players = new Map();
    timeline.forEach((entry) => {
      const participation = computeParticipation(entry.m, teamOf(entry.t, entry.m.teamAId), teamOf(entry.t, entry.m.teamBId));
      participation.forEach((p, playerId) => {
        if (!p.side) return;
        if (!players.has(playerId)) players.set(playerId, []);
        players.get(playerId).push({ ...entry, participation: p });
      });
    });
    return players;
  };

  const index = {
    tournament: (id) => tournamentsById.get(id) || null,
    match: (id) => matches.get(id) || null,
    teamOf,
    timeline,
    orgMatches: (key) => orgs.get(key) || [],
    orgName: (key) => orgNames.get(key) || "",
    playerMatches: (id) => playerIndex().get(id) || [],
  };
  indexCache.set(list, index);
  return index;
}
