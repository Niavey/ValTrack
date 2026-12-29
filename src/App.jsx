import { useState, useEffect, useRef, useMemo, lazy, Suspense } from "react";
import { Search, Plus, Upload, X, House, Crosshair, Swords, Loader2, ListPlus, Trophy, Award, Flame, Shield, Map as MapIcon, Activity, Download, GitCompare, ClipboardCheck, Megaphone, Binoculars, Users } from "lucide-react";
import "flag-icons/css/flag-icons.min.css";
import { isSupabaseConfigured, supabase } from "./supabaseClient";
import { loadValtrackData, upsertPlayerDb, upsertPlayersDb, deletePlayerDb, upsertTournamentDb, upsertTeamDb, setTeamLogoDb, setHiddenTeamDb, saveGameSettingDb, migrateLegacySnapshotDb, readLegacyWindowStorage, loadTeamLogosDb, saveBatchDb } from "./valtrackDb";
import { updateTournamentTrophies } from "./domain/tournamentTrophies.js";
import { winnersOf, withWinners } from "./domain/winners.js";
import { makeBatch, isEmptyBatch, batchKeys, retryBatch, splitBatch } from "./domain/saveBatch.js";
import { computeMvpMjCounts } from "./domain/records.js";
import { ELO_START, computeTeamElo, computePlayerElo, orgKeyOf, orgNames } from "./domain/elo.js";
import { clubStatusesForPlayer } from "./domain/teamPage.js";
import { canonicalAgent, agentRole, getMaps, setCustomGameData } from "./domain/valorant.js";
import { collectIglStats, lastIglOfOrg } from "./domain/igl.js";
import { usualAgents as usualAgentsOf, collectAgentPlays, playerAgentProfile } from "./domain/agents.js";
import { viewToHash, hashToView, pageKey, tabLabel, restoredView } from "./routing.js";
import { sortTournamentMatches, nextMatchOrder, moveMatch } from "./domain/matchOrder.js";
import { clearSavedMatchDrafts } from "./domain/matchDraft.js";
import { saveKey, parseSaveKey, recordFailure, recordSuccess, retryPlan } from "./domain/saveQueue.js";
import { storeUnsaved, readUnsaved, clearUnsaved, summarizeUnsaved } from "./domain/unsavedStore.js";
import { ConfirmHost } from "./components/ui.jsx";
import { findMatch } from "./domain/matchPage.js";
import { dataIndex, byId } from "./domain/dataIndex.js";
import { matchesToFix, nextMatchToFix } from "./domain/dataQuality.js";
import { hasScopedDataFilter, DEFAULT_DATA_FILTERS, normalizedTeamName, buildFilteredLeaderboardPlayers, filterMinRounds } from "./domain/filters.js";
import { uid, normalizeHeader, COUNTRIES, STAT_FIELDS, computeDerived, emptyStats, currentTeam, transferPlayer, migratePlayer, migrateTournament, applyMatchToStats, removeMatchFromStats, resetAverageCounts } from "./domain/stats.js";
import { CanEditContext, NavigateContext, ViewContext, BackContext } from "./components/context.jsx";
import { DataFiltersPanel } from "./components/common.jsx";
import { Sidebar, TopNav } from "./components/MainNav.jsx";
import { Styles } from "./components/Styles.jsx";
import { SaveStatus } from "./components/SaveStatus.jsx";
import { GlobalSearch } from "./components/GlobalSearch.jsx";
import { buildBackup, exportFileName } from "./domain/exports.js";
import { downloadText } from "./components/download.js";
import { Home } from "./pages/Home.jsx";

// Chargement différé : chaque page (et l'éditeur, les fenêtres d'édition) est un fichier à part,
// téléchargé à sa première ouverture ; une fois l'appli affichée et inactive, tout est préchargé
// en arrière-plan pour que la navigation reste instantanée.
const LOADERS = {
  player: () => import("./pages/PlayerPage.jsx"),
  compare: () => import("./pages/PlayerCompare.jsx"),
  leaderboard: () => import("./pages/Leaderboard.jsx"),
  tournaments: () => import("./pages/Tournaments.jsx"),
  team: () => import("./pages/TeamPage.jsx"),
  records: () => import("./pages/Records.jsx"),
  teams: () => import("./pages/Teams.jsx"),
  match: () => import("./pages/MatchPage.jsx"),
  eloHistory: () => import("./pages/EloHistory.jsx"),
  quality: () => import("./pages/DataQuality.jsx"),
  agents: () => import("./pages/Agents.jsx"),
  maps: () => import("./pages/Maps.jsx"),
  igl: () => import("./pages/IglPage.jsx"),
  scouting: () => import("./pages/Scouting.jsx"),
  rosters: () => import("./pages/Rosters.jsx"),
  modals: () => import("./components/modals.jsx"),
  editor: () => import("./components/MatchEditor.jsx"),
};
const page = (loader, name) => lazy(() => LOADERS[loader]().then((m) => ({ default: m[name] })));
const PlayerDetail = page("player", "PlayerDetail");
const PlayerCompare = page("compare", "PlayerCompare");
const Leaderboard = page("leaderboard", "Leaderboard");
const TournamentsList = page("tournaments", "TournamentsList");
const TournamentDetail = page("tournaments", "TournamentDetail");
const CreateTournamentModal = page("tournaments", "CreateTournamentModal");
const EditTournamentModal = page("tournaments", "EditTournamentModal");
const FinishTournamentModal = page("tournaments", "FinishTournamentModal");
const TeamProfile = page("team", "TeamProfile");
const RecordsView = page("records", "RecordsView");
const TeamsLeaderboard = page("teams", "TeamsLeaderboard");
const MatchPage = page("match", "MatchPage");
const EloHistoryView = page("eloHistory", "EloHistoryView");
const DataQualityView = page("quality", "DataQualityView");
const AgentsView = page("agents", "AgentsView");
const AgentDetail = page("agents", "AgentDetail");
const MapsView = page("maps", "MapsView");
const IglView = page("igl", "IglView");
const IglDetail = page("igl", "IglDetail");
const ScoutingView = page("scouting", "ScoutingView");
const RostersView = page("rosters", "RostersView");
const MapDetail = page("maps", "MapDetail");
const PlayerFormModal = page("modals", "PlayerFormModal");
const ProfileEditModal = page("modals", "ProfileEditModal");
const StatsCorrectionModal = page("modals", "StatsCorrectionModal");
const AddMatchModal = page("modals", "AddMatchModal");
const LoginModal = page("modals", "LoginModal");
const ImportModal = page("modals", "ImportModal");
const TeamModal = page("modals", "TeamModal");
const MatchEditor = page("editor", "default");
// préchargement de tout le reste, une fois l'appli inactive (une seule fois)
let preloaded = false;
function preloadAll() {
  if (preloaded) return;
  preloaded = true;
  const run = () => Object.values(LOADERS).forEach((load) => load().catch(() => { /* réessayé à l'ouverture */ }));
  if (typeof window !== "undefined" && "requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 1500);
}
// encart affiché le temps de télécharger une page
function PageLoading() {
  return (
    <div className="vt-panel vt-cut-sm" role="status" style={{ padding: "12px 14px", display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: "var(--text-dim)" }}>
      <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> Chargement…
    </div>
  );
}

const STORAGE_KEY = "vt_players_v2";
const TOURNAMENTS_KEY = "vt_tournaments_v1";
const HIDDEN_TEAMS_KEY = "vt_hidden_teams_v1";
// list views keep their remembered scroll position; detail views always open at the top
const LIST_VIEWS = new Set(["home", "leaderboard", "tournaments", "records", "teams", "agents", "maps"]);
// players whose object changed between two versions of the list — only those need saving
const playerKeys = (list) => list.map((p) => saveKey.player(p.id));
function changedPlayers(before, after) {
  const previous = new Map(before.map((p) => [p.id, p]));
  return after.filter((p) => previous.get(p.id) !== p);
}
// ---------- navigation ----------
// Page affichée (elle vient de l'adresse : actualiser la garde), historique du navigateur et
// défilement. Une entrée d'historique par page visitée (onglet et période compris), avec sa
// position de défilement. history.state = { vt: index, prev: page d'avant } permet de
// retrouver la page précédente même après une actualisation.
// remet la page à une position de défilement dès qu'elle est assez haute (1,5 s au plus) ;
// renvoie la fonction qui arrête d'essayer
function retryScroll(target) {
  let frame = 0, stopped = false;
  const started = Date.now();
  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
    ["wheel", "touchstart", "keydown", "mousedown"].forEach((e) => window.removeEventListener(e, stop));
  };
  ["wheel", "touchstart", "keydown", "mousedown"].forEach((e) => window.addEventListener(e, stop, { passive: true }));
  const tick = () => {
    if (stopped) return;
    window.scrollTo(0, target);
    if (Math.abs(window.scrollY - target) <= 2 || Date.now() - started > 1500) { stop(); return; }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return stop;
}

function useAppNavigation(scrollPositions) {
  const [view, setViewState] = useState(() => hashToView(window.location.hash) || { name: "home" });
  const [initialNav] = useState(() => {
    const st = window.history.state;
    const idx = typeof st?.vt === "number" ? st.vt : 0;
    const entries = [];
    if (idx > 0 && st?.prev) entries[idx - 1] = { view: st.prev, scroll: 0 };
    entries[idx] = { view, scroll: 0 };
    return { idx, entries, mode: "replace", restoreScroll: null };
  });
  const nav = useRef(initialNav);
  // page précédente pour le bouton retour (avec son onglet) ; null si inconnue
  const [previousView, setPreviousView] = useState(() => initialNav.entries[initialNav.idx - 1]?.view || null);

  // changement de page : nouvelle entrée d'historique
  const setView = (next) => {
    const n = nav.current;
    const current = n.entries[n.idx]?.view;
    if (current && viewToHash(current) === viewToHash(next)) return;
    if (n.entries[n.idx]) n.entries[n.idx].scroll = window.scrollY;
    n.idx += 1;
    n.entries.length = n.idx;
    n.entries[n.idx] = { view: next, scroll: 0 };
    n.mode = "push";
    n.restoreScroll = null;
    setPreviousView(current || null);
    setViewState(next);
  };
  // changement d'onglet ou de période : même entrée d'historique
  const patchView = (patch) => {
    const n = nav.current;
    const next = { ...n.entries[n.idx].view, ...patch };
    Object.keys(patch).forEach((k) => { if (next[k] === undefined) delete next[k]; });
    n.entries[n.idx].view = next;
    n.mode = "replace";
    setViewState(next);
  };

  // Défilement à chaque changement de page (pas d'onglet) : retour en arrière → position
  // d'origine ; sinon les listes gardent leur position, les pages de détail s'ouvrent en haut
  const currentPage = pageKey(view);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const restore = nav.current.restoreScroll;
      nav.current.restoreScroll = null;
      const target = restore !== null ? restore : LIST_VIEWS.has(view.name) ? scrollPositions.current[view.name] || 0 : 0;
      window.scrollTo(0, target);
      // page encore en chargement (chargement à la demande, calculs) : trop courte pour la position
      // voulue → on réessaie pendant au plus 1,5 s, sauf si l'utilisateur fait défiler lui-même
      if (target > 0 && Math.abs(window.scrollY - target) > 2) stopRetry = retryScroll(target);
    });
    let stopRetry = null;
    return () => { cancelAnimationFrame(id); if (stopRetry) stopRetry(); };
  }, [currentPage]); // eslint-disable-line react-hooks/exhaustive-deps

  // page → adresse : une nouvelle page ajoute une entrée à l'historique du navigateur, un
  // changement d'onglet ou de période remplace l'entrée courante
  useEffect(() => {
    const n = nav.current;
    const hash = viewToHash(view);
    const state = { vt: n.idx, prev: n.entries[n.idx - 1]?.view || null };
    if (n.mode === "push" && window.location.hash) window.history.pushState(state, "", hash);
    else window.history.replaceState(state, "", hash);
    n.mode = "replace";
  }, [view]);

  // adresse → page : boutons précédent / suivant du navigateur, ou adresse tapée à la main
  useEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    const onNavigate = () => {
      const n = nav.current;
      const next = hashToView(window.location.hash) || { name: "home" };
      const st = window.history.state;
      // popstate puis hashchange pour le même déplacement : déjà traité
      if (st?.vt === n.idx && n.entries[n.idx] && viewToHash(n.entries[n.idx].view) === viewToHash(next)) return;
      if (n.entries[n.idx]) n.entries[n.idx].scroll = window.scrollY;
      if (typeof st?.vt === "number") {
        n.idx = st.vt;
        if (st.prev && !n.entries[n.idx - 1]) n.entries[n.idx - 1] = { view: st.prev, scroll: 0 };
        n.restoreScroll = n.entries[n.idx]?.scroll ?? null;
      } else {
        // adresse modifiée à la main : nouvelle entrée
        n.idx += 1;
        n.entries.length = n.idx;
        n.restoreScroll = null;
        window.history.replaceState({ vt: n.idx, prev: n.entries[n.idx - 1]?.view || null }, "", window.location.hash);
      }
      // état de page (filtres, tris) retrouvé depuis l'entrée gardée en mémoire
      const back = restoredView(n.entries[n.idx]?.view, next);
      n.entries[n.idx] = { scroll: 0, ...n.entries[n.idx], view: back };
      n.mode = "replace";
      setPreviousView(n.entries[n.idx - 1]?.view || null);
      setViewState((current) => (viewToHash(current) === viewToHash(back) ? current : back));
    };
    window.addEventListener("popstate", onNavigate);
    window.addEventListener("hashchange", onNavigate);
    return () => { window.removeEventListener("popstate", onNavigate); window.removeEventListener("hashchange", onNavigate); };
  }, []);

  return { view, setView, patchView, previousView };
}
// ---------- app ----------
export default function App() {
  const [players, setPlayers] = useState([]);
  const [teamLogos, setTeamLogos] = useState({});
  const [tournaments, setTournaments] = useState([]);
  const [hiddenTeams, setHiddenTeams] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [organizationsEnabled, setOrganizationsEnabled] = useState(false);
  const [teamIglEnabled, setTeamIglEnabled] = useState(false);
  const [matchOrderEnabled, setMatchOrderEnabled] = useState(false);
  const [matchOutcomeEnabled, setMatchOutcomeEnabled] = useState(false);
  const [matchPhaseEnabled, setMatchPhaseEnabled] = useState(false);
  const [tournamentWinnersEnabled, setTournamentWinnersEnabled] = useState(false);
  // agents / maps ajoutés depuis l'appli ; la version force le recalcul des stats qui en dépendent
  const [gameSettings, setGameSettings] = useState({ agents: [], maps: [] });
  const [gameSettingsEnabled, setGameSettingsEnabled] = useState(false);
  const [gameDataVersion, setGameDataVersion] = useState(0);
  const [loaded, setLoaded] = useState(false);
  // l'historique (tournois, matchs) arrive après l'essentiel : en attendant, lecture seule
  const [historyLoaded, setHistoryLoaded] = useState(false);
  // une fois l'historique chargé (appli affichée), préchargement des autres pages en arrière-plan
  useEffect(() => { if (historyLoaded) preloadAll(); }, [historyLoaded]);
  // échec du chargement : la modification reste bloquée tant qu'un nouvel essai n'a pas réussi
  // (sinon on pourrait réécrire la base à partir de données incomplètes)
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saveError, setSaveError] = useState("");
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const scrollPositions = useRef({ home: 0, leaderboard: 0, tournaments: 0, records: 0, teams: 0, agents: 0, maps: 0 });
  // la page affichée vient de l'adresse (#/joueur/…, #/equipe/…) : actualiser la garde
  const { view, setView, patchView, previousView } = useAppNavigation(scrollPositions);
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState(null); // 'addPlayer' | 'editProfile' | 'correctStats' | 'addMatch' | 'import' | 'createTournament' | 'addTeam' | 'editTeam' | 'addTournamentMatch' | 'finishTournament' | null
  const [editingTeam, setEditingTeam] = useState(null);
  const [editingMatch, setEditingMatch] = useState(null);
  // série de corrections lancée depuis Qualité des données : { tournamentId, visited: [matchIds déjà ouverts] }
  const [fixSession, setFixSession] = useState(null);
  const [sortKey, setSortKey] = useState("rating");
  const [sortDir, setSortDir] = useState("desc");
  const [dataFilters, setDataFilters] = useState(() => ({ ...DEFAULT_DATA_FILTERS, types: { ...DEFAULT_DATA_FILTERS.types } }));

  // All writes are optimistic: the UI updates immediately, then Supabase is updated in the
  // background. Writes run one after another (never in parallel) so an older save can't land
  // after a newer one and overwrite it. Each write names the elements it saves (saveKey) :
  // a later successful save of the same element clears its failure, and a retry rewrites the
  // current version of each failed element — never an outdated copy.
  const writeQueue = useRef(Promise.resolve());
  // état de sauvegarde affiché en haut de l'écran : en cours / enregistré / non enregistré
  const [pendingWrites, setPendingWrites] = useState(0);
  const [hasSaved, setHasSaved] = useState(false);
  const failedWrites = useRef(new Map());
  const writeSeq = useRef(0);
  const saveErrorFromWrite = useRef(false);
  const [failedCount, setFailedCount] = useState(0);
  // état courant, lu au moment d'une nouvelle tentative
  const latest = useRef({});
  useEffect(() => { latest.current = { players, tournaments, organizations, hiddenTeams, gameSettings }; });
  const persist = (write, context = "sauvegarde", keys = []) => {
    const seq = ++writeSeq.current;
    setPendingWrites((n) => n + 1);
    writeQueue.current = writeQueue.current
      .then(write)
      .then(() => {
        setHasSaved(true);
        // match bien enregistré : son brouillon local n'est plus utile
        keys.forEach((k) => { const { kind, parts } = parseSaveKey(k); if (kind === "match") clearSavedMatchDrafts(parts[0], parts[1]); });
        const before = failedWrites.current;
        failedWrites.current = recordSuccess(before, keys, seq);
        if (failedWrites.current !== before) {
          setFailedCount(failedWrites.current.size);
          if (failedWrites.current.size === 0 && saveErrorFromWrite.current) { saveErrorFromWrite.current = false; setSaveError(""); }
        }
      })
      .catch((error) => {
        // une écriture sans clé reste rejouable telle quelle
        const failureKeys = keys.length ? keys : [`write:${seq}`];
        failedWrites.current = recordFailure(failedWrites.current, failureKeys, { seq, context, write });
        setFailedCount(failedWrites.current.size);
        console.error(`[ValTrack] Échec ${context}:`, error);
        const denied = error?.code === "42501" || /row-level security/i.test(error?.message || "");
        saveErrorFromWrite.current = true;
        setSaveError(denied
          ? `Modification refusée (${context}) : connecte-toi pour modifier les données. Recharge la page pour retrouver l'état enregistré.`
          : `Échec de ${context} dans Supabase : ${error?.message || String(error)}. Recharge la page pour vérifier ce qui a été enregistré.`);
      })
      .finally(() => setPendingWrites((n) => Math.max(0, n - 1)));
  };
  // Une action complète = un seul lot, écrit d'un coup dans Supabase (tout ou rien) ; beaucoup
  // de mises à jour de matchs (rattachement aux phases, ordre) : envoyées par paquets
  const persistBatch = (parts, context) => {
    const batch = makeBatch(parts);
    if (isEmptyBatch(batch)) return;
    splitBatch(batch).forEach((b) => persist(() => saveBatchDb(b), context, batchKeys(b)));
  };
  // Protection des sauvegardes :
  // - copie dans le navigateur des éléments dont la sauvegarde a échoué (version actuelle),
  //   proposée au prochain lancement si la page est fermée avant une nouvelle tentative réussie ;
  // - avertissement du navigateur si on quitte pendant une sauvegarde ou après un échec.
  const [previousUnsaved] = useState(() => readUnsaved());
  const [previousUnsavedOpen, setPreviousUnsavedOpen] = useState(true);
  const [resendState, setResendState] = useState("");
  const hadFailures = useRef(false);
  useEffect(() => {
    if (failedCount > 0) {
      hadFailures.current = true;
      storeUnsaved(retryBatch(retryPlan(failedWrites.current), { players, tournaments, organizations }).batch);
    } else if (hadFailures.current) {
      hadFailures.current = false;
      storeUnsaved(null);
    }
  }, [failedCount, players, tournaments, organizations]);
  useEffect(() => {
    if (!pendingWrites && !failedCount) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pendingWrites, failedCount]);
  const resendPreviousUnsaved = async () => {
    setResendState("sending");
    try {
      for (const b of splitBatch(previousUnsaved.batch)) await saveBatchDb(b);
      clearUnsaved();
      window.location.reload();
    } catch (error) {
      setResendState(`Échec du renvoi : ${error?.message || String(error)}`);
    }
  };
  const dismissPreviousUnsaved = () => { if (!hadFailures.current) clearUnsaved(); setPreviousUnsavedOpen(false); };

  // relance les écritures en échec avec la version actuelle de chaque élément
  const retryFailedWrites = () => {
    const failures = failedWrites.current;
    failedWrites.current = new Map();
    setFailedCount(0);
    setSaveError("");
    saveErrorFromWrite.current = false;
    const { players: ps, tournaments: ts, organizations: os, hiddenTeams: hs, gameSettings: gs } = latest.current;
    // joueurs, organisations, tournois, équipes et matchs : un seul lot (une seule transaction)
    const { batch, deletedPlayerIds, others } = retryBatch(retryPlan(failures), { players: ps, tournaments: ts, organizations: os });
    deletedPlayerIds.forEach((id) => persist(() => deletePlayerDb(id), "la suppression du joueur", [saveKey.player(id)]));
    if (!isEmptyBatch(batch)) splitBatch(batch).forEach((b) => persist(() => saveBatchDb(b), "la nouvelle tentative de sauvegarde", batchKeys(b)));
    others.forEach((key) => {
      const { kind, parts } = parseSaveKey(key);
      const { write, context } = failures.get(key);
      if (kind === "setting") persist(() => saveGameSettingDb(parts[0], gs[parts[0]]), context, [key]);
      else if (kind === "hidden") persist(() => setHiddenTeamDb(parts[0], hs.includes(parts[0])), context, [key]);
      else persist(write, context, kind === "write" ? [] : [key]);
    });
  };

  // session Supabase : sans connexion, l'appli est en lecture seule (règles RLS de la base)
  useEffect(() => {
    if (!supabase) return undefined;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        setLoadError("");
        if (!isSupabaseConfigured) {
          throw new Error("Supabase n'est pas configuré. Ajoute VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY dans .env.");
        }

        // 1er affichage dès que les joueurs et les réglages sont là
        const applyEssential = (essential) => {
          if (cancelled) return;
          setPlayers((essential.players || []).map(migratePlayer));
          setHiddenTeams(essential.hiddenTeams || []);
          setCustomGameData(essential.gameSettings || {});
          setGameSettings(essential.gameSettings || { agents: [], maps: [] });
          setGameSettingsEnabled(Boolean(essential.gameSettingsEnabled));
          setGameDataVersion((v) => v + 1);
          setOrganizations(essential.organizations || []);
          setOrganizationsEnabled(Boolean(essential.organizationsEnabled));
          setTeamIglEnabled(Boolean(essential.teamIglEnabled));
          setMatchOrderEnabled(Boolean(essential.matchOrderEnabled));
          setMatchOutcomeEnabled(Boolean(essential.matchOutcomeEnabled));
          setMatchPhaseEnabled(Boolean(essential.matchPhaseEnabled));
          setTournamentWinnersEnabled(Boolean(essential.tournamentWinnersEnabled));
          setLoaded(true);
        };
        let data = await loadValtrackData({ onEssential: applyEssential });

        // Migration automatique depuis l'ancien window.storage, uniquement si la base Supabase
        // est encore vide et que l'ancien stockage existe dans l'environnement actuel.
        const dbIsEmpty = data.players.length === 0 && data.tournaments.length === 0;
        if (dbIsEmpty) {
          const legacy = await readLegacyWindowStorage({
            players: STORAGE_KEY,
            tournaments: TOURNAMENTS_KEY,
            teamLogos: "vt_team_logos_v1",
            hiddenTeams: HIDDEN_TEAMS_KEY,
          });

          if (legacy) {
            const legacyData = {
              players: (legacy.players || []).map(migratePlayer),
              tournaments: (legacy.tournaments || []).map(migrateTournament),
              teamLogos: legacy.teamLogos || {},
              hiddenTeams: legacy.hiddenTeams || [],
            };
            await migrateLegacySnapshotDb(legacyData);
            data = legacyData;
          }
        }

        if (cancelled) return;
        setPlayers((data.players || []).map(migratePlayer));
        setTournaments((data.tournaments || []).map(migrateTournament));
        setTeamLogos(data.teamLogos || {});
        setHiddenTeams(data.hiddenTeams || []);
        setCustomGameData(data.gameSettings || {});
        setGameSettings(data.gameSettings || { agents: [], maps: [] });
        setGameSettingsEnabled(Boolean(data.gameSettingsEnabled));
        setGameDataVersion((v) => v + 1);
        setOrganizations(data.organizations || []);
        setOrganizationsEnabled(Boolean(data.organizationsEnabled));
        setTeamIglEnabled(Boolean(data.teamIglEnabled));
        setMatchOrderEnabled(Boolean(data.matchOrderEnabled));
        setMatchOutcomeEnabled(Boolean(data.matchOutcomeEnabled));
        setMatchPhaseEnabled(Boolean(data.matchPhaseEnabled));
        setTournamentWinnersEnabled(Boolean(data.tournamentWinnersEnabled));
        setHistoryLoaded(true);

        // Les logos sont chargés après les données essentielles. Ils peuvent donc apparaître
        // progressivement sans empêcher le classement, la recherche ou les tris de fonctionner.
        loadTeamLogosDb((teamKey, url) => {
          // ancien logo migré : arrive seul
          if (!cancelled) setTeamLogos((prev) => ({ ...prev, [teamKey]: url }));
        }, (batch) => {
          // tous les logos déjà migrés : appliqués d'un coup
          if (!cancelled) setTeamLogos((prev) => ({ ...prev, ...batch }));
        }).catch((logoError) => {
          console.warn("[ValTrack] Chargement des logos en arrière-plan impossible :", logoError);
        });
      } catch (error) {
        console.error("[ValTrack] Chargement Supabase impossible:", error);
        if (!cancelled) setLoadError(error?.message || String(error));
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();

    return () => { cancelled = true; };
  }, [loadAttempt]);


  const openPlayer = (id) => {
    scrollPositions.current.leaderboard = window.scrollY;
    setView({ name: "player", id });
  };
  const openTournament = (id) => {
    scrollPositions.current.tournaments = window.scrollY;
    setView({ name: "tournament", id });
  };
  const openTeam = (teamKey) => {
    scrollPositions.current.teams = window.scrollY;
    setView({ name: "team", key: teamKey });
  };
  const backToLeaderboard = () => setView({ name: "leaderboard" });
  const backToTournaments = () => setView({ name: "tournaments" });

  const toggleSort = (key) => {
    // « Joueur » : A→Z, puis Z→A, puis par nationalité
    if (key === "name") {
      if (sortKey === "name" && sortDir === "asc") { setSortDir("desc"); return; }
      if (sortKey === "name" && sortDir === "desc") { setSortKey("nationality"); setSortDir("asc"); return; }
      setSortKey("name"); setSortDir("asc");
      return;
    }
    if (key === sortKey) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else { setSortKey(key); setSortDir("desc"); }
  };

  const setLogo = (teamName, file) => {
    const key = teamName.trim().toLowerCase();
    const previewUrl = file instanceof Blob ? URL.createObjectURL(file) : file;

    setTeamLogos((prev) => ({ ...prev, [key]: previewUrl }));

    persist(() =>
      setTeamLogoDb(key, file).then((publicUrl) => {
        setTeamLogos((prev) => ({ ...prev, [key]: publicUrl }));
        if (file instanceof Blob && previewUrl?.startsWith("blob:")) {
          URL.revokeObjectURL(previewUrl);
        }
      }),
      "la sauvegarde du logo",
      [saveKey.logo(key)]
    );
  };

  const updateGameSettings = (key, value) => {
    const next = { ...gameSettings, [key]: value };
    setCustomGameData(next);
    setGameSettings(next);
    setGameDataVersion((v) => v + 1);
    persist(() => saveGameSettingDb(key, value), key === "agents" ? "l'ajout d'agent" : "l'ajout de map", [saveKey.setting(key)]);
  };
  const addCustomAgent = (name, role) => {
    if (agentRole(name)) { setSaveError(`${canonicalAgent(name)} existe déjà dans la liste des agents.`); return; }
    updateGameSettings("agents", [...gameSettings.agents, { name, role }]);
  };
  const removeCustomAgent = (name) => updateGameSettings("agents", gameSettings.agents.filter((a) => a.name !== name));
  const addCustomMap = (name) => {
    if (getMaps().some((m) => m.toLowerCase() === name.toLowerCase())) { setSaveError(`${name} existe déjà dans la liste des maps.`); return; }
    updateGameSettings("maps", [...gameSettings.maps, name]);
  };
  const removeCustomMap = (name) => updateGameSettings("maps", gameSettings.maps.filter((m) => m !== name));

  // Met les profils à jour : arrivées transférées vers l'équipe, départs rendus agents libres
  // (renvoie les joueurs modifiés, à enregistrer avec l'organisation)
  const applyRosterChanges = ({ joinIds = [], freeAgentIds = [] } = {}, teamName, teamNames, date) => {
    if (!joinIds.length && !freeAgentIds.length) return [];
    const inThisClub = (p) => teamNames.has(normalizedTeamName(currentTeam(p)));
    const nextPlayers = players.map((p) => {
      if (joinIds.includes(p.id) && !inThisClub(p)) return transferPlayer(p, teamName, date);
      if (freeAgentIds.includes(p.id) && inThisClub(p)) return transferPlayer(p, "", date);
      return p;
    });
    const moved = changedPlayers(players, nextPlayers);
    if (moved.length) setPlayers(nextPlayers);
    return moved;
  };

  const setOrganizationState = (org) => setOrganizations((prev) => (prev.some((o) => o.id === org.id) ? prev.map((o) => (o.id === org.id ? org : o)) : [...prev, org]));
  const saveOrganization = (org, changes = null, teamNames = null) => {
    setOrganizationState(org);
    let moved = [];
    if (changes && teamNames) {
      const names = new Set([...teamNames, normalizedTeamName(org.name)]);
      moved = applyRosterChanges(changes, org.name, names, new Date().toISOString().slice(0, 10));
    }
    // l'organisation et les arrivées / départs de joueurs ensemble
    persistBatch({ organizations: [org], players: moved }, `la sauvegarde de l'organisation ${org.name}`);
  };

  const toggleHiddenTeam = (teamName) => {
    const key = teamName.trim().toLowerCase();
    const willBeHidden = !hiddenTeams.includes(key);
    setHiddenTeams((prev) => willBeHidden ? [...prev, key] : prev.filter((x) => x !== key));
    persist(() => setHiddenTeamDb(key, willBeHidden), "la visibilité de l'équipe", [saveKey.hidden(key)]);
  };

  const upsertPlayer = (p) => {
    setPlayers((prev) => {
      const idx = prev.findIndex((x) => x.id === p.id);
      if (idx === -1) return [...prev, p];
      const copy = [...prev];
      copy[idx] = p;
      return copy;
    });
    persist(() => upsertPlayerDb(p), `la sauvegarde de ${p.name}`, [saveKey.player(p.id)]);
    setModal(null);
  };

  // silent update (no modal to close) — used for trophies, added inline on the profile page
  const updatePlayer = (p) => {
    // la fiche affichée contient des valeurs calculées (MVP, MJ, Elo) : on garde les stats
    // réellement enregistrées pour ne jamais les figer en base
    const raw = byId(players).get(p.id);
    const next = raw ? { ...p, stats: raw.stats } : p;
    setPlayers((prev) => prev.map((x) => (x.id === p.id ? next : x)));
    persist(() => upsertPlayerDb(next), `la sauvegarde de ${p.name}`, [saveKey.player(p.id)]);
  };

  // Must stay synchronous because TeamModal immediately needs the returned player's id.
  const quickCreatePlayer = (name) => {
    const p = { id: uid(), name, nationality: "", teamHistory: [], trophies: [], stats: emptyStats() };
    setPlayers((prev) => [...prev, p]);
    persist(() => upsertPlayerDb(p), `la création de ${name}`, [saveKey.player(p.id)]);
    return p;
  };

  const deletePlayer = (playerId) => {
    setPlayers((prev) => prev.filter((p) => p.id !== playerId));
    persist(() => deletePlayerDb(playerId), "la suppression du joueur", [saveKey.player(playerId)]);
    setView({ name: "leaderboard" });
  };

  const importRows = (rows) => {
    const byName = new Map(players.map((p) => [p.name.toLowerCase(), p]));

    rows.forEach((row) => {
      const key = row.name.toLowerCase();
      const existing = byName.get(key);
      const player = existing
        ? { ...existing, stats: { ...existing.stats }, teamHistory: [...(existing.teamHistory || [])] }
        : { id: uid(), name: row.name, nationality: "", teamHistory: [], trophies: [], stats: emptyStats() };

      if (row.team && currentTeam(player) !== row.team) {
        player.teamHistory = [...player.teamHistory, { id: uid(), team: row.team, since: new Date().toISOString().slice(0, 10) }];
      }
      if (row.nationality) {
        const val = String(row.nationality).trim();
        const byCode = COUNTRIES.find((c) => c[0].toLowerCase() === val.toLowerCase());
        const byName2 = COUNTRIES.find((c) => normalizeHeader(c[1]) === normalizeHeader(val));
        player.nationality = byCode ? byCode[0] : byName2 ? byName2[0] : (val.length === 2 ? val.toUpperCase() : val);
      }
      STAT_FIELDS.forEach((f) => {
        if (row[f.key] !== undefined && row[f.key] !== "") player.stats[f.key] = row[f.key];
      });
      player.stats = computeDerived(resetAverageCounts(player.stats, existing?.stats));
      byName.set(key, player);
    });

    const nextPlayers = Array.from(byName.values());
    setPlayers(nextPlayers);
    { const changed = changedPlayers(players, nextPlayers); persist(() => upsertPlayersDb(changed), "l'import des joueurs", playerKeys(changed)); }
    setModal(null);
  };

  // ---- tournaments ----
  const upsertTournament = (t) => {
    setTournaments((prev) => {
      const idx = prev.findIndex((x) => x.id === t.id);
      if (idx === -1) return [...prev, t];
      const copy = [...prev];
      copy[idx] = t;
      return copy;
    });
    persist(() => upsertTournamentDb(t), `la sauvegarde du tournoi ${t.name}`, [saveKey.tournament(t.id)]);
  };

  // le tournoi le plus récent (ou sans date) reflète les effectifs actuels
  const isCurrentTournament = (tournamentId) => {
    const t = dataIndex(tournaments).tournament(tournamentId);
    if (!t) return false;
    if (!t.date) return true;
    return tournaments.every((x) => !x.date || x.date <= t.date);
  };

  // Roster actif d'une équipe existante, pour pré-remplir une inscription à un tournoi
  const teamRanking = useMemo(() => computeTeamElo(tournaments, undefined, organizations, players), [tournaments, organizations, players]);
  const suggestRoster = (name, organizationId) => {
    const wanted = normalizedTeamName(name);
    const entry = organizationId
      ? teamRanking.find((r) => r.key === organizationId)
      : teamRanking.find((r) => orgNames(r.key, tournaments, r.organization).has(wanted));
    if (entry) return { teamName: entry.name, ids: [...entry.roster.map((r) => r.id), ...entry.substitutes] };
    // équipe jamais inscrite : les joueurs dont le profil indique ce club
    const ids = players.filter((p) => normalizedTeamName(currentTeam(p)) === wanted).map((p) => p.id);
    return { teamName: name, ids };
  };

  const saveTeam = (tournamentId, team, newOrganization = null, extra = {}) => {
    // nouvelle organisation, transferts et équipe : un seul lot (l'organisation est écrite
    // avant l'équipe qui la référence)
    if (newOrganization) setOrganizationState(newOrganization);
    let moved = [];

    // Tournoi actuel : chaque joueur inscrit est rattaché à cette équipe sur son profil.
    // Un joueur ne pouvant être que dans un club, son ancien club le perd automatiquement.
    if (isCurrentTournament(tournamentId)) {
      const tournament = dataIndex(tournaments).tournament(tournamentId);
      const date = tournament?.date || new Date().toISOString().slice(0, 10);
      const names = orgNames(orgKeyOf(team), [...tournaments, { teams: [team] }], newOrganization || organizations.find((o) => o.id === team.organizationId));
      (extra.clubNames || []).forEach((n) => names.add(n));
      const departures = extra.freeAgentIds || [];
      const nextPlayers = players.map((p) => {
        // départ confirmé : le joueur n'est pas inscrit et a quitté l'équipe → agent libre
        if (departures.includes(p.id) && !team.playerIds.includes(p.id)) {
          return names.has(normalizedTeamName(currentTeam(p))) ? transferPlayer(p, "", date) : p;
        }
        if (!team.playerIds.includes(p.id)) return p;
        if (names.has(normalizedTeamName(currentTeam(p)))) return p;
        return transferPlayer(p, team.name, date);
      });
      moved = changedPlayers(players, nextPlayers);
      if (moved.length) setPlayers(nextPlayers);
    }
    setTournaments((prev) => prev.map((t) => {
      if (t.id !== tournamentId) return t;
      const idx = t.teams.findIndex((x) => x.id === team.id);
      const teams = idx === -1 ? [...t.teams, team] : t.teams.map((x) => (x.id === team.id ? team : x));
      return { ...t, teams };
    }));
    persistBatch({
      organizations: newOrganization ? [newOrganization] : [],
      players: moved,
      teams: [{ tournamentId, team }],
    }, `la sauvegarde de l'équipe ${team.name}`);
    setModal(null);
    setEditingTeam(null);
  };

  const saveTournamentMatch = (tournamentId, savedMatch, wasApplied) => {
    const tournamentBefore = dataIndex(tournaments).tournament(tournamentId);
    const previousMatch = tournamentBefore?.matches.find((m) => m.id === savedMatch.id) || null;
    // un nouveau match se place après les autres (ordre réglable ensuite avec les flèches)
    const match = !previousMatch && matchOrderEnabled && !Number.isFinite(savedMatch.order)
      ? { ...savedMatch, order: nextMatchOrder(tournamentBefore?.matches) }
      : savedMatch;

    setTournaments((prev) => prev.map((t) => {
      if (t.id !== tournamentId) return t;
      const exists = t.matches.some((m) => m.id === match.id);
      const matches = exists ? t.matches.map((m) => (m.id === match.id ? match : m)) : [...t.matches, match];
      return { ...t, matches: sortTournamentMatches(matches, t.date) };
    }));
    // le match, ses stats et les stats carrière des joueurs : un seul lot (tout ou rien)
    let changed = [];

    // Nouveau match appliqué : on ajoute ses stats une seule fois.
    // Match déjà appliqué puis modifié : on retire l'ancienne version, puis on ajoute la nouvelle.
    if (match.appliedToStats && !wasApplied) {
      const nextPlayers = players.map((p) => {
        const rowStats = match.stats[p.id];
        if (!rowStats) return p;
        const hasValue = Object.values(rowStats).some((v) => v !== "" && v !== undefined);
        if (!hasValue) return p;
        return { ...p, prevStats: p.stats, stats: applyMatchToStats(p.stats, rowStats) };
      });
      setPlayers(nextPlayers);
      changed = changedPlayers(players, nextPlayers);
    } else if (wasApplied && previousMatch) {
      const nextPlayers = players.map((p) => {
        const oldRow = previousMatch.stats?.[p.id];
        const newRow = match.stats?.[p.id];
        const oldHasValue = oldRow && Object.values(oldRow).some((v) => v !== "" && v !== undefined);
        const newHasValue = newRow && Object.values(newRow).some((v) => v !== "" && v !== undefined);
        if (!oldHasValue && !newHasValue) return p;

        let corrected = p.stats;
        if (oldHasValue) corrected = removeMatchFromStats(corrected, oldRow);
        if (newHasValue && match.appliedToStats) corrected = applyMatchToStats(corrected, newRow);
        // une modification ne déplace pas la référence des couleurs vert/rouge (seul un
        // nouveau match le fait) : sinon tout repasse en blanc après une simple correction
        return { ...p, stats: corrected };
      });
      setPlayers(nextPlayers);
      changed = changedPlayers(players, nextPlayers);
    }
    persistBatch({ matches: [{ tournamentId, match }], players: changed }, `la sauvegarde du match ${match.label}`);

    setModal(null);
    setEditingMatch(null);
  };

  const applyTournamentMatchNow = (tournamentId, matchId) => {
    const tournament = dataIndex(tournaments).tournament(tournamentId);
    const match = tournament?.matches.find((m) => m.id === matchId);
    if (!match || match.appliedToStats) return;

    const nextPlayers = players.map((p) => {
      const rowStats = match.stats[p.id];
      if (!rowStats) return p;
      const hasValue = Object.values(rowStats).some((v) => v !== "" && v !== undefined);
      if (!hasValue) return p;
      return { ...p, prevStats: p.stats, stats: applyMatchToStats(p.stats, rowStats) };
    });
    setPlayers(nextPlayers);
    setTournaments((prev) => prev.map((t) => (
      t.id === tournamentId ? { ...t, matches: t.matches.map((m) => (m.id === matchId ? { ...m, appliedToStats: true } : m)) } : t
    )));
    // stats carrière et drapeau « appliqué » ensemble : jamais un match compté deux fois ou pas du tout
    persistBatch({
      players: changedPlayers(players, nextPlayers),
      matchUpdates: [{ tournamentId, matchId, applied: true }],
    }, "l'application du match au classement");
  };

  // flèches de la liste des matchs : un cran plus tôt (-1) ou plus tard (+1) dans la journée
  const moveTournamentMatch = (tournamentId, matchId, dir) => {
    const tournament = dataIndex(tournaments).tournament(tournamentId);
    const next = tournament && moveMatch(tournament, matchId, dir);
    if (!next) return;
    const before = new Map(tournament.matches.map((m) => [m.id, m]));
    setTournaments((prev) => prev.map((t) => (t.id === tournamentId ? { ...t, matches: next } : t)));
    persistBatch({
      matchUpdates: next.filter((m) => before.get(m.id) !== m).map((m) => ({ tournamentId, matchId: m.id, order: m.order })),
    }, "l'ordre des matchs");
  };

  // winnerIds : une ou plusieurs équipes gagnantes (ex. un gagnant par groupe d'un qualifier)
  const finishTournament = (tournamentId, winnerIds) => {
    const tournament = dataIndex(tournaments).tournament(tournamentId);
    if (!tournament) return;
    const updatedTournament = { ...withWinners(tournament, winnerIds), finished: true };

    setTournaments((prev) => prev.map((t) => (t.id === tournamentId ? updatedTournament : t)));

    // vainqueurs et trophées ensemble (seuls les joueurs des équipes gagnantes sont modifiés)
    const nextPlayers = updateTournamentTrophies(players, tournament, { oldWinnerIds: [], newWinnerIds: winnersOf(updatedTournament), type: tournament.type, name: tournament.name, newId: uid });
    let changed = [];
    if (nextPlayers !== players) {
      setPlayers(nextPlayers);
      changed = changedPlayers(players, nextPlayers);
    }
    persistBatch({ tournaments: [updatedTournament], players: changed }, `la clôture du tournoi ${tournament.name}`);
    setModal(null);
  };

  // attached : matchs dont l'identifiant de phase change (option « Rattacher les matchs aux phases »)
  const updateTournamentInfo = (tournamentId, updates, attached = []) => {
    const tournament = dataIndex(tournaments).tournament(tournamentId);
    if (!tournament) return;
    // updates.winnerTeamIds : nouvelle liste des vainqueurs (tournoi terminé)
    const oldWinnerIds = winnersOf(tournament);
    const newWinnerIds = updates.winnerTeamIds !== undefined ? winnersOf(withWinners({}, updates.winnerTeamIds)) : oldWinnerIds;
    const winnerChanged = tournament.finished && (newWinnerIds.length !== oldWinnerIds.length || newWinnerIds.some((id) => !oldWinnerIds.includes(id)));
    const typeOrNameChanged = updates.type !== tournament.type || updates.name !== tournament.name;
    const attachedById = new Map(attached.map((m) => [m.id, m]));
    const { winnerTeamIds: _w, ...otherUpdates } = updates;
    const updatedTournament = { ...withWinners(tournament, newWinnerIds), ...otherUpdates, ...(attached.length ? { matches: tournament.matches.map((m) => attachedById.get(m.id) || m) } : {}) };

    setTournaments((prev) => prev.map((t) => (t.id === tournamentId ? updatedTournament : t)));
    let changed = [];

    if (tournament.finished) {
      // seuls les joueurs dont les trophées changent sont modifiés (et donc enregistrés)
      const nextPlayers = winnerChanged || typeOrNameChanged
        ? updateTournamentTrophies(players, tournament, { oldWinnerIds, newWinnerIds, type: updates.type || tournament.type, name: updates.name || tournament.name, newId: uid })
        : players;

      if (nextPlayers !== players) {
        setPlayers(nextPlayers);
        changed = changedPlayers(players, nextPlayers);
      }
    }
    // le tournoi et les trophées des joueurs ensemble. Pour les matchs rattachés, seul
    // l'identifiant de phase est envoyé : réécrire toutes leurs stats dépassait le délai de Supabase.
    persistBatch({
      tournaments: [updatedTournament], players: changed,
      matchUpdates: attached.map((m) => ({ tournamentId, matchId: m.id, phaseId: m.phaseId })),
    }, `la modification du tournoi ${tournament.name}`);
    setModal(null);
  };

  const toggleTeamEliminated = (tournamentId, teamId) => {
    const tournament = dataIndex(tournaments).tournament(tournamentId);
    const team = tournament?.teams.find((x) => x.id === teamId);
    if (!team) return;
    const updatedTeam = { ...team, eliminated: !team.eliminated };

    setTournaments((prev) => prev.map((t) => (
      t.id !== tournamentId ? t : { ...t, teams: t.teams.map((x) => (x.id === teamId ? updatedTeam : x)) }
    )));
    persist(() => upsertTeamDb(tournamentId, updatedTeam), `la mise à jour de l'équipe ${team.name}`, [saveKey.team(tournamentId, teamId)]);
  };

  // MVP/MJ are fully derived from every recorded match (applied or not) — never stored,
  // so there's nothing to keep in sync
  const mvpMjCounts = useMemo(() => computeMvpMjCounts(tournaments), [tournaments]);
  // Elo individuel : recalculé à partir de tous les matchs, jamais stocké non plus
  const playerElo = useMemo(() => computePlayerElo(tournaments), [tournaments]);
  const displayPlayers = useMemo(() => players.map((p) => ({
    ...p,
    stats: {
      ...p.stats,
      // historique pas encore chargé : « — » plutôt qu'un faux Elo de départ
      mvp: historyLoaded ? mvpMjCounts[p.id]?.mvp || 0 : "",
      mj: historyLoaded ? mvpMjCounts[p.id]?.mj || 0 : "",
      elo: historyLoaded ? playerElo.get(p.id)?.elo ?? ELO_START : "",
    },
  })), [players, mvpMjCounts, playerElo, historyLoaded]);

  // stats du périmètre calculées une fois ; le minimum de rounds ne fait que masquer des lignes
  const { minRounds: leaderboardMinRounds, ...scopeFilters } = dataFilters;
  const scopeFiltersKey = JSON.stringify(scopeFilters);
  const scopedLeaderboardPlayers = useMemo(
    () => buildFilteredLeaderboardPlayers(displayPlayers, tournaments, { ...JSON.parse(scopeFiltersKey), minRounds: "" }),
    [displayPlayers, tournaments, scopeFiltersKey]
  );
  const filteredLeaderboardPlayers = useMemo(
    () => filterMinRounds(scopedLeaderboardPlayers, leaderboardMinRounds),
    [scopedLeaderboardPlayers, leaderboardMinRounds]
  );

  const activePlayer = view.name === "player" ? displayPlayers.find((p) => p.id === view.id) : null;
  // the raw (non-overlaid) player — used for anything that can save, so the live MVP/MJ
  // snapshot never gets baked into real storage
  const rawActivePlayer = view.name === "player" ? byId(players).get(view.id) : null;
  const activePlayerId = view.name === "player" ? view.id : null;
  // sans Supabase configuré, rien ne s'enregistre de toute façon : on ne bloque pas l'interface
  // pendant le chargement de l'historique, rien n'est modifiable (les calculs seraient incomplets)
  const historyPending = !historyLoaded && !loadError;
  // modifier n'est possible qu'avec toutes les données chargées sans erreur
  const canEdit = (!supabase || Boolean(session)) && historyLoaded && !loadError;

  // densité des tableaux, retenue sur l'appareil
  const [compactTables, setCompactTablesState] = useState(() => { try { return localStorage.getItem("valtrack:density") === "compact"; } catch { return false; } });
  const setCompactTables = (value) => { setCompactTablesState(value); try { localStorage.setItem("valtrack:density", value ? "compact" : "comfortable"); } catch { /* stockage indisponible */ } };
  // entrées du menu (barre latérale et menu horizontal)
  const navItems = [
    { id: "home", group: "Compétition", views: ["home"], icon: <House size={15} />, label: "Accueil", onClick: () => setView({ name: "home" }) },
    { id: "tournaments", group: "Compétition", views: ["tournaments", "tournament", "match"], icon: <Trophy size={15} />, label: "Tournois", onClick: backToTournaments },
    { id: "leaderboard", group: "Analyses", views: ["leaderboard", "player"], icon: <Award size={15} />, label: "Classement", onClick: backToLeaderboard },
    { id: "eloHistory", group: "Analyses", views: ["eloHistory"], icon: <Activity size={15} />, label: "Classement historique", onClick: () => setView({ name: "eloHistory" }) },
    { id: "teams", group: "Analyses", views: ["teams", "team"], icon: <Shield size={15} />, label: "Équipes", onClick: () => setView({ name: "teams" }) },
    { id: "rosters", group: "Analyses", views: ["rosters"], icon: <Users size={15} />, label: "Rosters", onClick: () => setView({ name: "rosters" }) },
    { id: "agents", group: "Analyses", views: ["agents", "agent"], icon: <Crosshair size={15} />, label: "Agents", onClick: () => setView({ name: "agents" }) },
    { id: "maps", group: "Analyses", views: ["maps", "map"], icon: <MapIcon size={15} />, label: "Maps", onClick: () => setView({ name: "maps" }) },
    { id: "igl", group: "Analyses", views: ["igl", "iglPlayer"], icon: <Megaphone size={15} />, label: "IGL", onClick: () => setView({ name: "igl" }) },
    { id: "scouting", group: "Analyses", views: ["scouting"], icon: <Binoculars size={15} />, label: "Scouting", onClick: () => setView({ name: "scouting" }) },
    { id: "records", group: "Analyses", views: ["records"], icon: <Flame size={15} />, label: "Records", onClick: () => setView({ name: "records" }) },
    { id: "compare", group: "Analyses", views: ["compare"], icon: <GitCompare size={15} />, label: "Comparateur", onClick: () => setView({ name: "compare" }) },
    { id: "quality", group: "Gestion", views: ["quality"], icon: <ClipboardCheck size={15} />, label: "Qualité des données", onClick: () => setView({ name: "quality" }) },
  ];
  const brand = (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div className="vt-cut-sm" style={{ background: "var(--red)", width: 34, height: 34, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Swords size={18} color="#180508" />
      </div>
      <div>
        <div className="vt-display" style={{ fontSize: 24, fontWeight: 700, letterSpacing: "0.04em", lineHeight: 1 }}>VALTRACK</div>
        <div className="vt-label" style={{ color: "var(--text-dim)" }}>Registre de performances</div>
      </div>
    </div>
  );
  // une ligne par joueur et par map où son agent est connu (profils, rôles, agent habituel)
  const agentPlays = useMemo(() => collectAgentPlays(tournaments), [tournaments, gameDataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const iglStats = useMemo(() => collectIglStats(tournaments), [tournaments]);
  const activeClubStatuses = useMemo(
    () => (activePlayerId ? clubStatusesForPlayer(activePlayerId, tournaments, players, { organizations, playerElo }) : []),
    [activePlayerId, tournaments, players, organizations, playerElo],
  );
  const activeTournament = view.name === "tournament" ? dataIndex(tournaments).tournament(view.id) : null;
  // tournoi du match ouvert dans la page Match (pour pouvoir le modifier depuis cette page)
  const matchTournament = view.name === "match" ? findMatch(tournaments, view.id)?.tournament || null : null;
  const fixTournament = fixSession ? dataIndex(tournaments).tournament(fixSession.tournamentId) || null : null;
  const editTournament = activeTournament || matchTournament || fixTournament;
  // centre de correction : position dans la série, problèmes du match ouvert, match suivant
  const fixQueue = useMemo(() => {
    if (!fixTournament || !editingMatch) return null;
    const list = matchesToFix(fixTournament);
    const current = list.find((m) => m.matchId === editingMatch.id);
    const next = nextMatchToFix(list, editingMatch.id, fixSession.visited);
    const visited = fixSession.visited.length;
    const remaining = list.filter((m) => m.matchId !== editingMatch.id && !fixSession.visited.includes(m.matchId)).length;
    return { position: visited + 1, total: visited + 1 + remaining, problems: current?.problems || [], nextId: next?.matchId || null };
  }, [fixTournament, editingMatch, fixSession]);
  const openFix = (tournamentId, matchId, visited = []) => {
    const found = dataIndex(tournaments).match(matchId);
    const match = found?.tournament.id === tournamentId ? found.match : null;
    if (!match) return;
    setFixSession({ tournamentId, visited });
    setEditingMatch(match);
    setModal("addTournamentMatch");
  };
  const closeMatchEditor = () => { setModal(null); setEditingMatch(null); setFixSession(null); };
  // Nom d'une page pour le bouton retour : « Nova Esports · Matchs », « Masters 2024 »…
  const viewTitle = (v) => {
    const lists = { home: "Accueil", leaderboard: "Classement", tournaments: "Tournois", records: "Records", teams: "Équipes", agents: "Agents", maps: "Maps", quality: "Qualité des données", eloHistory: "Classement historique", igl: "IGL", scouting: "Scouting", rosters: "Rosters" };
    let title = lists[v.name] || "";
    if (v.name === "quality" && v.id) title = `Qualité · ${dataIndex(tournaments).tournament(v.id)?.name || "tournoi"}`;
    if (v.name === "player") title = byId(players).get(v.id)?.name || "Joueur";
    if (v.name === "tournament") title = dataIndex(tournaments).tournament(v.id)?.name || "Tournoi";
    if (v.name === "agent") title = v.agent;
    if (v.name === "iglPlayer") title = `IGL · ${byId(players).get(v.id)?.name || "Joueur"}`;
    if (v.name === "compare") {
      const nameOf = (id) => byId(players).get(id)?.name || "?";
      title = v.b ? `${nameOf(v.a)} vs ${nameOf(v.b)}` : `Comparer ${nameOf(v.a)}`;
    }
    if (v.name === "map") title = v.map;
    if (v.name === "team") {
      let name = organizations.find((o) => o.id === v.key)?.name || "";
      if (!name) name = dataIndex(tournaments).orgName(v.key);
      title = name || "Équipe";
    }
    if (v.name === "match") {
      const found = findMatch(tournaments, v.id);
      const teamName = (id) => dataIndex(tournaments).teamOf(found?.tournament, id)?.name || "?";
      title = found ? `${teamName(found.match.teamAId)} vs ${teamName(found.match.teamBId)}` : "Match";
    }
    const tab = v.tab ? tabLabel(v.name, v.tab) : "";
    return tab ? `${title} · ${tab}` : title;
  };
  const navigateTo = (next) => {
    if (LIST_VIEWS.has(view.name)) scrollPositions.current[view.name] = window.scrollY;
    setView(next);
  };

  return (
    <CanEditContext.Provider value={canEdit}>
    <NavigateContext.Provider value={navigateTo}>
    <ViewContext.Provider value={{ view, patchView }}>
    <BackContext.Provider value={{ label: previousView ? viewTitle(previousView) : "", goBack: previousView ? () => window.history.back() : null }}>
    <div className={"vt-root" + (compactTables ? " vt-compact" : "")} style={{ paddingBottom: 60 }}>
      <Styles />
      <ConfirmHost>
      <Sidebar items={navItems} view={view} brand={brand} compact={compactTables} onToggleCompact={setCompactTables} />
      <div className="vt-shell">
      <div style={{ maxWidth: 1450, margin: "0 auto", padding: "28px 20px" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14, marginBottom: 20 }}>
          <div className="vt-brand-top">{brand}</div>
          <GlobalSearch players={players} tournaments={tournaments} organizations={organizations} onNavigate={(next) => setView(next)} gameDataVersion={gameDataVersion} />
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {!loaded && <Loader2 className="vt-mono" size={18} style={{ animation: "spin 1s linear infinite", color: "var(--text-dim)" }} />}
            <SaveStatus pending={pendingWrites} failed={failedCount} saved={hasSaved} onRetry={retryFailedWrites} />
            {supabase && (session ? (
              <>
                <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{session.user?.email}</span>
                {canEdit && (
                  <button className="vt-btn vt-cut-sm" style={{ padding: "6px 10px", fontSize: 11 }}
                    title="Télécharger une copie complète des données (joueurs, tournois, matchs, logos, réglages) en JSON"
                    onClick={() => downloadText(exportFileName("sauvegarde", "json"),
                      JSON.stringify(buildBackup({ players, tournaments, teamLogos, organizations, hiddenTeams, gameSettings }), null, 2), "application/json")}>
                    <Download size={13} /> Sauvegarde
                  </button>
                )}
                <button className="vt-btn vt-cut-sm" style={{ padding: "6px 10px", fontSize: 11 }} onClick={() => supabase.auth.signOut()}>Déconnexion</button>
              </>
            ) : (
              <button className="vt-btn vt-cut-sm" style={{ padding: "6px 10px", fontSize: 11 }} onClick={() => setModal("login")}>Connexion</button>
            ))}
          </div>
        </header>

        {authReady && !canEdit && historyLoaded && !loadError && (
          <div className="vt-cut-sm" style={{ background: "var(--panel)", border: "1px solid var(--line)", color: "var(--text-dim)", padding: "10px 14px", fontSize: 13, marginBottom: 18, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span>Mode lecture seule — connecte-toi pour modifier les données.</span>
            <button className="vt-btn vt-cut-sm" style={{ padding: "5px 10px", fontSize: 11 }} onClick={() => setModal("login")}>Connexion</button>
          </div>
        )}

        {loadError && (
          <div className="vt-cut-sm" role="alert" style={{ background: "var(--red-dim)", border: "1px solid var(--red)", color: "var(--red)", padding: "10px 14px", fontSize: 13, marginBottom: 18, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span>⚠ Chargement impossible : {loadError}. {historyLoaded ? "" : "Les données affichées sont incomplètes : la modification est désactivée."}</span>
            {isSupabaseConfigured && <button className="vt-btn vt-cut-sm" style={{ padding: "5px 10px", fontSize: 11 }} onClick={() => setLoadAttempt((n) => n + 1)}>Réessayer</button>}
          </div>
        )}

        {saveError && (
          <div className="vt-cut-sm" style={{ background: "var(--red-dim)", border: "1px solid var(--red)", color: "var(--red)", padding: "10px 14px", fontSize: 13, marginBottom: 18 }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
              <span>⚠ {saveError}</span>
              <button onClick={() => setSaveError("")} title="Masquer" style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0, display: "flex" }}><X size={14} /></button>
            </div>
          </div>
        )}

        {previousUnsaved && previousUnsavedOpen && canEdit && (() => {
          const summary = summarizeUnsaved(previousUnsaved.batch, tournaments);
          return (
            <div className="vt-cut-sm" style={{ background: "var(--panel)", border: "1px solid var(--gold)", padding: "10px 14px", fontSize: 13, marginBottom: 18 }}>
              <div style={{ color: "var(--gold)", fontWeight: 600, marginBottom: 4 }}>
                ⚠ {summary.count} modification{summary.count > 1 ? "s" : ""} non enregistrée{summary.count > 1 ? "s" : ""} lors de ta dernière session ({new Date(previousUnsaved.savedAt).toLocaleString("fr-FR")})
              </div>
              <div style={{ color: "var(--text-dim)", marginBottom: 8 }}>
                {summary.items.slice(0, 5).join(" · ")}{summary.count > 5 ? ` · et ${summary.count - 5} autre${summary.count - 5 > 1 ? "s" : ""}` : ""}.
                {" "}Renvoyer remplace la version en ligne de ces éléments, même si elle a été modifiée depuis un autre appareil.
              </div>
              {resendState && resendState !== "sending" && <div style={{ color: "var(--red)", marginBottom: 8 }}>{resendState}</div>}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="vt-btn vt-btn-primary vt-cut-sm" disabled={resendState === "sending"} onClick={resendPreviousUnsaved}>
                  {resendState === "sending" ? "Envoi…" : "Renvoyer"}
                </button>
                <button className="vt-btn vt-cut-sm" disabled={resendState === "sending"} onClick={dismissPreviousUnsaved}>Ignorer</button>
              </div>
            </div>
          );
        })()}

        {/* menu principal : barre latérale sur ordinateur, menu horizontal qui défile sur petit écran */}
        <TopNav items={navItems} view={view} />

        {/* le classement s'affiche dès l'arrivée des joueurs ; les autres pages ont besoin de l'historique */}
        {historyPending && (
          <div className="vt-panel vt-cut-sm" role="status" style={{ padding: "10px 14px", marginBottom: 14, display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: "var(--text-dim)" }}>
            <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
            Chargement de l'historique (tournois, matchs, Elo)… {view.name === "leaderboard" ? "Elo, MVP et MJ s'afficheront dans un instant." : "Cette page s'affichera dans un instant."}
          </div>
        )}
        {!historyLoaded && loaded && loadError && view.name !== "leaderboard" && (
          <div className="vt-panel vt-cut-sm" style={{ padding: 18, color: "var(--text-dim)", fontSize: 14 }}>Cette page a besoin de l'historique (tournois, matchs), qui n'a pas pu être chargé.</div>
        )}
        <Suspense fallback={<PageLoading />}>
        {(historyLoaded || view.name === "leaderboard") && (<>
        {view.name === "home" && <Home tournaments={tournaments} players={players} organizations={organizations} hiddenTeams={hiddenTeams} teamLogos={teamLogos} />}
        {view.name === "records" && <RecordsView tournaments={tournaments} players={players} organizations={organizations} filters={dataFilters} onFiltersChange={setDataFilters} />}
        {view.name === "teams" && <TeamsLeaderboard tournaments={tournaments} players={players} organizations={organizations} teamLogos={teamLogos} hiddenTeams={hiddenTeams} onToggleHidden={toggleHiddenTeam} onOpenTeam={openTeam} />}
        {view.name === "agents" && (
          <AgentsView tournaments={tournaments} players={players} teamLogos={teamLogos} onSetLogo={canEdit ? setLogo : undefined}
            gameDataVersion={gameDataVersion} settingsEnabled={gameSettingsEnabled} onAddAgent={addCustomAgent} onRemoveAgent={removeCustomAgent} onOpenAgent={(agent) => { scrollPositions.current.agents = window.scrollY; setView({ name: "agent", agent }); }} />
        )}
        {view.name === "agent" && (
          <AgentDetail
            agent={view.agent} tournaments={tournaments} players={players} teamLogos={teamLogos} onSetLogo={canEdit ? setLogo : undefined} gameDataVersion={gameDataVersion}
            onBack={() => setView({ name: "agents" })}
            onOpenPlayer={(id) => setView({ name: "player", id })}
            onOpenTeam={openTeam}
          />
        )}
        {view.name === "match" && (
          <MatchPage
            matchId={view.id} tournaments={tournaments} players={players} teamLogos={teamLogos}
            onBack={(tournamentId) => setView(tournamentId ? { name: "tournament", id: tournamentId } : { name: "tournaments" })}
            onEdit={(_t, m) => { setEditingMatch(m); setModal("addTournamentMatch"); }}
            onOpenPlayer={(id) => setView({ name: "player", id })}
            onOpenTeam={(team) => openTeam(orgKeyOf(team))}
          />
        )}
        {view.name === "rosters" && <RostersView tournaments={tournaments} players={displayPlayers} />}
        {view.name === "scouting" && <ScoutingView tournaments={tournaments} players={displayPlayers} agentPlays={agentPlays} />}
        {view.name === "igl" && <IglView tournaments={tournaments} players={displayPlayers} />}
        {view.name === "iglPlayer" && <IglDetail view={view} tournaments={tournaments} players={displayPlayers} onBack={() => setView({ name: "igl" })} />}
        {view.name === "quality" && <DataQualityView tournaments={tournaments} tournamentId={view.id || ""} onSelectTournament={(id) => setView(id ? { name: "quality", id } : { name: "quality" })} onBack={() => setView({ name: "tournaments" })} onFix={(tid, mid) => openFix(tid, mid)} />}
        {view.name === "maps" && (
          <MapsView tournaments={tournaments} gameDataVersion={gameDataVersion} settingsEnabled={gameSettingsEnabled}
            onAddMap={addCustomMap} onRemoveMap={removeCustomMap}
            onOpenMap={(map) => { scrollPositions.current.maps = window.scrollY; setView({ name: "map", map }); }} />
        )}
        {view.name === "map" && (
          <MapDetail mapName={view.map} tournaments={tournaments} teamLogos={teamLogos}
            onBack={() => setView({ name: "maps" })} onOpenTeam={openTeam}
            onOpenAgent={(agent) => setView({ name: "agent", agent })} />
        )}
        {view.name === "team" && (
          <TeamProfile
            teamKey={view.key}
            tournaments={tournaments}
            players={players}
            organizations={organizations}
            organizationsEnabled={organizationsEnabled}
            playerElo={playerElo}
            agentPlays={agentPlays}
            onSaveOrganization={saveOrganization}
            teamLogos={teamLogos}
            hiddenTeams={hiddenTeams}
            onToggleHidden={toggleHiddenTeam}
            onBack={() => setView({ name: "teams" })}
            onOpenPlayer={(id) => setView({ name: "player", id })}
          />
        )}

        {view.name === "eloHistory" && (
          <EloHistoryView tournaments={tournaments} players={players} onBack={backToLeaderboard}
            onOpenPlayer={(id) => setView({ name: "player", id })} onOpenTeam={openTeam} />
        )}
        {view.name === "leaderboard" && (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 18, alignItems: "center" }}>
              <div className="vt-panel vt-cut-sm" style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", flex: "1 1 220px" }}>
                <Search size={15} color="#8792A0" />
                <input
                  placeholder="Rechercher un joueur…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  style={{ background: "none", border: "none", outline: "none", color: "var(--text)", fontSize: 14, width: "100%" }}
                />
              </div>
              <button className="vt-btn vt-cut-sm" onClick={() => setView({ name: "eloHistory" })} title="Le classement Elo à la fin de chaque tournoi ou saison"><Activity size={14} /> Classement historique</button>
              {canEdit && <button className="vt-btn vt-cut-sm" onClick={() => setModal("import")}><Upload size={14} /> Importer</button>}
              {canEdit && <button className="vt-btn vt-btn-primary vt-cut-sm" onClick={() => setModal("addPlayer")}><Plus size={14} /> Joueur</button>}
            </div>
            <DataFiltersPanel filters={dataFilters} onChange={setDataFilters} tournaments={tournaments} organizations={organizations} />
            <Leaderboard
              players={filteredLeaderboardPlayers}
              query={query}
              onOpenPlayer={openPlayer}
              sortKey={sortKey}
              sortDir={sortDir}
              onSort={toggleSort}
              teamLogos={teamLogos}
              // vert/rouge = évolution depuis le dernier match, valable seulement pour les stats
              // carrière : avec un filtre (année, tournoi…), la comparaison n'aurait pas de sens
              showEvolution={!hasScopedDataFilter(dataFilters)}
            />
          </>
        )}

        {activePlayer && (
          <PlayerDetail
            player={activePlayer}
            players={displayPlayers}
            eloHistory={playerElo.get(activePlayer.id)?.history || []}
            clubStatuses={activeClubStatuses}
            onSetLogo={canEdit ? setLogo : undefined}
            agentProfile={activePlayerId ? playerAgentProfile(activePlayerId, agentPlays) : null}
            iglCount={activePlayerId ? iglStats.get(activePlayerId)?.overall || null : null}
            onOpenTeam={openTeam}
            tournaments={tournaments}
            teamLogos={teamLogos}
            onBack={backToLeaderboard}
            onAddMatch={() => setModal("addMatch")}
            onEditProfile={() => setModal("editProfile")}
            onCorrectStats={() => setModal("correctStats")}
            onDeletePlayer={() => deletePlayer(activePlayer.id)}
            onUpdate={updatePlayer}
          />
        )}

        {view.name === "compare" && (
          <PlayerCompare view={view} players={displayPlayers} tournaments={tournaments} agentPlays={agentPlays} playerElo={playerElo}
            teamLogos={teamLogos} onBack={backToLeaderboard} />
        )}

        {view.name === "tournaments" && (
          <>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
              <button className="vt-btn vt-cut-sm" onClick={() => setView({ name: "quality" })}><ListPlus size={14} /> Qualité des données</button>
              {canEdit && <button className="vt-btn vt-btn-primary vt-cut-sm" onClick={() => setModal("createTournament")}><Plus size={14} /> Nouveau tournoi</button>}
            </div>
            <TournamentsList tournaments={tournaments} onOpen={openTournament} teamLogos={teamLogos} />
          </>
        )}

        {activeTournament && (
          <TournamentDetail
            key={activeTournament.id}
            tournament={activeTournament}
            tournaments={tournaments}
            players={players}
            agentPlays={agentPlays}
            teamLogos={teamLogos}
            onBack={backToTournaments}
            onOpenPlayer={openPlayer}
            onOpenTeam={openTeam}
            onOpenQuality={() => setView({ name: "quality", id: activeTournament.id })}
            onAddTeam={() => { setEditingTeam(null); setModal("addTeam"); }}
            onEditTeam={(team) => { setEditingTeam(team); setModal("editTeam"); }}
            onAddMatch={() => { setEditingMatch(null); setModal("addTournamentMatch"); }}
            onEditMatch={(m) => { setEditingMatch(m); setModal("addTournamentMatch"); }}
            onApplyMatch={(matchId) => applyTournamentMatchNow(activeTournament.id, matchId)}
            onFinish={() => setModal("finishTournament")}
            onEditInfo={() => setModal("editTournament")}
            onToggleEliminated={(teamId) => toggleTeamEliminated(activeTournament.id, teamId)}
            onMoveMatch={matchOrderEnabled ? (matchId, dir) => moveTournamentMatch(activeTournament.id, matchId, dir) : undefined}
          />
        )}
        </>)}
        </Suspense>
      </div>
      </div>

      {/* fenêtres d'édition : téléchargées à leur ouverture, sans encart de chargement */}
      <Suspense fallback={null}>
      {modal === "addPlayer" && <PlayerFormModal onClose={() => setModal(null)} onSave={upsertPlayer} />}
      {modal === "editProfile" && activePlayer && <ProfileEditModal player={rawActivePlayer} teamLogos={teamLogos} onSetLogo={setLogo} onClose={() => setModal(null)} onSave={upsertPlayer} />}
      {modal === "correctStats" && activePlayer && <StatsCorrectionModal player={rawActivePlayer} onClose={() => setModal(null)} onSave={upsertPlayer} />}
      {modal === "addMatch" && activePlayer && <AddMatchModal player={rawActivePlayer} onClose={() => setModal(null)} onSave={upsertPlayer} />}
      {modal === "login" && <LoginModal onClose={() => setModal(null)} />}
      {modal === "import" && <ImportModal onClose={() => setModal(null)} onImport={importRows} />}

      {modal === "createTournament" && <CreateTournamentModal onClose={() => setModal(null)} onSave={(t) => { upsertTournament(t); setModal(null); setView({ name: "tournament", id: t.id }); }} />}
      {modal === "editTournament" && activeTournament && (
        <EditTournamentModal
          tournament={activeTournament}
          onClose={() => setModal(null)}
          phaseLinkEnabled={matchPhaseEnabled}
          multipleWinners={tournamentWinnersEnabled}
          onSave={(updates, attached) => updateTournamentInfo(activeTournament.id, updates, attached)}
        />
      )}
      {(modal === "addTeam" || modal === "editTeam") && activeTournament && (
        <TeamModal
          tournament={activeTournament}
          team={editingTeam}
          players={players}
          organizations={organizations}
          organizationsEnabled={organizationsEnabled}
          teamIglEnabled={teamIglEnabled}
          suggestIgl={(name, organizationId) => lastIglOfOrg(tournaments,
            organizationId || organizations.find((o) => normalizedTeamName(o.name) === normalizedTeamName(name))?.id || "name:" + normalizedTeamName(name),
            { tournamentId: activeTournament.id })}
          suggestRoster={suggestRoster}
          isCurrentTournament={isCurrentTournament(activeTournament.id)}
          onCreatePlayer={quickCreatePlayer}
          onClose={() => { setModal(null); setEditingTeam(null); }}
          onSave={(team, newOrganization, extra) => saveTeam(activeTournament.id, team, newOrganization, extra)}
        />
      )}
      {modal === "addTournamentMatch" && editTournament && (
        <MatchEditor
          key={editingMatch?.id || "new"}
          tournament={editTournament}
          fixQueue={fixQueue}
          players={players}
          existingMatch={editingMatch}
          usualAgents={usualAgentsOf(agentPlays, tournaments, { tournamentId: editTournament.id, matchId: editingMatch?.id })}
          teamLogos={teamLogos}
          matchOrderEnabled={matchOrderEnabled}
          outcomeEnabled={matchOutcomeEnabled}
          phaseLinkEnabled={matchPhaseEnabled}
          defaultIgl={(team) => {
            // l'IGL du tournoi s'applique déjà tout seul : rien à pré-remplir dans le match
            if (!team || team.iglId) return null;
            const id = lastIglOfOrg(tournaments, orgKeyOf(team), { tournamentId: editTournament.id, matchId: editingMatch?.id });
            return id && team.playerIds.includes(id) ? id : null;
          }}
          onClose={closeMatchEditor}
          onSave={(match, wasApplied, { next = false } = {}) => {
            const tournamentId = editTournament.id;
            const nextId = next ? fixQueue?.nextId : null;
            const visited = [...(fixSession?.visited || []), match.id];
            saveTournamentMatch(tournamentId, match, wasApplied);
            // enregistré : on ouvre le match suivant à reprendre, ou on termine la série
            if (nextId) openFix(tournamentId, nextId, visited);
            else setFixSession(null);
          }}
        />
      )}
      {modal === "finishTournament" && activeTournament && (
        <FinishTournamentModal
          tournament={activeTournament}
          onClose={() => setModal(null)}
          multipleWinners={tournamentWinnersEnabled}
          onSave={(winnerIds) => finishTournament(activeTournament.id, winnerIds)}
        />
      )}
      </Suspense>
      </ConfirmHost>
    </div>
    </BackContext.Provider>
    </ViewContext.Provider>
    </NavigateContext.Provider>
    </CanEditContext.Provider>
  );
}
