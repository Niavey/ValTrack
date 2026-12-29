import { winnersOf } from "./domain/winners.js";
import { sortTournamentMatches } from "./domain/matchOrder.js";
import { supabase, isSupabaseConfigured } from "./supabaseClient";

const PAGE_SIZE = 1000;

const TEAM_LOGO_BUCKET = "team-logos";

function safeLogoBaseName(teamKey) {
  const cleaned = String(teamKey || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "team";
}

function extensionFromMime(mime) {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";
  if (mime === "image/svg+xml") return "svg";
  return "png";
}

function dataUrlToBlob(dataUrl) {
  const match = String(dataUrl || "").match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
  if (!match) throw new Error("Format Data URL invalide.");

  const mime = match[1] || "image/png";
  const isBase64 = Boolean(match[2]);
  const payload = match[3] || "";

  if (isBase64) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  return new Blob([decodeURIComponent(payload)], { type: mime });
}

async function uploadLogoToStorage(teamKey, fileOrBlob) {
  ensureConfigured();

  const blob = fileOrBlob instanceof Blob ? fileOrBlob : dataUrlToBlob(fileOrBlob);
  const ext = extensionFromMime(blob.type || "image/png");
  const path = `${safeLogoBaseName(teamKey)}-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(TEAM_LOGO_BUCKET)
    .upload(path, blob, {
      contentType: blob.type || "image/png",
      cacheControl: "31536000",
      upsert: false,
    });

  throwIfError(uploadError);

  const { data } = supabase.storage
    .from(TEAM_LOGO_BUCKET)
    .getPublicUrl(path);

  const publicUrl = data?.publicUrl;
  if (!publicUrl) throw new Error("Impossible de générer l'URL publique du logo.");

  return publicUrl;
}

const ORDER_KEYS = {
  players: ["id"],
  tournaments: ["id"],
  tournament_teams: ["id"],
  matches: ["id"],
  match_player_stats: ["match_id", "player_id"],
  team_logos: ["team_key"],
  hidden_teams: ["team_key"],
};

function ensureConfigured() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      "Supabase n'est pas configuré. Ajoute VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY dans ton fichier .env."
    );
  }
}

function throwIfError(error) {
  if (error) throw error;
}

// Au plus 3 requêtes Supabase en même temps : assez pour ne plus attendre chaque table
// l'une après l'autre, sans lancer d'un coup des dizaines de grosses requêtes.
export const MAX_PARALLEL_REQUESTS = 3;
let running = 0;
const waiting = [];
function limited(task) {
  return new Promise((resolve, reject) => {
    const start = () => {
      running += 1;
      Promise.resolve().then(task).then(resolve, reject).finally(() => {
        running -= 1;
        const next = waiting.shift();
        if (next) next();
      });
    };
    if (running < MAX_PARALLEL_REQUESTS) start(); else waiting.push(start);
  });
}

// Lit toute une table, page par page. La 1re page donne le nombre total de lignes (count) :
// les pages suivantes partent alors en parallèle (dans la limite ci-dessus). La taille d'une
// page est celle que le serveur a vraiment renvoyée, pour ne jamais sauter de lignes si
// Supabase limite le nombre de lignes par réponse.
async function fetchAll(table, columns = "*", applyFilter = null) {
  ensureConfigured();
  const started = performance.now();
  const query = (withCount) => {
    let q = supabase.from(table).select(columns, withCount ? { count: "exact" } : undefined);
    if (applyFilter) q = applyFilter(q);
    for (const key of ORDER_KEYS[table] || []) q = q.order(key, { ascending: true });
    return q;
  };
  const page = async (from, size, withCount = false) => {
    const { data, error, count } = await limited(() => query(withCount).range(from, from + size - 1));
    if (error) {
      console.error(`[ValTrack] ERREUR sur ${table}:`, error);
      throw new Error(`Erreur pendant le chargement de "${table}" : ${error.message}`);
    }
    return { rows: data || [], count };
  };

  const first = await page(0, PAGE_SIZE, true);
  const out = [...first.rows];
  const step = first.rows.length;
  if (step > 0 && Number.isFinite(first.count) && first.count > step) {
    const offsets = [];
    for (let from = step; from < first.count; from += step) offsets.push(from);
    const pages = await Promise.all(offsets.map((from) => page(from, step)));
    pages.forEach((p) => out.push(...p.rows));
  } else if (step > 0 && !Number.isFinite(first.count)) {
    // total inconnu : lecture page par page jusqu'à une page incomplète
    for (let from = step; ; from += step) {
      const { rows } = await page(from, step);
      out.push(...rows);
      if (rows.length < step) break;
    }
  }
  console.log(`[ValTrack] ${table} : ${out.length} lignes en ${Math.round(performance.now() - started)} ms`);
  return out;
}

async function fetchTeamLogosSafely(onLogo, onBatch) {
  ensureConfigured();
  console.log("[ValTrack] Chargement / migration progressive des logos...");

  // Logos déjà migrés (simples URL) : une seule requête pour tous.
  const migrated = await fetchAll("team_logos", "team_key,data_url", (q) => q.not("data_url", "like", "data:%"));
  // appliqués d'un seul coup (un seul rafraîchissement de l'écran au lieu d'un par logo)
  const batch = Object.fromEntries(migrated.filter((row) => row.data_url).map((row) => [row.team_key, row.data_url]));
  if (typeof onBatch === "function") onBatch(batch);
  else if (typeof onLogo === "function") Object.entries(batch).forEach(([k, url]) => onLogo(k, url));

  // Anciens logos encore en base64 : on ne récupère que leurs clés (les Data URL sont lourdes),
  // puis on les traite un par un.
  const keys = await fetchAll("team_logos", "team_key", (q) => q.like("data_url", "data:%"));
  let loaded = migrated.length;

  for (const row of keys) {
    try {
      const { data, error } = await supabase
        .from("team_logos")
        .select("team_key,data_url")
        .eq("team_key", row.team_key)
        .maybeSingle();

      throwIfError(error);
      if (!data?.data_url) continue;

      let url = data.data_url;

      // Ancien format : grosse Data URL base64 stockée dans PostgreSQL.
      // On la migre une seule fois vers Supabase Storage.
      if (url.startsWith("data:")) {
        console.log(`[ValTrack] Migration du logo ${row.team_key} vers Storage...`);
        url = await uploadLogoToStorage(row.team_key, url);

        const { error: updateError } = await supabase
          .from("team_logos")
          .update({
            data_url: url,
            updated_at: new Date().toISOString(),
          })
          .eq("team_key", row.team_key);

        throwIfError(updateError);
      }

      loaded += 1;
      if (typeof onLogo === "function") onLogo(row.team_key, url);
    } catch (error) {
      console.warn(`[ValTrack] Logo ignoré (${row.team_key}) :`, error?.message || error);
    }
  }

  console.log(`[ValTrack] Logos terminés : ${loaded}/${migrated.length + keys.length}`);
}


const playerToRow = (p) => ({
  id: p.id,
  name: p.name || "",
  nationality: p.nationality || "",
  team_history: p.teamHistory || [],
  trophies: p.trophies || [],
  stats: p.stats || {},
  prev_stats: p.prevStats || null,
  updated_at: new Date().toISOString(),
});

const tournamentToRow = (t) => ({
  id: t.id,
  name: t.name || "",
  type: t.type || "Split",
  tournament_date: t.date || null,
  format: t.format || { groups: false, doubleElim: false },
  // premier vainqueur dans l'ancienne colonne ; liste complète seulement si la colonne existe
  winner_team_id: winnersOf(t)[0] || null,
  ...(tournamentWinnersEnabled ? { winner_team_ids: winnersOf(t) } : {}),
  finished: Boolean(t.finished),
  updated_at: new Date().toISOString(),
});

// Les organisations n'existent dans la base qu'après le script supabase/etape-c-organisations.sql.
// Tant qu'il n'a pas été exécuté, l'appli regroupe les équipes par nom (comme avant) et
// n'envoie jamais la colonne organization_id, pour ne pas faire échouer les sauvegardes.
let organizationsEnabled = false;
export const hasOrganizations = () => organizationsEnabled;

// IGL du tournoi d'une équipe : colonne tournament_teams.igl_id (script etape-igl-tournoi.sql).
// Tant qu'elle n'existe pas, on ne l'envoie jamais (les sauvegardes continuent de marcher).
let teamIglEnabled = false;
export const hasTeamIgl = () => teamIglEnabled;

async function detectTeamIgl() {
  const { error } = await limited(() => supabase.from("tournament_teams").select("igl_id").limit(1));
  teamIglEnabled = !error;
  if (error) console.info("[ValTrack] IGL de tournoi désactivé (script etape-igl-tournoi.sql non exécuté) :", error.message);
}

// Ordre réel des matchs : colonnes matches.match_date et matches.sort_order
// (script etape-ordre-matchs.sql). Tant qu'elles n'existent pas, on ne les envoie jamais.
let matchOrderEnabled = false;
export const hasMatchOrder = () => matchOrderEnabled;

async function detectMatchOrder() {
  const { error } = await limited(() => supabase.from("matches").select("match_date, sort_order").limit(1));
  matchOrderEnabled = !error;
  if (error) console.info("[ValTrack] Date et ordre des matchs désactivés (script etape-ordre-matchs.sql non exécuté) :", error.message);
}

// Match nul et forfait : colonne matches.outcome (script etape-nul-forfait.sql).
// Tant qu'elle n'existe pas, on ne l'envoie jamais (et l'éditeur ne propose pas ces résultats).
let matchOutcomeEnabled = false;
export const hasMatchOutcome = () => matchOutcomeEnabled;

async function detectMatchOutcome() {
  const { error } = await limited(() => supabase.from("matches").select("outcome").limit(1));
  matchOutcomeEnabled = !error;
  if (error) console.info("[ValTrack] Match nul et forfait désactivés (script etape-nul-forfait.sql non exécuté) :", error.message);
}

// Plusieurs vainqueurs par tournoi : colonne tournaments.winner_team_ids (script
// etape-vainqueurs.sql). Tant qu'elle n'existe pas, un seul vainqueur (winner_team_id).
let tournamentWinnersEnabled = false;
export const hasTournamentWinners = () => tournamentWinnersEnabled;

async function detectTournamentWinners() {
  const { error } = await limited(() => supabase.from("tournaments").select("winner_team_ids").limit(1));
  tournamentWinnersEnabled = !error;
  if (error) console.info("[ValTrack] Plusieurs vainqueurs par tournoi désactivé (script etape-vainqueurs.sql non exécuté) :", error.message);
}

// Phase d'un match : colonne matches.phase_id (script etape-phases.sql).
// Tant qu'elle n'existe pas, on ne l'envoie jamais (les matchs restent rattachés par l'étiquette).
let matchPhaseEnabled = false;
export const hasMatchPhase = () => matchPhaseEnabled;

async function detectMatchPhase() {
  const { error } = await limited(() => supabase.from("matches").select("phase_id").limit(1));
  matchPhaseEnabled = !error;
  if (error) console.info("[ValTrack] Phase des matchs par identifiant désactivée (script etape-phases.sql non exécuté) :", error.message);
}

const teamToRow = (tournamentId, team) => ({
  id: team.id,
  tournament_id: tournamentId,
  name: team.name || "",
  player_ids: team.playerIds || [],
  eliminated: Boolean(team.eliminated),
  ...(organizationsEnabled ? { organization_id: team.organizationId || null } : {}),
  ...(teamIglEnabled ? { igl_id: team.iglId || null } : {}),
  updated_at: new Date().toISOString(),
});

const organizationToRow = (org) => ({
  id: org.id,
  name: org.name || "",
  roster_override: org.rosterOverride?.length ? org.rosterOverride : null,
  updated_at: new Date().toISOString(),
});

async function loadOrganizations() {
  const { error } = await limited(() => supabase.from("organizations").select("id").limit(1));
  if (error) {
    // table absente (42P01 / PGRST205) : fonctionnalité désactivée, tout le reste marche
    organizationsEnabled = false;
    console.info("[ValTrack] Organisations désactivées (script SQL de l'étape C non exécuté) :", error.message);
    return [];
  }
  organizationsEnabled = true;
  const rows = await fetchAll("organizations");
  return rows.map((r) => ({ id: r.id, name: r.name || "", rosterOverride: r.roster_override || null }));
}

// Agents et maps ajoutés depuis l'appli : table game_settings (script etape-e-reglages.sql).
// Absente → on garde les listes intégrées, sans erreur.
let gameSettingsEnabled = false;
export const hasGameSettings = () => gameSettingsEnabled;

async function loadGameSettings() {
  const { data, error } = await limited(() => supabase.from("game_settings").select("key,value"));
  if (error) {
    gameSettingsEnabled = false;
    console.info("[ValTrack] Réglages de jeu désactivés (script etape-e-reglages.sql non exécuté) :", error.message);
    return { agents: [], maps: [] };
  }
  gameSettingsEnabled = true;
  const byKey = Object.fromEntries((data || []).map((r) => [r.key, r.value]));
  return { agents: Array.isArray(byKey.agents) ? byKey.agents : [], maps: Array.isArray(byKey.maps) ? byKey.maps : [] };
}

export async function saveGameSettingDb(key, value) {
  ensureConfigured();
  if (!gameSettingsEnabled) throw new Error("Ajout impossible : exécute d'abord supabase/etape-e-reglages.sql dans Supabase.");
  const { error } = await supabase.from("game_settings").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  throwIfError(error);
}

export async function upsertOrganizationDb(org) {
  ensureConfigured();
  if (!organizationsEnabled) throw new Error("Les organisations ne sont pas encore activées : exécute supabase/etape-c-organisations.sql.");
  const { error } = await supabase.from("organizations").upsert(organizationToRow(org), { onConflict: "id" });
  throwIfError(error);
}

const matchToRow = (tournamentId, match) => ({
  id: match.id,
  tournament_id: tournamentId,
  label: match.label || "",
  team_a_id: match.teamAId || null,
  team_b_id: match.teamBId || null,
  winner_team_id: match.winnerTeamId || null,
  map_scores: match.mapScores || [],
  applied_to_stats: Boolean(match.appliedToStats),
  ...(matchOrderEnabled ? { match_date: match.date || null, sort_order: Number.isFinite(match.order) ? match.order : null } : {}),
  ...(matchOutcomeEnabled ? { outcome: match.outcome || null } : {}),
  ...(matchPhaseEnabled ? { phase_id: match.phaseId || null } : {}),
  updated_at: new Date().toISOString(),
});

const statRowsForMatch = (match) =>
  Object.entries(match.stats || {}).map(([playerId, stats]) => ({
    match_id: match.id,
    player_id: playerId,
    stats: stats || {},
    updated_at: new Date().toISOString(),
  }));

// Chargement en deux temps, 3 requêtes au plus en parallèle :
//  1. l'essentiel (joueurs, réglages, organisations) → onEssential() : le classement carrière
//     peut s'afficher sans attendre l'historique ;
//  2. l'historique (tournois, équipes, matchs, stats de match) → résultat complet.
// Tout est lancé d'un coup : la file d'attente sert les requêtes dans cet ordre de priorité.
export async function loadValtrackData({ onEssential } = {}) {
  ensureConfigured();
  const started = performance.now();

  const essential = Promise.all([
    fetchAll("players"), fetchAll("hidden_teams"), loadOrganizations(), loadGameSettings(), detectTeamIgl(), detectMatchOrder(), detectMatchOutcome(), detectMatchPhase(), detectTournamentWinners(),
  ]);
  const history = Promise.all([
    fetchAll("tournaments"), fetchAll("tournament_teams"), fetchAll("matches"), fetchAll("match_player_stats"),
  ]);
  // évite un avertissement « promesse rejetée non gérée » si l'essentiel échoue avant
  history.catch(() => {});

  const [playerRows, hiddenRows, organizations, gameSettings] = await essential;

  // Les logos ne sont plus chargés ici : ils sont récupérés en arrière-plan
  // après l'affichage de l'application pour ne pas bloquer le démarrage.
  const players = playerRows.map((r) => ({
    id: r.id,
    name: r.name || "",
    nationality: r.nationality || "",
    teamHistory: r.team_history || [],
    trophies: r.trophies || [],
    stats: r.stats || {},
    prevStats: r.prev_stats || null,
  }));

  const hiddenTeams = hiddenRows.map((r) => r.team_key);
  const flags = { organizationsEnabled, teamIglEnabled, matchOrderEnabled, matchOutcomeEnabled, matchPhaseEnabled, tournamentWinnersEnabled, gameSettingsEnabled };
  console.info(`[ValTrack] Essentiel chargé en ${Math.round(performance.now() - started)} ms`);
  if (typeof onEssential === "function") onEssential({ players, hiddenTeams, organizations, gameSettings, ...flags });

  const [tournamentRows, teamRows, matchRows, statRows] = await history;
  console.info(`[ValTrack] Historique chargé en ${Math.round(performance.now() - started)} ms`);

  const statsByMatch = new Map();
  for (const row of statRows) {
    if (!statsByMatch.has(row.match_id)) statsByMatch.set(row.match_id, {});
    statsByMatch.get(row.match_id)[row.player_id] = row.stats || {};
  }

  const teamsByTournament = new Map();
  for (const row of teamRows) {
    if (!teamsByTournament.has(row.tournament_id)) teamsByTournament.set(row.tournament_id, []);
    teamsByTournament.get(row.tournament_id).push({
      id: row.id,
      name: row.name || "",
      playerIds: row.player_ids || [],
      eliminated: Boolean(row.eliminated),
      organizationId: row.organization_id || null,
      iglId: row.igl_id || null,
    });
  }

  const matchesByTournament = new Map();
  const orderedMatchRows = [...matchRows].sort((a, b) =>
    String(a.created_at || "").localeCompare(String(b.created_at || "")) ||
    String(a.id).localeCompare(String(b.id))
  );

  for (const row of orderedMatchRows) {
    if (!matchesByTournament.has(row.tournament_id)) matchesByTournament.set(row.tournament_id, []);
    matchesByTournament.get(row.tournament_id).push({
      id: row.id,
      label: row.label || "",
      teamAId: row.team_a_id || "",
      teamBId: row.team_b_id || "",
      winnerTeamId: row.winner_team_id || null,
      outcome: row.outcome === "draw" || row.outcome === "forfeit" ? row.outcome : "",
      mapScores: row.map_scores || [],
      stats: statsByMatch.get(row.id) || {},
      appliedToStats: Boolean(row.applied_to_stats),
      date: row.match_date || "",
      order: Number.isFinite(row.sort_order) ? row.sort_order : null,
      phaseId: row.phase_id || null,
    });
  }

  const tournaments = tournamentRows.map((r) => ({
    id: r.id,
    name: r.name || "",
    type: r.type || "Split",
    date: r.tournament_date || "",
    format: r.format || { groups: false, doubleElim: false },
    teams: teamsByTournament.get(r.id) || [],
    matches: sortTournamentMatches(matchesByTournament.get(r.id) || [], r.tournament_date || ""),
    winnerTeamId: r.winner_team_id || null,
    winnerTeamIds: Array.isArray(r.winner_team_ids) && r.winner_team_ids.length ? r.winner_team_ids : (r.winner_team_id ? [r.winner_team_id] : []),
    finished: Boolean(r.finished),
  }));

  return { players, tournaments, teamLogos: {}, hiddenTeams, organizations, gameSettings, ...flags };
}

export async function loadTeamLogosDb(onLogo, onBatch) {
  const logos = {};
  await fetchTeamLogosSafely((teamKey, url) => {
    logos[teamKey] = url;
    if (typeof onLogo === "function") onLogo(teamKey, url);
  }, (batch) => {
    Object.assign(logos, batch);
    if (typeof onBatch === "function") onBatch(batch);
    else if (typeof onLogo === "function") Object.entries(batch).forEach(([k, url]) => onLogo(k, url));
  });
  return logos;
}


export async function upsertPlayerDb(player) {
  ensureConfigured();
  const { error } = await supabase.from("players").upsert(playerToRow(player), { onConflict: "id" });
  throwIfError(error);
}

export async function upsertPlayersDb(players) {
  ensureConfigured();
  if (!players.length) return;
  const { error } = await supabase
    .from("players")
    .upsert(players.map(playerToRow), { onConflict: "id" });
  throwIfError(error);
}

export async function deletePlayerDb(playerId) {
  ensureConfigured();
  const { error } = await supabase.from("players").delete().eq("id", playerId);
  throwIfError(error);
}

export async function upsertTournamentDb(tournament) {
  ensureConfigured();
  const { error } = await supabase
    .from("tournaments")
    .upsert(tournamentToRow(tournament), { onConflict: "id" });
  throwIfError(error);
}

export async function upsertTeamDb(tournamentId, team) {
  ensureConfigured();
  const { error } = await supabase
    .from("tournament_teams")
    .upsert(teamToRow(tournamentId, team), { onConflict: "id" });
  throwIfError(error);
}

export async function upsertMatchDb(tournamentId, match) {
  ensureConfigured();

  const { error: matchError } = await supabase
    .from("matches")
    .upsert(matchToRow(tournamentId, match), { onConflict: "id" });
  throwIfError(matchError);

  const rows = statRowsForMatch(match);

  // On écrit d'abord les nouvelles lignes, puis on supprime seulement celles des joueurs
  // retirés du match. Avant, tout était supprimé puis réinséré : si l'insertion échouait,
  // les stats du match étaient perdues.
  if (rows.length) {
    const { error: upsertError } = await supabase
      .from("match_player_stats")
      .upsert(rows, { onConflict: "match_id,player_id" });

    // 42P10 = pas de contrainte unique sur (match_id, player_id) dans la base :
    // on garde alors l'ancien comportement pour ne rien casser.
    if (upsertError?.code === "42P10") {
      await replaceMatchStatsLegacy(match.id, rows);
      return;
    }
    throwIfError(upsertError);
  }

  let cleanup = supabase.from("match_player_stats").delete().eq("match_id", match.id);
  if (rows.length) {
    const kept = rows.map((r) => `"${String(r.player_id).replace(/"/g, '\\"')}"`).join(",");
    cleanup = cleanup.not("player_id", "in", `(${kept})`);
  }
  const { error: cleanupError } = await cleanup;
  throwIfError(cleanupError);
}

async function replaceMatchStatsLegacy(matchId, rows) {
  const { error: deleteStatsError } = await supabase
    .from("match_player_stats")
    .delete()
    .eq("match_id", matchId);
  throwIfError(deleteStatsError);

  const { error: statsError } = await supabase.from("match_player_stats").insert(rows);
  throwIfError(statsError);
}

export async function setMatchAppliedDb(matchId, applied) {
  ensureConfigured();
  const { error } = await supabase
    .from("matches")
    .update({ applied_to_stats: Boolean(applied), updated_at: new Date().toISOString() })
    .eq("id", matchId);
  throwIfError(error);
}

export async function setMatchOrderDb(matchId, order) {
  ensureConfigured();
  if (!matchOrderEnabled) throw new Error("Ordre des matchs non activé : exécute d'abord supabase/etape-ordre-matchs.sql dans Supabase.");
  const { error } = await supabase
    .from("matches")
    .update({ sort_order: order, updated_at: new Date().toISOString() })
    .eq("id", matchId);
  throwIfError(error);
}

export async function setMatchPhaseDb(matchId, phaseId) {
  ensureConfigured();
  const { error } = await supabase
    .from("matches")
    .update({ phase_id: phaseId || null, updated_at: new Date().toISOString() })
    .eq("id", matchId);
  throwIfError(error);
}

// ---------- sauvegardes atomiques (script supabase/etape-sauvegardes-atomiques.sql) ----------
// Une action complète (lot de src/domain/saveBatch.js) est envoyée d'un coup à la fonction
// valtrack_save, qui écrit tout dans une seule transaction. Tant que le script n'a pas été
// exécuté, on revient aux écritures séparées d'avant. null = pas encore essayé.
let atomicSaves = null;
export const atomicSavesEnabled = () => atomicSaves;

// la fonction n'existe pas (encore) côté Supabase
export const isMissingFunctionError = (error) => error?.code === "PGRST202" || error?.code === "42883"
  || /could not find the function/i.test(error?.message || "");

function checkBatch(batch) {
  if (batch.organizations.length && !organizationsEnabled) throw new Error("Les organisations ne sont pas encore activées : exécute supabase/etape-c-organisations.sql.");
  if (batch.matchUpdates.some((u) => u.order !== undefined) && !matchOrderEnabled) throw new Error("Ordre des matchs non activé : exécute d'abord supabase/etape-ordre-matchs.sql dans Supabase.");
  if (batch.matchUpdates.some((u) => u.phaseId !== undefined) && !matchPhaseEnabled) throw new Error("Phase des matchs non activée : exécute d'abord supabase/etape-phases.sql dans Supabase.");
}

// Lignes envoyées à valtrack_save (mêmes colonnes que les écritures séparées)
export function buildSavePayload(batch) {
  const now = new Date().toISOString();
  return {
    organizations: batch.organizations.map(organizationToRow),
    players: batch.players.map(playerToRow),
    tournaments: batch.tournaments.map(tournamentToRow),
    teams: batch.teams.map(({ tournamentId, team }) => teamToRow(tournamentId, team)),
    matches: batch.matches.map(({ tournamentId, match }) => ({ row: matchToRow(tournamentId, match), stats: statRowsForMatch(match) })),
    match_updates: batch.matchUpdates.map((u) => ({
      id: u.matchId,
      ...(u.applied !== undefined ? { applied_to_stats: Boolean(u.applied) } : {}),
      ...(u.order !== undefined ? { sort_order: Number.isFinite(u.order) ? u.order : null } : {}),
      ...(u.phaseId !== undefined ? { phase_id: u.phaseId || null } : {}),
      updated_at: now,
    })),
  };
}

// Ancien mode : les mêmes écritures, l'une après l'autre (dans l'ordre des références)
async function saveBatchSequential(batch) {
  for (const org of batch.organizations) await upsertOrganizationDb(org);
  if (batch.players.length) await upsertPlayersDb(batch.players);
  for (const t of batch.tournaments) await upsertTournamentDb(t);
  for (const { tournamentId, team } of batch.teams) await upsertTeamDb(tournamentId, team);
  for (const { tournamentId, match } of batch.matches) await upsertMatchDb(tournamentId, match);
  for (const u of batch.matchUpdates) {
    if (u.applied !== undefined) await setMatchAppliedDb(u.matchId, u.applied);
    if (u.order !== undefined) await setMatchOrderDb(u.matchId, u.order);
    if (u.phaseId !== undefined) await setMatchPhaseDb(u.matchId, u.phaseId);
  }
}

export async function saveBatchDb(batch) {
  ensureConfigured();
  checkBatch(batch);
  if (atomicSaves !== false) {
    const { error } = await supabase.rpc("valtrack_save", { payload: buildSavePayload(batch) });
    if (!error) { atomicSaves = true; return; }
    if (!isMissingFunctionError(error)) throw error;
    atomicSaves = false;
    console.info("[ValTrack] Sauvegardes atomiques désactivées (script etape-sauvegardes-atomiques.sql non exécuté) :", error.message);
  }
  await saveBatchSequential(batch);
}

export async function setTeamLogoDb(teamKey, fileOrDataUrl) {
  ensureConfigured();

  // Les nouveaux logos sont stockés comme de vrais fichiers dans Supabase Storage.
  const publicUrl = await uploadLogoToStorage(teamKey, fileOrDataUrl);

  const { error } = await supabase
    .from("team_logos")
    .upsert(
      {
        team_key: teamKey,
        data_url: publicUrl,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "team_key" }
    );

  throwIfError(error);
  return publicUrl;
}


export async function setHiddenTeamDb(teamKey, hidden) {
  ensureConfigured();
  if (hidden) {
    const { error } = await supabase
      .from("hidden_teams")
      .upsert({ team_key: teamKey }, { onConflict: "team_key" });
    throwIfError(error);
  } else {
    const { error } = await supabase.from("hidden_teams").delete().eq("team_key", teamKey);
    throwIfError(error);
  }
}

export async function migrateLegacySnapshotDb({ players, tournaments, teamLogos, hiddenTeams }) {
  ensureConfigured();

  if (players?.length) await upsertPlayersDb(players);

  for (const tournament of tournaments || []) {
    await upsertTournamentDb(tournament);

    if (tournament.teams?.length) {
      const { error: teamError } = await supabase
        .from("tournament_teams")
        .upsert(
          tournament.teams.map((team) => teamToRow(tournament.id, team)),
          { onConflict: "id" }
        );
      throwIfError(teamError);
    }

    for (const match of tournament.matches || []) {
      await upsertMatchDb(tournament.id, match);
    }
  }

  const logoEntries = Object.entries(teamLogos || {});
  if (logoEntries.length) {
    const { error } = await supabase.from("team_logos").upsert(
      logoEntries.map(([team_key, data_url]) => ({
        team_key,
        data_url,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "team_key" }
    );
    throwIfError(error);
  }

  if (hiddenTeams?.length) {
    const { error } = await supabase
      .from("hidden_teams")
      .upsert(hiddenTeams.map((team_key) => ({ team_key })), { onConflict: "team_key" });
    throwIfError(error);
  }
}

export async function readLegacyWindowStorage(keys) {
  if (typeof window === "undefined" || !window.storage?.get) return null;

  const safeGet = async (key) => {
    try {
      const res = await window.storage.get(key, false);
      return res?.value ? JSON.parse(res.value) : null;
    } catch {
      return null;
    }
  };

  const [players, tournaments, teamLogos, hiddenTeams] = await Promise.all([
    safeGet(keys.players),
    safeGet(keys.tournaments),
    safeGet(keys.teamLogos),
    safeGet(keys.hiddenTeams),
  ]);

  if (!players && !tournaments && !teamLogos && !hiddenTeams) return null;
  return {
    players: players || [],
    tournaments: tournaments || [],
    teamLogos: teamLogos || {},
    hiddenTeams: hiddenTeams || [],
  };
}