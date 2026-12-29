import { winnerTeams } from "./winners.js";
import { num, currentTeam, isFreeAgent } from "./stats.js";
import { computeParticipation, playedMaps } from "./participation.js";

// Elo individuel des joueurs
// ------------------------------------------------------------------
// Chaque joueur a son propre Elo, qu'il garde en changeant d'équipe. L'Elo d'une équipe est la
// moyenne de ses 5 joueurs principaux. Tout est recalculé à chaque affichage en rejouant les
// matchs dans l'ordre chronologique (tournois par date, matchs dans l'ordre de saisie) : changer
// un réglage ci-dessous s'applique donc immédiatement à tout l'historique, sans migration.
export const ELO_CONFIG = {
  start: 1000,          // Elo d'un nouveau joueur
  min: 0,
  max: Infinity,        // pas de plafond : un joueur au sommet continue de gagner (le calcul limite déjà
                        // les gains face à des adversaires plus faibles)
  k: 48,                // amplitude d'un match "normal"
  scale: 400,           // écart d'Elo pour lequel le favori a ~91 % de chances
  stompWeight: 0.65,    // 13-0 partout → gain/perte x1,65
  // coefficient selon la part des maps jouées : 1/3 → 0,60 · 2/3 → 0,80 · 3/3 → 1,00
  participationFloor: 0.4,
  // bonus/malus selon le Rating comparé à la moyenne de son équipe sur le match
  ratingSensitivity: 0.5, // Rating 20 % au-dessus de la moyenne → +10 %
  ratingCap: 0.10,        // effet plafonné à ±10 %
  // bonus de victoire en tournoi : un Split VCT rapporte deux fois plus qu'un Split T2
  tournamentBonus: { "Split T2": 15, Split: 30, Masters: 60, Champions: 100, Autre: 20 },
  mainPlayers: 5,         // nombre de joueurs comptés dans l'Elo d'une équipe
};

export const ELO_START = ELO_CONFIG.start;
export const ELO_MIN = ELO_CONFIG.min;
export const ELO_MAX = ELO_CONFIG.max;
export const ELO_K = ELO_CONFIG.k;
export const ELO_SCALE = ELO_CONFIG.scale;
export const TOURNAMENT_ELO_BONUS = ELO_CONFIG.tournamentBonus;

export function clampElo(v) {
  return Math.max(ELO_MIN, Math.min(ELO_MAX, v));
}

// Résultat d'un match (champ m.outcome) :
//   ""        normal : vainqueur choisi, sinon déduit du score des maps
//   "draw"    match nul : aucun vainqueur (ex. BO2 terminé 1-1)
//   "forfeit" forfait ou abandon : m.winnerTeamId = l'équipe qui n'a PAS abandonné.
//             Sans aucune map jouée = forfait avant le match (sans effet sur l'Elo) ;
//             avec des maps jouées = abandon en cours de match (compte comme une victoire normale).
export const OUTCOME_DRAW = "draw";
export const OUTCOME_FORFEIT = "forfeit";
export const isDraw = (m) => m?.outcome === OUTCOME_DRAW;
export const isForfeit = (m) => m?.outcome === OUTCOME_FORFEIT && Boolean(m.winnerTeamId);
// forfait avant le match : aucune map jouée
export const isWalkover = (m) => isForfeit(m) && playedMaps(m.mapScores).length === 0;

// which team won a match: explicit winnerTeamId if set, otherwise inferred from the map score
export function matchWinnerTeamId(m) {
  if (isDraw(m)) return null;
  if (m.winnerTeamId) return m.winnerTeamId;
  if (!m.mapScores || m.mapScores.length === 0) return null;
  let winsA = 0, winsB = 0;
  m.mapScores.forEach((s) => {
    const a = num(s.a), b = num(s.b);
    if (a === 0 && b === 0) return;
    if (a > b) winsA++; else if (b > a) winsB++;
  });
  if (winsA === winsB) return null;
  return winsA > winsB ? m.teamAId : m.teamBId;
}

// Résultat d'une équipe sur un match : "W" victoire, "D" nul, "L" défaite, null inconnu
export function matchResultFor(m, teamId) {
  if (!teamId || (teamId !== m.teamAId && teamId !== m.teamBId)) return null;
  if (isDraw(m)) return "D";
  const winnerId = matchWinnerTeamId(m);
  if (!winnerId) return null;
  return winnerId === teamId ? "W" : "L";
}

// Taux de victoire d'un bilan { wins, losses } : un nul ne compte ni en victoire ni en défaite.
// null = aucun match gagné ou perdu.
export const winRateOf = ({ wins = 0, losses = 0 } = {}) => (wins + losses ? wins / (wins + losses) : null);

// Lettre et mot d'un résultat, pour l'affichage : V / N / D
export const RESULT_LETTER = { W: "V", D: "N", L: "D" };
export const RESULT_WORD = { W: "Victoire", D: "Match nul", L: "Défaite" };
export const resultWord = (r) => RESULT_WORD[r] || "Match";

// replays every recorded match (applied to the classement or not) in chronological order —
// tournaments sorted by date, matches in the order they were added within each tournament
export function getStompMultiplier(mapScores) {
  if (!mapScores || mapScores.length === 0) return 1;

  let roundsA = 0;
  let roundsB = 0;
  mapScores.forEach((map) => {
    roundsA += num(map.a);
    roundsB += num(map.b);
  });

  const totalRounds = roundsA + roundsB;
  if (totalRounds === 0) return 1;

  const roundDiff = Math.abs(roundsA - roundsB);
  const dominance = roundDiff / totalRounds;
  return 1 + dominance * ELO_CONFIG.stompWeight;
}

export function participationCoefficient(mapsPlayed, totalMaps, config = ELO_CONFIG) {
  if (!totalMaps || !mapsPlayed) return 1; // ancien match sans détail des maps
  const share = Math.min(1, mapsPlayed / totalMaps);
  return config.participationFloor + (1 - config.participationFloor) * share;
}

// +x % pour une bonne perf, −x % pour une mauvaise, par rapport au Rating moyen de son équipe
export function ratingAdjustment(playerRating, teamAverageRating, config = ELO_CONFIG) {
  if (playerRating === null || !teamAverageRating) return 0;
  const raw = (playerRating / teamAverageRating - 1) * config.ratingSensitivity;
  return Math.max(-config.ratingCap, Math.min(config.ratingCap, raw));
}

function hasRating(v) {
  return v !== "" && v !== undefined && v !== null && !Number.isNaN(Number(String(v).replace(",", ".")));
}

// Ordre de rejeu : tournois datés par date ; un tournoi SANS date est considéré comme le plus
// récent (en cours de saisie) et passe donc après. À date égale, l'ordre de chargement est
// conservé (tri stable), et les matchs restent dans leur ordre de création.
export function chronologicalTournaments(tournaments) {
  return [...(tournaments || [])].sort((a, b) => {
    if (!a.date && !b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return a.date.localeCompare(b.date);
  });
}

// ---------- chronologie unique de tous les matchs ----------
// Les tournois peuvent se chevaucher (un Masters pendant un Split) : on ne rejoue donc pas un
// tournoi entier avant le suivant, mais tous les matchs dans l'ordre de leurs dates.
// Événements : { kind: "match", t, m } et { kind: "close", t } (fin du tournoi : bonus de
// victoire, photo du classement). Tri : date (vide = le plus récent, comme pour les tournois),
// puis ordre des tournois, puis match avant clôture, puis ordre des matchs dans le tournoi.
const NO_DATE = "\uffff";
const timelineCache = new WeakMap();

export function chronologicalEvents(tournaments) {
  const key = tournaments || [];
  if (!timelineCache.has(key)) timelineCache.set(key, buildTimeline(key));
  return timelineCache.get(key);
}

function buildTimeline(tournaments) {
  const events = [];
  chronologicalTournaments(tournaments).forEach((t, tIndex) => {
    let last = t.date || NO_DATE;
    (t.matches || []).forEach((m, mIndex) => {
      const date = m.date || t.date || NO_DATE;
      if (date > last) last = date;
      events.push({ kind: "match", t, m, date, tIndex, order: mIndex });
    });
    // clôture : à la date du dernier match du tournoi
    events.push({ kind: "close", t, date: last, tIndex, order: Infinity });
  });
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.tIndex - b.tIndex || a.order - b.order);
}

// Matchs dans l'ordre chronologique global : [{ t, m }]
export function chronologicalMatches(tournaments) {
  return chronologicalEvents(tournaments).filter((e) => e.kind === "match");
}

// Ce qui s'est passé AVANT un match (ou avant la fin d'un tournoi si matchId est vide) :
// renvoie isBefore(tournamentId, matchId?) pour limiter une suggestion aux données
// antérieures. Sans matchId, un élément du tournoi lui-même (IGL d'équipe) ne compte pas.
export function beforeFilter(tournaments, { tournamentId, matchId } = {}) {
  if (!tournamentId) return () => true;
  const order = chronologicalTournaments(tournaments);
  const index = new Map(order.map((t, i) => [t.id, i]));
  const ti = index.get(tournamentId);
  if (ti === undefined) return () => true;
  const target = order[ti];
  const mi = matchId ? (target.matches || []).findIndex((m) => m.id === matchId) : -1;
  const matchIndex = new Map((target.matches || []).map((m, i) => [m.id, i]));
  return (tId, mId) => {
    const i = index.get(tId);
    if (i === undefined || i > ti) return false;
    if (i < ti) return true;
    if (!mId) return false;
    if (mi === -1) return true; // nouveau match : tous ceux déjà saisis dans le tournoi
    return (matchIndex.get(mId) ?? Infinity) < mi;
  };
}

// Part des maps du tournoi jouées par chaque joueur avec une équipe donnée (0 à 1).
// Sert à pondérer le bonus de victoire : un remplaçant qui n'a rien joué ne prend rien.
export function tournamentParticipation(t, team) {
  let teamMaps = 0;
  const played = new Map();
  (t.matches || []).forEach((m) => {
    if (m.teamAId !== team.id && m.teamBId !== team.id) return;
    const side = m.teamAId === team.id ? "A" : "B";
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    const participation = computeParticipation(m, teamA, teamB);
    const matchMaps = Math.max(1, playedMaps(m.mapScores).length);
    teamMaps += matchMaps;
    participation.forEach((p, id) => {
      if (p.side !== side) return;
      played.set(id, (played.get(id) || 0) + (p.maps || matchMaps));
    });
  });
  // aucun match enregistré pour cette équipe : on ne sait rien, tout le roster compte
  if (teamMaps === 0) return new Map(team.playerIds.map((id) => [id, 1]));
  return new Map(team.playerIds.map((id) => [id, Math.min(1, (played.get(id) || 0) / teamMaps)]));
}

// Identité d'une équipe dans le temps : son organisation si elle est rattachée à une, sinon
// son nom (casse et espaces ignorés), comme avant l'étape C.
export function orgKeyOf(team) {
  if (team?.organizationId) return team.organizationId;
  return "name:" + String(team?.name || "").trim().toLowerCase();
}

// Rejoue tous les matchs et renvoie :
//   players : Map playerId → { elo, history[] }
//   teams   : Map nom d'équipe (minuscules) → { name, history[] }  (historique au niveau équipe)
// Cache : rejouer tout l'historique coûte cher, et le même état est demandé par le classement,
// les pages équipe, les badges de Légende… Les données React étant immuables (un nouveau
// tableau à chaque modification), le tableau des tournois sert de clé : toute modification
// produit un nouveau tableau, donc un nouveau calcul.
const eloStateCache = new WeakMap();

export function computeEloState(tournaments, config = ELO_CONFIG) {
  const key = tournaments || [];
  const cached = eloStateCache.get(key);
  if (cached && cached.config === config) return cached.result;
  const result = computeEloStateUncached(tournaments, config);
  eloStateCache.set(key, { config, result });
  return result;
}

function computeEloStateUncached(tournaments, config) {
  const clamp = (v) => Math.max(config.min, Math.min(config.max, v));
  const players = new Map();
  const teams = new Map();
  // en plus de l'historique, chaque joueur garde à jour son meilleur Elo, son nombre de matchs et
  // sa dernière équipe : les photos de fin de tournoi n'ont plus à relire tout l'historique
  const playerEntry = (id) => {
    if (!players.has(id)) players.set(id, { elo: config.start, history: [], peak: -Infinity, matchCount: 0, lastTeamName: "", lastOrgKey: null });
    return players.get(id);
  };
  const record = (entry, h) => {
    entry.history.push(h);
    entry.peak = Math.max(entry.peak, h.eloAfter);
    if (h.type === "match") { entry.matchCount += 1; entry.lastTeamName = h.teamName || ""; entry.lastOrgKey = h.orgKey || null; }
  };
  const teamEntry = (team) => {
    const key = orgKeyOf(team);
    if (!teams.has(key)) teams.set(key, { name: team.name, history: [] });
    teams.get(key).name = team.name; // garde le dernier nom utilisé
    return teams.get(key);
  };

  const replayMatch = (t, m) => {
    const teamA = t.teams.find((x) => x.id === m.teamAId);
    const teamB = t.teams.find((x) => x.id === m.teamBId);
    if (!teamA || !teamB) return;
    const resultA = matchResultFor(m, teamA.id);
    if (!resultA) return;
    const forfeit = isForfeit(m);

    const totalMaps = playedMaps(m.mapScores).length;
    const participation = computeParticipation(m, teamA, teamB);
    const sides = { A: teamA, B: teamB };
    const lineup = {};
    for (const side of ["A", "B"]) {
      let ids = [...participation.entries()].filter(([, p]) => p.side === side).map(([id, p]) => ({ id, maps: p.maps }));
      // match sans stats ni compo : on prend l'effectif de l'équipe
      if (ids.length === 0) ids = sides[side].playerIds.map((id) => ({ id, maps: 0 }));
      lineup[side] = ids;
    }
    if (lineup.A.length === 0 || lineup.B.length === 0) return;

    // force de chaque équipe = moyenne des Elo, pondérée par les maps jouées
    const strength = (ids) => {
      let sum = 0, weight = 0;
      ids.forEach(({ id, maps }) => { const w = maps || 1; sum += playerEntry(id).elo * w; weight += w; });
      return sum / weight;
    };
    const strengthA = strength(lineup.A);
    const strengthB = strength(lineup.B);
    const expectedA = 1 / (1 + Math.pow(10, (strengthB - strengthA) / config.scale));
    const actualA = resultA === "W" ? 1 : resultA === "D" ? 0.5 : 0;
    const resultB = { W: "L", D: "D", L: "W" }[resultA];
    // forfait avant le match : compté dans les bilans des équipes, sans effet sur l'Elo ni sur les joueurs
    if (isWalkover(m)) {
      for (const side of ["A", "B"]) {
        const opponent = side === "A" ? teamB : teamA;
        teamEntry(sides[side]).history.push({
          type: "match", tournamentId: t.id, tournamentName: t.name, tournamentType: t.type, date: m.date || t.date || "", matchId: m.id, matchLabel: m.label, opponentName: opponent.name,
          result: side === "A" ? resultA : resultB, forfeit: true, walkover: true, delta: 0,
          strengthBefore: side === "A" ? strengthA : strengthB,
          opponentStrengthBefore: side === "A" ? strengthB : strengthA,
          expected: side === "A" ? expectedA : 1 - expectedA,
        });
      }
      return;
    }
    const baseA = config.k * getStompMultiplier(m.mapScores) * (actualA - expectedA);

    for (const side of ["A", "B"]) {
      const result = side === "A" ? resultA : resultB;
      const base = side === "A" ? baseA : -baseA;
      const opponent = side === "A" ? teamB : teamA;
      const ratings = lineup[side]
        .map(({ id }) => m.stats?.[id]?.rating)
        .filter(hasRating)
        .map(num);
      const avgRating = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : 0;

      let teamDeltaSum = 0, teamWeight = 0;
      lineup[side].forEach(({ id, maps }) => {
        const entry = playerEntry(id);
        const coef = participationCoefficient(maps, totalMaps, config);
        const rating = hasRating(m.stats?.[id]?.rating) ? num(m.stats[id].rating) : null;
        const perf = ratingAdjustment(rating, avgRating, config);
        // une bonne perf fait gagner un peu plus… et perdre un peu moins (nul : selon le sens)
        const delta = base * coef * (base >= 0 ? 1 + perf : 1 - perf);
        const before = entry.elo;
        entry.elo = clamp(before + delta);
        record(entry, {
          type: "match", tournamentId: t.id, tournamentName: t.name, tournamentType: t.type, date: m.date || t.date || "", matchId: m.id, matchLabel: m.label,
          teamName: sides[side].name, orgKey: orgKeyOf(sides[side]), opponentName: opponent.name, result,
          ...(forfeit ? { forfeit: true } : {}),
          delta: entry.elo - before, eloAfter: entry.elo, participation: coef, performance: perf,
        });
        const w = maps || 1;
        teamDeltaSum += (entry.elo - before) * w;
        teamWeight += w;
      });

      teamEntry(sides[side]).history.push({
        type: "match", tournamentId: t.id, tournamentName: t.name, tournamentType: t.type, date: m.date || t.date || "", matchId: m.id, matchLabel: m.label, opponentName: opponent.name,
        result, ...(forfeit ? { forfeit: true } : {}), delta: teamWeight ? teamDeltaSum / teamWeight : 0,
        strengthBefore: side === "A" ? strengthA : strengthB,
        opponentStrengthBefore: side === "A" ? strengthB : strengthA,
        expected: side === "A" ? expectedA : 1 - expectedA,
      });
    }
  };

  // Fin d'un tournoi : bonus de victoire (pondéré par la part des maps du tournoi jouées par
  // chacun), puis photo du classement à ce moment-là (classement historique).
  const snapshots = [];
  const closeTournament = (t, date) => {
    // bonus de victoire en entier pour chaque équipe gagnante (plusieurs vainqueurs possibles)
    (t.finished ? winnerTeams(t) : []).forEach((winnerTeam) => {
      const bonus = config.tournamentBonus[t.type] ?? 0;
      const shares = tournamentParticipation(t, winnerTeam);
      winnerTeam.playerIds.forEach((id) => {
        const share = shares.get(id) || 0;
        if (share <= 0) return;
        const entry = playerEntry(id);
        const before = entry.elo;
        entry.elo = clamp(before + bonus * share);
        record(entry, { type: "trophy", tournamentId: t.id, tournamentName: t.name, tournamentType: t.type, date: date === NO_DATE ? t.date || "" : date, teamName: winnerTeam.name, delta: entry.elo - before, eloAfter: entry.elo, participation: share });
      });
      teamEntry(winnerTeam).history.push({ type: "trophy", tournamentId: t.id, date: t.date || "", tournamentName: t.name, tournamentType: t.type, delta: bonus });
    });
    snapshots.push({
      tournamentId: t.id, tournamentName: t.name, tournamentType: t.type, date: date === NO_DATE ? "" : date, finished: Boolean(t.finished),
      // par joueur déjà classé : Elo, meilleur Elo atteint jusque-là, dernière équipe, matchs joués
      players: new Map([...players].filter(([, e]) => e.history.length).map(([id, e]) => [id, {
        elo: e.elo, peak: e.peak, teamName: e.lastTeamName, orgKey: e.lastOrgKey, matches: e.matchCount,
      }])),
    });
  };

  chronologicalEvents(tournaments).forEach((e) => (e.kind === "match" ? replayMatch(e.t, e.m) : closeTournament(e.t, e.date)));
  return { players, teams, snapshots };
}

// Les 5 joueurs principaux d'une organisation : son dernier tournoi, classés par maps jouées
// dans ce tournoi (un remplaçant passe donc après les titulaires). Si un roster a été corrigé à
// la main (rosterOverride), c'est lui qui fait foi.
// Équipe actuelle déclarée sur le profil d'un joueur : c'est elle qui fait foi pour le roster
// actif (un joueur transféré quitte son ancien club, un agent libre n'est dans aucun roster).
// "unknown" = profil sans historique d'équipe : on se fie alors aux tournois, comme avant.
export function declaredClub(player) {
  if (!player || !(player.teamHistory || []).length) return { status: "unknown" };
  if (isFreeAgent(player)) return { status: "free" };
  return { status: "team", name: String(currentTeam(player) || "").trim().toLowerCase() };
}

// Noms (en minuscules) sous lesquels une organisation a été inscrite, + son nom officiel
export function orgNames(key, tournaments, organization = null) {
  const names = new Set();
  (tournaments || []).forEach((t) => t.teams.forEach((team) => {
    if (orgKeyOf(team) === key) names.add(String(team.name || "").trim().toLowerCase());
  }));
  if (organization?.name) names.add(organization.name.trim().toLowerCase());
  if (key.startsWith("name:")) names.add(key.slice(5));
  return names;
}

export function currentMainRoster(key, tournaments, config = ELO_CONFIG, rosterOverride = null, players = null, organization = null) {
  const ordered = chronologicalTournaments(tournaments);
  let last = null;
  for (let i = ordered.length - 1; i >= 0 && !last; i--) {
    const team = ordered[i].teams.find((x) => orgKeyOf(x) === key);
    if (team) last = { tournament: ordered[i], team };
  }
  const mapsPlayed = new Map();
  if (last) {
    (last.tournament.matches || []).forEach((m) => {
      if (m.teamAId !== last.team.id && m.teamBId !== last.team.id) return;
      const teamA = last.tournament.teams.find((x) => x.id === m.teamAId);
      const teamB = last.tournament.teams.find((x) => x.id === m.teamBId);
      const side = m.teamAId === last.team.id ? "A" : "B";
      computeParticipation(m, teamA, teamB).forEach((p, id) => {
        if (p.side === side) mapsPlayed.set(id, (mapsPlayed.get(id) || 0) + Math.max(1, p.maps));
      });
    });
  }
  let candidates = rosterOverride?.length ? rosterOverride : (last?.team.playerIds || []);
  // Un roster corrigé à la main FAIT FOI : il n'est pas filtré par les profils (c'est son
  // enregistrement qui met les profils à jour). Sinon, le profil des joueurs fait foi.
  if (players && !rosterOverride?.length) {
    // un seul club à la fois : on retire les joueurs partis ailleurs ou agents libres, et on
    // ajoute ceux dont le profil indique qu'ils ont rejoint ce club (recrue sans match joué)
    const names = orgNames(key, tournaments, organization);
    const byId = new Map(players.map((p) => [p.id, p]));
    candidates = candidates.filter((id) => {
      const club = declaredClub(byId.get(id));
      return club.status === "unknown" || (club.status === "team" && names.has(club.name));
    });
    players.forEach((p) => {
      const club = declaredClub(p);
      if (club.status === "team" && names.has(club.name) && !candidates.includes(p.id)) candidates = [...candidates, p.id];
    });
  }
  if (!candidates.length) return null;
  const sorted = [...candidates].sort((a, b) => (mapsPlayed.get(b) || 0) - (mapsPlayed.get(a) || 0));
  return {
    tournament: last?.tournament || null, team: last?.team || null, manual: Boolean(rosterOverride?.length),
    main: sorted.slice(0, config.mainPlayers), others: sorted.slice(config.mainPlayers),
  };
}

// Classement des équipes : Elo actuel = moyenne des Elo des 5 joueurs principaux.
// dernier classement calculé, réutilisé tant que les mêmes données sont passées
let teamEloCache = null;
const NO_ORGANIZATIONS = [];

export function computeTeamElo(tournaments, config = ELO_CONFIG, organizations = NO_ORGANIZATIONS, players = null) {
  const c = teamEloCache;
  if (c && c.tournaments === tournaments && c.config === config && c.organizations === organizations && c.players === players) return c.result;
  const result = computeTeamEloUncached(tournaments, config, organizations, players);
  teamEloCache = { tournaments, config, organizations, players, result };
  return result;
}

function computeTeamEloUncached(tournaments, config, organizations, players) {
  const { players: eloByPlayer, teams } = computeEloState(tournaments, config);
  const orgs = new Map((organizations || []).map((o) => [o.id, o]));
  const names = new Map();
  chronologicalTournaments(tournaments).forEach((t) => t.teams.forEach((team) => names.set(orgKeyOf(team), team.name)));

  const ranking = [];
  names.forEach((lastName, key) => {
    const org = orgs.get(key);
    const roster = currentMainRoster(key, tournaments, config, org?.rosterOverride, players, org);
    const main = roster?.main || [];
    const playerElos = main.map((id) => ({ id, elo: eloByPlayer.get(id)?.elo ?? config.start }));
    // une équipe qui n'a encore rien joué est quand même classée avec l'Elo de ses joueurs
    const history = teams.get(key)?.history || [];
    const elo = playerElos.length ? playerElos.reduce((sum, p) => sum + p.elo, 0) / playerElos.length : config.start;
    ranking.push({
      key, name: org?.name || lastName, elo, history, organization: org || null,
      roster: playerElos, substitutes: roster?.others || [], manualRoster: Boolean(roster?.manual),
    });
  });
  return ranking.sort((a, b) => b.elo - a.elo);
}

export function computePlayerElo(tournaments, config = ELO_CONFIG) {
  return computeEloState(tournaments, config).players;
}
