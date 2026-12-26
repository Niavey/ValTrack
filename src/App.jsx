import { useState, useEffect, useMemo, useRef, useDeferredValue, createContext, useContext } from "react";
import {
  Search, Plus, Upload, X, ChevronLeft, Crosshair,
  Trash2, ArrowUp, ArrowDown, Swords, Loader2, Pencil, UserCog, ListPlus,
  Trophy, Award, Image as ImageIcon, Globe, Users, Crown, Flame, GitCompare, Shield, UserX, Map as MapIcon, Activity,
} from "lucide-react";
import "flag-icons/css/flag-icons.min.css";
import { isSupabaseConfigured, supabase } from "./supabaseClient";
import {
  loadValtrackData, upsertPlayerDb, upsertPlayersDb, deletePlayerDb,
  upsertTournamentDb, upsertTeamDb,
  setTeamLogoDb, setHiddenTeamDb, saveGameSettingDb, migrateLegacySnapshotDb, readLegacyWindowStorage, loadTeamLogosDb,
  saveBatchDb,
} from "./valtrackDb";
import { makeBatch, isEmptyBatch, batchKeys, retryBatch } from "./domain/saveBatch.js";
import { computeMvpMjCounts, collectMatchRecords, collectMatchDurationRecords, validRecordEntries, pickBest, pickWorst } from "./domain/records.js";
import { buildHeadToHead, opponentsOf, winChance } from "./domain/headToHead.js";
import { ELO_START, computeTeamElo, computePlayerElo, orgKeyOf, orgNames, chronologicalTournaments, isDraw, isForfeit, isWalkover, winRateOf, RESULT_LETTER, RESULT_WORD } from "./domain/elo.js";
import { teamMemberStatsInPeriod, buildTeamPage, clubStatusesForPlayer } from "./domain/teamPage.js";
import { LEGEND_LEVELS } from "./domain/legends.js";
import { ROLES, canonicalAgent, agentRole, agentLogoKey, getAgents, getMaps, setCustomGameData, isCustomMap } from "./domain/valorant.js";
import { computeMapOverview, computeMapDetail } from "./domain/maps.js";
import { collectIglStats, isIgl, iglShare, lastIglOfOrg, IGL_CONFIG } from "./domain/igl.js";
import { usualAgents as usualAgentsOf, collectAgentPlays, playerAgentProfile, roleLabel, topAgents as topAgentsOf, computeAgentOverview, computeAgentDetail, AGENT_STATS_CONFIG } from "./domain/agents.js";
import { computeBestFive, BEST_FIVE_CONFIG } from "./domain/bestFive.js";
import { isPlayedMap, substitutionSummary } from "./domain/participation.js";
import { viewToHash, hashToView, pageKey, tabLabel, defaultTab } from "./routing.js";
import { sortTournamentMatches, nextMatchOrder, moveMatch, canMoveMatch } from "./domain/matchOrder.js";
import { clearSavedMatchDrafts } from "./domain/matchDraft.js";
import { saveKey, parseSaveKey, recordFailure, recordSuccess, retryPlan } from "./domain/saveQueue.js";
import { ModalShell, Field, AgentFace, ConfirmHost } from "./components/ui.jsx";
import { focusNextInput, useConfirm } from "./components/uiHelpers.js";
import MatchEditor from "./components/MatchEditor.jsx";
import DataTable from "./components/DataTable.jsx";
import PeriodBar from "./components/PeriodBar.jsx";
import { ALL_PERIOD, periodMatchIds, periodOptions, restrictTournaments, historyInPeriod, rosterSinceDate } from "./domain/period.js";
import { signColor } from "./domain/tableSort.js";
import { playerMatchHistory, teamMatchHistory, filterMatchHistory, matchHistoryOptions } from "./domain/matchHistory.js";
import { buildMatchPage, findMatch } from "./domain/matchPage.js";
import { eloSnapshotOptions, historicalRanking } from "./domain/eloHistory.js";
import { computeDataQuality, ISSUE_LABELS, COHERENCE_LABELS, matchesToFix, nextMatchToFix } from "./domain/dataQuality.js";
import { computeTournamentPlayers, tournamentMvp, tournamentAllStar, computeTournamentTeams, TOURNAMENT_AWARDS_CONFIG } from "./domain/tournamentSummary.js";
import { computeTeamMapPool, computeTeamAgents, recentForm, teamEloSeries, playerEloSeries, playerRatingSeries, computePlayerSplits, teamRecordByType } from "./domain/insights.js";
import { filterOptions, FILTER_TYPES, hasScopedDataFilter, DEFAULT_DATA_FILTERS, normalizedTeamName, filterTournamentScope, eligiblePlayerIdsForFilters, trimTournamentStatsForFilters, buildFilteredLeaderboardPlayers } from "./domain/filters.js";
import { hasStatValue, uid, num, round, normPct, normalizeHeader, COUNTRIES, STAT_FIELDS, HEADLINE_KEYS, RECORD_FIELDS, DETAIL_STAT_FIELDS, STAT_LABELS, MATCH_INPUT_FIELDS, RANK_ASCENDING, TROPHY_TYPES, TROPHY_RANK, TROPHY_COLOR, FORM_INPUT_FIELDS, computeDerived, mapRow, emptyStats, fmtStat, evolutionColor, currentTeam, isFreeAgent, transferPlayer, teamPeriodLabel, statCompareAsc, getLogo, getRank, countryLabel, flagClass, migratePlayer, migrateTournament, applyMatchToStats, removeMatchFromStats, resetAverageCounts } from "./domain/stats.js";

// Mode lecture seule : la base n'accepte les modifications que d'un compte connecté
// (securite-rls.sql). Sans connexion, tous les boutons de modification sont masqués.
const CanEditContext = createContext(true);
const useCanEdit = () => useContext(CanEditContext);
// Navigation depuis n'importe quel composant (liens vers un match, une équipe…)
const NavigateContext = createContext(() => {});
const useNavigate = () => useContext(NavigateContext);
// Page affichée + modification de son onglet ou de sa période (remplace l'entrée d'historique)
const ViewContext = createContext({ view: {}, patchView: () => {} });
const useViewState = () => useContext(ViewContext);
// Onglet d'une page, gardé dans l'adresse
function usePageTab(name) {
  const { view, patchView } = useViewState();
  const tab = view.name === name && view.tab ? view.tab : defaultTab(name);
  return [tab, (next) => patchView({ tab: next === defaultTab(name) ? undefined : next })];
}
// Page précédente dans l'appli (goBack null si on est arrivé directement par un lien)
const BackContext = createContext({ label: "", goBack: null });

// Bouton retour : revient à la page d'où l'on vient (même onglet, même période, même défilement) ;
// sans page précédente connue, va à la page parente (fallbackLabel / onFallback).
function BackButton({ fallbackLabel, onFallback, style }) {
  const back = useContext(BackContext);
  const contextual = Boolean(back.goBack && back.label);
  return (
    <button className="vt-btn vt-cut-sm" style={style} onClick={contextual ? back.goBack : onFallback}
      title={contextual ? "Revenir à la page précédente" : undefined}>
      <ChevronLeft size={15} /> {contextual ? back.label : fallbackLabel}
    </button>
  );
}

// Lien vers la page d'un match (texte simple si l'identifiant est inconnu)
function MatchLink({ id, children }) {
  const navigate = useNavigate();
  if (!id) return <>{children}</>;
  return (
    <button type="button" className="vt-link" title="Voir le match"
      onClick={(e) => { e.stopPropagation(); navigate({ name: "match", id }); }}>
      {children}
    </button>
  );
}

const STORAGE_KEY = "vt_players_v2";
const TOURNAMENTS_KEY = "vt_tournaments_v1";
const HIDDEN_TEAMS_KEY = "vt_hidden_teams_v1";

function CountryFlag({ code, style = {} }) {
  if (!code || code.length !== 2) return null;
  return (
    <span
      className={`fi fi-${flagClass(code)}`}
      style={{
        display: "inline-block",
        width: "1.35em",
        height: "1em",
        borderRadius: 2,
        flexShrink: 0,
        ...style,
      }}
    />
  );
}

// ---------- style block (design system) ----------
const Styles = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Inter:wght@400;500;600&display=swap');

    .vt-root {
      --void: #0A0E13;
      --panel: #10161E;
      --panel-raised: #171F29;
      --line: rgba(255,255,255,0.08);
      --red: #FF4655;
      --red-dim: rgba(255,70,85,0.14);
      --gold: #E8B95E;
      --silver: #B9C4CE;
      --bronze: #C77B4B;
      --steel: #7FA1C4;
      --text: #ECEFF3;
      --text-dim: #8792A0;
      --green: #4ADE80;
      font-family: 'Inter', sans-serif;
      background: var(--void);
      color: var(--text);
      min-height: 100vh;
      background-image:
        linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px),
        linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px);
      background-size: 32px 32px;
    }
    .vt-display { font-family: 'Rajdhani', sans-serif; letter-spacing: 0.01em; }
    .vt-mono { font-family: 'JetBrains Mono', monospace; }

    .vt-cut {
      clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px);
    }
    .vt-cut-sm {
      clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px);
    }
    .vt-panel {
      background: var(--panel);
      border: 1px solid var(--line);
    }
    .vt-btn {
      font-family: 'Rajdhani', sans-serif;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      font-size: 13px;
      padding: 9px 16px;
      background: var(--panel-raised);
      border: 1px solid var(--line);
      color: var(--text);
      cursor: pointer;
      transition: border-color .15s ease, color .15s ease;
      display: inline-flex; align-items: center; gap: 8px;
    }
    .vt-btn:hover { border-color: var(--steel); color: #fff; }
    .vt-btn-primary {
      background: var(--red);
      border-color: var(--red);
      color: #180508;
    }
    .vt-btn-primary:hover { border-color: var(--red); color: #180508; filter: brightness(1.08); }
    .vt-input, .vt-select {
      background: var(--void);
      border: 1px solid var(--line);
      color: var(--text);
      padding: 8px 12px;
      font-family: 'Inter', sans-serif;
      font-size: 14px;
      outline: none;
    }
    .vt-input:focus, .vt-select:focus { border-color: var(--steel); }
    .vt-label {
      font-family: 'Rajdhani', sans-serif;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      font-size: 11px;
      color: var(--text-dim);
    }
    .vt-th {
      font-family: 'Rajdhani', sans-serif;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      font-size: 12px;
      color: var(--text-dim);
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
    }
    .vt-th:hover { color: var(--text); }
    .vt-row:hover { background: rgba(255,255,255,0.03); }
    .vt-link { background: none; border: none; padding: 0; font: inherit; color: inherit; cursor: pointer; text-decoration: underline; text-decoration-color: rgba(255,255,255,0.25); text-underline-offset: 2px; }
    .vt-link:hover { color: var(--text); text-decoration-color: var(--steel); }
    /* classement : en-tête et colonnes # / Joueur toujours visibles pendant le défilement */
    .vt-board thead th { position: sticky; top: 0; z-index: 2; background: var(--panel); border-bottom: 1px solid var(--line); }
    .vt-board tbody td { border-bottom: 1px solid var(--line); }
    .vt-board .vt-stick { position: sticky; z-index: 1; background: var(--panel); }
    .vt-board thead .vt-stick { z-index: 3; }
    .vt-board .vt-stick-0 { left: 0; min-width: 56px; }
    .vt-board .vt-stick-1 { left: 56px; min-width: 200px; box-shadow: 1px 0 0 var(--line); }
    .vt-board .vt-row:hover td.vt-stick { background: #141b24; }
    /* tableaux communs (DataTable) : en-tête et première colonne fixes pendant le défilement */
    .vt-dt thead th { position: sticky; top: 0; z-index: 2; background: var(--panel); border-bottom: 1px solid var(--line); }
    .vt-dt tbody td { border-bottom: 1px solid var(--line); }
    .vt-dt .vt-dt-first { position: sticky; left: 0; z-index: 1; background: var(--panel); box-shadow: 1px 0 0 var(--line); }
    .vt-dt thead .vt-dt-first { z-index: 3; }
    .vt-dt .vt-row:hover td.vt-dt-first { background: #141b24; }
    .vt-ping {
      width: 7px; height: 7px; border-radius: 50%;
      background: var(--red);
      box-shadow: 0 0 0 0 rgba(255,70,85,0.6);
      animation: vt-pulse 1.8s infinite;
    }
    @keyframes vt-pulse {
      0% { box-shadow: 0 0 0 0 rgba(255,70,85,0.55); }
      70% { box-shadow: 0 0 0 8px rgba(255,70,85,0); }
      100% { box-shadow: 0 0 0 0 rgba(255,70,85,0); }
    }
    @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    .vt-medal-1 { color: var(--gold); }
    .vt-medal-2 { color: var(--silver); }
    .vt-medal-3 { color: var(--bronze); }
    .vt-scroll::-webkit-scrollbar { height: 6px; width: 6px; }
    .vt-scroll::-webkit-scrollbar-thumb { background: var(--line); }
    @media (max-width: 560px) { .vt-hide-sm { display: none !important; } }
    .vt-overlay {
      position: fixed; inset: 0; background: rgba(6,8,11,0.75);
      display: flex; align-items: center; justify-content: center;
      z-index: 50; padding: 16px;
      backdrop-filter: blur(2px);
    }
    .vt-flag-row {
      position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
      font-size: 40px; line-height: 1; opacity: 0.16; pointer-events: none;
      -webkit-mask-image: radial-gradient(circle, black 0%, transparent 72%);
      mask-image: radial-gradient(circle, black 0%, transparent 72%);
    }
    .vt-flag-header {
      position: absolute; right: -6px; top: 50%; transform: translateY(-50%);
      font-size: 128px; line-height: 1; opacity: 0.14; pointer-events: none;
      -webkit-mask-image: radial-gradient(circle, black 0%, transparent 70%);
      mask-image: radial-gradient(circle, black 0%, transparent 70%);
    }
    .vt-logo { width: 20px; height: 20px; object-fit: contain; border-radius: 3px; flex-shrink: 0; }
    .vt-logo-lg { width: 40px; height: 40px; object-fit: contain; border-radius: 5px; flex-shrink: 0; background: var(--panel-raised); border: 1px solid var(--line); }
    .vt-logo-upload {
      display: inline-flex; align-items: center; justify-content: center;
      width: 28px; height: 28px; cursor: pointer; color: var(--text-dim);
      background: var(--panel-raised); border: 1px solid var(--line); flex-shrink: 0;
    }
    .vt-logo-upload:hover { color: var(--text); border-color: var(--steel); }
    .vt-trophy-pill {
      display: inline-flex; align-items: center; gap: 6px;
      background: var(--red-dim); border: 1px solid var(--gold); padding: 6px 10px;
    }
  `}</style>
);

// ---------- small UI atoms ----------
// Explication repliée : « ⓘ Comment … ? » ouvre une bulle (clic ailleurs ou Échap pour fermer)
function InfoTip({ label = "Comment c'est calculé ?", children, style }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={ref} style={{ position: "relative", ...style }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--text-dim)", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}>
        <span style={{ width: 15, height: 15, borderRadius: "50%", border: "1px solid currentColor", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700 }}>i</span>
        {label}
      </button>
      {open && (
        <div className="vt-panel vt-cut-sm" role="note" style={{ position: "absolute", zIndex: 30, top: "calc(100% + 6px)", left: 0, width: "min(520px, calc(100vw - 40px))", padding: "12px 14px", fontSize: 13, lineHeight: 1.55, color: "var(--text)", boxShadow: "0 10px 30px rgba(0,0,0,0.45)" }}>
          {children}
        </div>
      )}
    </div>
  );
}
function RankBadge({ rank }) {
  if (!rank || rank > 3) return null;
  const cls = rank === 1 ? "vt-medal-1" : rank === 2 ? "vt-medal-2" : "vt-medal-3";
  return (
    <span className={cls + " vt-display"} style={{ display: "inline-flex", alignItems: "center", gap: 2, fontSize: 11, fontWeight: 700, marginLeft: 6 }}>
      <Award size={11} /> #{rank}
    </span>
  );
}

function StatCard({ label, value, accent, rank }) {
  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: "14px 16px", minWidth: 110 }}>
      <div className="vt-label" style={{ display: "flex", alignItems: "center" }}>{label}<RankBadge rank={rank} /></div>
      <div className="vt-mono vt-display" style={{ fontSize: 26, fontWeight: 600, color: accent || "var(--text)" }}>
        {value}
      </div>
    </div>
  );
}

function TeamLogoUpload({ team, teamLogos, onSetLogo, size = "sm" }) {
  const ref = useRef(null);
  const logo = getLogo(teamLogos, team);
  const handleChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !team) return;
    onSetLogo(team, file);
    e.target.value = "";
  };
  return (
    <>
      <button
        type="button"
        className="vt-logo-upload"
        title={logo ? "Changer le logo" : "Ajouter un logo"}
        onClick={() => ref.current?.click()}
        disabled={!team}
        style={{ opacity: team ? 1 : 0.4, cursor: team ? "pointer" : "not-allowed" }}
      >
        {logo ? <img src={logo} className={size === "lg" ? "vt-logo-lg" : "vt-logo"} alt="" /> : <ImageIcon size={14} />}
      </button>
      <input ref={ref} type="file" accept="image/*" style={{ display: "none" }} onChange={handleChange} />
    </>
  );
}

function TrophySection({ player, onUpdate }) {
  const canEdit = useCanEdit();
  const [type, setType] = useState(TROPHY_TYPES[0]);
  const [detail, setDetail] = useState("");
  const trophies = [...(player.trophies || [])].sort((a, b) => (TROPHY_RANK[b.type] ?? 0) - (TROPHY_RANK[a.type] ?? 0));

  const add = () => {
    onUpdate({ ...player, trophies: [...(player.trophies || []), { id: uid(), type, detail: detail.trim() }] });
    setDetail("");
  };
  const remove = (id) => onUpdate({ ...player, trophies: (player.trophies || []).filter((t) => t.id !== id) });

  return (
    <div style={{ marginBottom: 22 }}>
      <div className="vt-label" style={{ marginBottom: 8 }}>Trophées</div>
      {trophies.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 10 }}>Aucun trophée pour le moment.</div>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
          {trophies.map((t) => {
            const c = TROPHY_COLOR[t.type] || TROPHY_COLOR.Autre;
            return (
              <div key={t.id} className="vt-trophy-pill vt-cut-sm" style={{ borderColor: c }}>
                <Trophy size={14} color={c} />
                <span className="vt-display" style={{ fontSize: 13, fontWeight: 600, color: c }}>{t.type}{t.detail ? " — " + t.detail : ""}</span>
                {canEdit && <button onClick={() => remove(t.id)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-dim)", padding: 0, display: "flex" }}><X size={12} /></button>}
              </div>
            );
          })}
        </div>
      )}
      {canEdit && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <select className="vt-select" value={type} onChange={(e) => setType(e.target.value)}>
            {TROPHY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <input className="vt-input" style={{ flex: "1 1 160px" }} placeholder="Détail (ex : Madrid 2024, EMEA)" value={detail} onChange={(e) => setDetail(e.target.value)} />
          <button className="vt-btn vt-cut-sm" onClick={add}><Plus size={14} /> Ajouter</button>
        </div>
      )}
    </div>
  );
}

function SortHeader({ field, sortKey, sortDir, onClick, align = "right" }) {
  const active = sortKey === field.key;
  return (
    <th className="vt-th" style={{ padding: "10px 14px", textAlign: align }} onClick={() => onClick(field.key)}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
        {field.label}
        {active && (sortDir === "desc" ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
      </span>
    </th>
  );
}

function NationalitySelect({ value, onChange }) {
  const isKnown = !value || COUNTRIES.some((c) => c[0] === value);
  const [custom, setCustom] = useState(!isKnown);
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
      {!custom ? (
        <select className="vt-select" style={{ width: "100%" }} value={value} onChange={(e) => {
          if (e.target.value === "__custom") { setCustom(true); return; }
          onChange(e.target.value);
        }}>
          <option value="">— Non renseignée —</option>
          {COUNTRIES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          <option value="__custom">Autre (code ISO personnalisé)…</option>
        </select>
      ) : (
        <input
          className="vt-input vt-mono"
          style={{ width: "100%", textTransform: "uppercase" }}
          maxLength={2}
          placeholder="Code ISO, ex : FR"
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
        />
      )}
      {value && <CountryFlag code={value} style={{ width: 30, height: 20 }} />}
    </div>
  );
}

// Statut "agent libre" : volontairement différent d'un logo (pointillés, icône barrée)
function FreeAgentIcon({ size = 20 }) {
  return (
    <span title="Agent libre" style={{
      width: size, height: size, flexShrink: 0, borderRadius: "50%", border: "1px dashed var(--gold)",
      color: "var(--gold)", display: "inline-flex", alignItems: "center", justifyContent: "center",
    }}>
      <UserX size={Math.round(size * 0.6)} />
    </span>
  );
}

// IGL (in-game leader) : renseigné dans chaque match ; « IGL de métier » = IGL sur assez de ses maps
function IglBadge({ title = "IGL (in-game leader)" }) {
  return (
    <span className="vt-label" title={title} style={{ color: "var(--text)", background: "var(--panel-raised)", border: "1px solid var(--line)", padding: "1px 6px", whiteSpace: "nowrap", marginLeft: 6 }}>
      IGL
    </span>
  );
}

function FreeAgentBadge() {
  return (
    <span className="vt-label" style={{ color: "var(--gold)", border: "1px dashed var(--gold)", padding: "1px 6px", display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
      <UserX size={10} /> Agent libre
    </span>
  );
}

// ---------- player creation ----------
function PlayerFormModal({ onClose, onSave }) {
  const [name, setName] = useState("");
  const [nationality, setNationality] = useState("");
  const [team, setTeam] = useState("");
  const [stats, setStats] = useState(emptyStats());
  const setField = (k) => (e) => setStats((s) => ({ ...s, [k]: e.target.value }));

  return (
    <ModalShell title="Nouveau joueur" onClose={onClose} wide>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Nom du joueur *">
          <input className="vt-input" style={{ width: "100%" }} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Équipe actuelle">
          <input className="vt-input" style={{ width: "100%" }} value={team} onChange={(e) => setTeam(e.target.value)} />
        </Field>
      </div>
      <Field label="Nationalité">
        <NationalitySelect value={nationality} onChange={setNationality} />
      </Field>

      <div className="vt-label" style={{ margin: "14px 0 8px" }}>Stats (facultatif à la création)</div>
      <div className="vt-input-flow" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {FORM_INPUT_FIELDS.map((f) => (
          <Field key={f.key} label={f.label}>
            <input type="number" step="any" className="vt-input vt-mono" style={{ width: "100%" }} value={stats[f.key]} onChange={setField(f.key)} onKeyDown={focusNextInput} />
          </Field>
        ))}
      </div>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4 }}>
        KD, KDA, KD Diff, FK Diff et Clutch % sont calculés automatiquement.
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button
          className="vt-btn vt-btn-primary vt-cut-sm"
          onClick={() => {
            if (!name.trim()) return;
            onSave({
              id: uid(), name: name.trim(), nationality,
              teamHistory: team.trim() ? [{ id: uid(), team: team.trim(), since: "" }] : [],
              trophies: [],
              stats: computeDerived(stats),
            });
          }}
        >
          Créer
        </button>
      </div>
    </ModalShell>
  );
}

// ---------- profile edit: name, nationality, team history ----------
function ProfileEditModal({ player, teamLogos, onSetLogo, onClose, onSave }) {
  const [name, setName] = useState(player.name);
  const [nationality, setNationality] = useState(player.nationality || "");
  const [history, setHistory] = useState(player.teamHistory || []);
  const [newTeam, setNewTeam] = useState("");
  const [newSince, setNewSince] = useState("");

  const today = () => new Date().toISOString().slice(0, 10);
  // Transfert : l'équipe en cours est automatiquement clôturée, un joueur n'a qu'un club à la fois
  const withTransfer = (h, team, since) => [
    ...h.map((e) => (e.until ? e : { ...e, until: since || today() })),
    { id: uid(), team, since: since || today(), until: "" },
  ];
  const addEntry = () => {
    if (!newTeam.trim()) return;
    setHistory((h) => withTransfer(h, newTeam.trim(), newSince.trim()));
    setNewTeam(""); setNewSince("");
  };
  const releasePlayer = () => setHistory((h) => h.map((e) => (e.until ? e : { ...e, until: today() })));
  const freeAgent = history.length > 0 && Boolean(history[history.length - 1].until);
  const removeEntry = (id) => setHistory((h) => h.filter((e) => e.id !== id));
  const updateEntry = (id, field, value) => setHistory((h) => h.map((e) => (e.id === id ? { ...e, [field]: value } : e)));

  return (
    <ModalShell title={`Modifier le profil — ${player.name}`} onClose={onClose} wide>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Nom du joueur *">
          <input className="vt-input" style={{ width: "100%" }} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Nationalité">
          <NationalitySelect value={nationality} onChange={setNationality} />
        </Field>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, margin: "16px 0 8px", flexWrap: "wrap" }}>
        <div className="vt-label" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          Historique d'équipes {freeAgent && <FreeAgentBadge />}
        </div>
        {history.some((e) => !e.until) && (
          <button type="button" className="vt-btn vt-cut-sm" style={{ padding: "4px 9px", fontSize: 11 }} onClick={releasePlayer} title="Clôture son équipe actuelle aujourd'hui">
            <UserX size={12} /> Rendre agent libre
          </button>
        )}
      </div>
      {history.length === 0 && <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 10 }}>Aucune équipe enregistrée.</div>}
      {history.map((e, i) => {
        const isCurrent = i === history.length - 1 && !e.until;
        return (
          <div key={e.id} className="vt-panel vt-cut-sm" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", marginBottom: 6, gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <TeamLogoUpload team={e.team} teamLogos={teamLogos} onSetLogo={onSetLogo} />
              <span className="vt-display" style={{ fontWeight: 600 }}>{e.team}</span>
              {isCurrent && <span className="vt-label" style={{ color: "var(--red)" }}>Actuelle</span>}
              <input
                className="vt-input" style={{ width: 100, fontSize: 12, padding: "5px 8px" }}
                placeholder="Depuis" value={e.since} onChange={(ev) => updateEntry(e.id, "since", ev.target.value)}
              />
              <span style={{ color: "var(--text-dim)", fontSize: 12 }}>→</span>
              <input
                className="vt-input" style={{ width: 100, fontSize: 12, padding: "5px 8px" }}
                placeholder="Jusqu'à" value={e.until || ""} onChange={(ev) => updateEntry(e.id, "until", ev.target.value)}
              />
            </div>
            <button className="vt-btn vt-cut-sm" style={{ padding: "4px 8px" }} onClick={() => removeEntry(e.id)}><Trash2 size={12} /></button>
          </div>
        );
      })}

      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
        <TeamLogoUpload team={newTeam} teamLogos={teamLogos} onSetLogo={onSetLogo} />
        <input className="vt-input" style={{ flex: "2 1 160px" }} placeholder="Nom de l'équipe" value={newTeam} onChange={(e) => setNewTeam(e.target.value)} />
        <input className="vt-input" style={{ flex: "1 1 120px" }} placeholder="Depuis (ex : 2024, Jan. 2024)" value={newSince} onChange={(e) => setNewSince(e.target.value)} />
        <button className="vt-btn vt-cut-sm" onClick={addEntry}><Plus size={14} /> Transférer</button>
      </div>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 6 }}>
        Ajouter une équipe = transfert : l'équipe actuelle est clôturée à la même date et le joueur
        quitte automatiquement le roster actif de son ancien club. « Rendre agent libre » clôture son
        équipe sans lui en donner une nouvelle. Les tournois déjà joués ne changent pas.
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button
          className="vt-btn vt-btn-primary vt-cut-sm"
          onClick={() => {
            if (!name.trim()) return;
            // if the user typed a team but never clicked "Ajouter", include it anyway
            const finalHistory = newTeam.trim() ? withTransfer(history, newTeam.trim(), newSince.trim()) : history;
            onSave({ ...player, name: name.trim(), nationality, teamHistory: finalHistory });
          }}
        >
          Enregistrer
        </button>
      </div>
    </ModalShell>
  );
}

// ---------- raw stats correction (overwrite every field) ----------
function StatsCorrectionModal({ player, onClose, onSave }) {
  const [stats, setStats] = useState(player.stats);
  const setField = (k) => (e) => setStats((s) => ({ ...s, [k]: e.target.value }));
  return (
    <ModalShell title={`Corriger les valeurs — ${player.name}`} onClose={onClose} wide>
      <p style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 12 }}>
        Écrase directement chaque valeur — utile après un import ou pour corriger une erreur.
        KD, KDA, KD Diff, FK Diff et Clutch % sont recalculés automatiquement, pas besoin de les saisir.
      </p>
      <div className="vt-input-flow" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {FORM_INPUT_FIELDS.map((f) => (
          <Field key={f.key} label={f.label}>
            <input type="number" step="any" className="vt-input vt-mono" style={{ width: "100%" }} value={stats[f.key]} onChange={setField(f.key)} onKeyDown={focusNextInput} />
          </Field>
        ))}
      </div>
      <div className="vt-label" style={{ margin: "16px 0 8px" }}>Détail multi-kills & clutches</div>
      <div className="vt-input-flow" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {DETAIL_STAT_FIELDS.map((f) => (
          <Field key={f.key} label={f.label}>
            <input type="number" step="1" min="0" className="vt-input vt-mono" style={{ width: "100%" }} value={stats[f.key] ?? ""} onChange={setField(f.key)} onKeyDown={focusNextInput} />
          </Field>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button className="vt-btn vt-btn-primary vt-cut-sm" onClick={() => onSave({ ...player, stats: computeDerived(resetAverageCounts(stats, player.stats)) })}>Enregistrer</button>
      </div>
    </ModalShell>
  );
}

// ---------- add a match: enter raw numbers, totals/averages recomputed ----------
function AddMatchModal({ player, onClose, onSave }) {
  const [form, setForm] = useState(Object.fromEntries(MATCH_INPUT_FIELDS.map((k) => [k, ""])));
  const setField = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const labels = STAT_LABELS;

  return (
    <ModalShell title={`Ajouter un match — ${player.name}`} onClose={onClose} wide>
      <p style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 12 }}>
        Entre les chiffres de ce match : les totaux (Kill, Death, Round…) s'additionnent, et
        ACS / Rating / KAST deviennent une moyenne pondérée par le nombre de matchs joués. KD, KDA,
        KD Diff, FK Diff et Clutch % sont recalculés automatiquement.
      </p>
      <div className="vt-input-flow" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {MATCH_INPUT_FIELDS.map((k) => (
          <Field key={k} label={labels[k]}>
            <input type="number" step="any" className="vt-input vt-mono" style={{ width: "100%" }} value={form[k]} onChange={setField(k)} onKeyDown={focusNextInput} />
          </Field>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button
          className="vt-btn vt-btn-primary vt-cut-sm"
          onClick={() => onSave({ ...player, prevStats: player.stats, stats: applyMatchToStats(player.stats, form) })}
        >
          Ajouter et recalculer
        </button>
      </div>
    </ModalShell>
  );
}

// État des sauvegardes vers Supabase (les modifications s'affichent avant d'être enregistrées)
function SaveStatus({ pending, failed, saved, onRetry }) {
  const base = { fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" };
  if (failed > 0) {
    return (
      <span style={{ ...base, color: "var(--red)" }} title="Une ou plusieurs modifications n'ont pas pu être enregistrées dans Supabase">
        ⚠ Non enregistré
        <button className="vt-btn vt-cut-sm" style={{ padding: "4px 8px", fontSize: 10 }} onClick={onRetry}>Réessayer</button>
      </span>
    );
  }
  if (pending > 0) {
    return <span style={{ ...base, color: "var(--text-dim)" }}><Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} /> Sauvegarde…</span>;
  }
  if (saved) return <span style={{ ...base, color: "var(--green)" }} title="Toutes les modifications sont enregistrées dans Supabase">● Enregistré</span>;
  return null;
}

// ---------- recherche globale (Ctrl+K / ⌘K) ----------
const searchKey = (v) => String(v || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function GlobalSearch({ players, tournaments, organizations, onNavigate, gameDataVersion }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const boxRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); inputRef.current?.focus(); setOpen(true); }
    };
    const onClick = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, []);

  // tout ce qu'on peut chercher, recalculé seulement quand les données changent
  const entries = useMemo(() => [
    ...players.map((p) => ({ type: "Joueur", label: p.name, hint: currentTeam(p) || (isFreeAgent(p) ? "Agent libre" : ""), view: { name: "player", id: p.id } })),
    ...computeTeamElo(tournaments, undefined, organizations, players).map((t) => ({ type: "Équipe", label: t.name, hint: `${Math.round(t.elo)} Elo`, view: { name: "team", key: t.key } })),
    ...tournaments.map((t) => ({ type: "Tournoi", label: t.name, hint: [t.type, t.date].filter(Boolean).join(" · "), view: { name: "tournament", id: t.id } })),
    ...getAgents().map((a) => ({ type: "Agent", label: a.name, hint: ROLES[a.role]?.label || "", view: { name: "agent", agent: a.name } })),
    ...getMaps().map((m) => ({ type: "Map", label: m, hint: "", view: { name: "map", map: m } })),
  ], [players, tournaments, organizations, gameDataVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = searchKey(query.trim());
  const results = q
    ? entries
      .map((e) => ({ e, k: searchKey(e.label) }))
      .filter(({ k }) => k.includes(q))
      .sort((x, y) => Number(y.k.startsWith(q)) - Number(x.k.startsWith(q)) || x.k.length - y.k.length)
      .slice(0, 8)
      .map(({ e }) => e)
    : [];

  const go = (entry) => {
    if (!entry) return;
    onNavigate(entry.view);
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div ref={boxRef} style={{ position: "relative", flex: "1 1 260px", maxWidth: 420 }}>
      <div className="vt-panel vt-cut-sm" style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px" }}>
        <Search size={14} color="#8792A0" />
        <input
          ref={inputRef}
          value={query}
          placeholder="Rechercher un joueur, une équipe, un agent…"
          aria-label="Recherche globale"
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
            if (e.key === "Enter") go(results[active]);
            if (e.key === "Escape") { setOpen(false); e.currentTarget.blur(); }
          }}
          style={{ background: "none", border: "none", outline: "none", color: "var(--text)", fontSize: 13, width: "100%", minWidth: 0 }}
        />
        <span className="vt-mono" style={{ fontSize: 10, color: "var(--text-dim)", border: "1px solid var(--line)", padding: "1px 5px", whiteSpace: "nowrap" }}>Ctrl K</span>
      </div>
      {open && q && (
        <div className="vt-panel vt-cut-sm" role="listbox" style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 40, padding: 4, boxShadow: "0 10px 30px rgba(0,0,0,0.45)" }}>
          {results.length === 0 ? (
            <div style={{ padding: "10px 12px", fontSize: 13, color: "var(--text-dim)" }}>Aucun résultat.</div>
          ) : results.map((r, i) => (
            <div key={r.type + r.label + i} role="option" aria-selected={i === active}
              onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); go(r); }}
              style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "8px 12px", cursor: "pointer", background: i === active ? "var(--panel-raised)" : "transparent" }}>
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <span className="vt-display" style={{ fontWeight: 600 }}>{r.label}</span>
                {r.hint && <span style={{ fontSize: 12, color: "var(--text-dim)", marginLeft: 8 }}>{r.hint}</span>}
              </span>
              <span className="vt-label" style={{ flexShrink: 0 }}>{r.type}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- connexion (Supabase Auth) ----------
function LoginModal({ onClose }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (authError) setError(authError.message);
    else onClose();
  };

  return (
    <ModalShell title="Connexion" onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Email">
          <input type="email" className="vt-input" style={{ width: "100%" }} value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
        </Field>
        <Field label="Mot de passe">
          <input type="password" className="vt-input" style={{ width: "100%" }} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 10 }}>
          Le compte se crée dans Supabase (Authentication → Users). Une fois les règles de
          sécurité activées, seul un compte connecté peut modifier les données.
        </div>
        {error && <div style={{ color: "var(--red)", fontSize: 13, marginBottom: 10 }}>{error}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
          <button type="submit" className="vt-btn vt-btn-primary vt-cut-sm" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
        </div>
      </form>
    </ModalShell>
  );
}

function ImportModal({ onClose, onImport }) {
  const [status, setStatus] = useState(null);
  const fileRef = useRef(null);

  const handleFile = async (file) => {
    if (!file) return;
    setStatus("parsing");
    const ext = file.name.split(".").pop().toLowerCase();

    if (ext === "csv") {
      // chargé seulement quand on importe : allège le premier affichage de l'appli
      const { default: Papa } = await import("papaparse");
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          const rows = results.data.map(mapRow).filter((r) => r.name);
          onImport(rows);
          setStatus({ ok: true, count: rows.length });
        },
        error: () => setStatus({ ok: false }),
      });
      return;
    }

    if (["ods", "xlsx", "xls"].includes(ext)) {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const XLSX = await import("xlsx");
          const wb = XLSX.read(e.target.result, { type: "array" });
          const sheet = wb.Sheets[wb.SheetNames[0]];
          const raw = XLSX.utils.sheet_to_json(sheet, { defval: "" });
          const rows = raw.map(mapRow).filter((r) => r.name);
          onImport(rows);
          setStatus({ ok: true, count: rows.length });
        } catch {
          setStatus({ ok: false });
        }
      };
      reader.onerror = () => setStatus({ ok: false });
      reader.readAsArrayBuffer(file);
      return;
    }

    setStatus({ ok: false, unsupported: true });
  };

  return (
    <ModalShell title="Importer un tableur" onClose={onClose} wide>
      <p style={{ color: "var(--text-dim)", fontSize: 14, marginBottom: 14, lineHeight: 1.5 }}>
        Fichier .ods, .xlsx ou .csv avec <strong>une ligne par joueur</strong>. Colonnes reconnues,
        dans n'importe quel ordre : Joueur, Équipe, Nationalité, Match, Maps, Round, Rating, ACS,
        KDA, KD, Kill, Death, Assist, KAST, FK, FD, KD Diff, FK Diff, Clutch, Clutch Attempt,
        Clutch %. Si un joueur existe déjà (même nom), ses valeurs sont écrasées par celles du
        fichier, et un changement d'équipe est ajouté à son historique.
      </p>
      <div
        className="vt-cut-sm"
        style={{ border: "1px dashed var(--line)", padding: 28, textAlign: "center", cursor: "pointer" }}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files?.[0]); }}
      >
        <Upload size={22} style={{ marginBottom: 8, color: "var(--steel)" }} />
        <div className="vt-label">Glisse ton fichier .ods, .xlsx ou .csv ici, ou clique pour parcourir</div>
        <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.ods" style={{ display: "none" }} onChange={(e) => handleFile(e.target.files?.[0])} />
      </div>
      {status === "parsing" && <div style={{ marginTop: 12, color: "var(--text-dim)", fontSize: 13 }}>Lecture du fichier…</div>}
      {status?.ok && <div style={{ marginTop: 12, color: "var(--steel)", fontSize: 13 }}>{status.count} joueur(s) importé(s)/mis à jour.</div>}
      {status?.ok === false && !status.unsupported && <div style={{ marginTop: 12, color: "var(--red)", fontSize: 13 }}>Le fichier n'a pas pu être lu.</div>}
      {status?.unsupported && <div style={{ marginTop: 12, color: "var(--red)", fontSize: 13 }}>Format non reconnu — utilise un .ods, .xlsx ou .csv.</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 18 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Fermer</button>
      </div>
    </ModalShell>
  );
}

function DataFiltersPanel({ filters, onChange, tournaments, organizations = [] }) {
  const { years, tournamentOptions, teams } = useMemo(() => filterOptions(tournaments, filters, organizations), [tournaments, filters, organizations]);
  const selectedTournament = filters.tournamentId !== "all" && !tournamentOptions.some((t) => t.id === filters.tournamentId)
    ? (tournaments || []).find((t) => t.id === filters.tournamentId) : null;

  const update = (patch) => onChange({ ...filters, ...patch });
  const toggleType = (type) => update({ types: { ...filters.types, [type]: !filters.types?.[type] } });

  return (
    <div className="vt-panel vt-cut" style={{ padding: 14, marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <div className="vt-label">Filtres</div>
        <button className="vt-btn vt-cut-sm" style={{ padding: "5px 9px", fontSize: 11 }} onClick={() => onChange({ ...DEFAULT_DATA_FILTERS, types: { ...DEFAULT_DATA_FILTERS.types } })}>
          Réinitialiser
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, alignItems: "end" }}>
        <Field label="Rounds minimum">
          <input
            type="number"
            min="0"
            step="1"
            className="vt-input vt-mono"
            style={{ width: "100%" }}
            placeholder="0"
            value={filters.minRounds}
            onChange={(e) => update({ minRounds: e.target.value })}
          />
        </Field>

        <Field label="Type de tournoi">
          <div className="vt-panel vt-cut-sm" style={{ display: "flex", gap: 10, minHeight: 38, alignItems: "center", padding: "7px 10px", flexWrap: "wrap" }}>
            {FILTER_TYPES.map((type) => (
              <label key={type} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap" }}>
                <input type="checkbox" checked={filters.types?.[type] !== false} onChange={() => toggleType(type)} />
                {type}
              </label>
            ))}
          </div>
        </Field>

        <Field label="Année">
          <select className="vt-select" style={{ width: "100%" }} value={filters.year} onChange={(e) => update({ year: e.target.value })}>
            <option value="all">Toutes</option>
            {years.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </Field>

        <Field label="Tournoi précis">
          <select className="vt-select" style={{ width: "100%" }} value={filters.tournamentId} onChange={(e) => update({ tournamentId: e.target.value })}>
            <option value="all">Tous les tournois</option>
            {tournamentOptions.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            {selectedTournament && <option value={selectedTournament.id}>{selectedTournament.name} (hors filtres)</option>}
          </select>
        </Field>

        <Field label="Équipe">
          <select className="vt-select" style={{ width: "100%" }} value={filters.team} onChange={(e) => update({ team: e.target.value })}>
            <option value="all">Toutes les équipes</option>
            {teams.map((team) => <option key={team.key} value={team.key}>{team.name}</option>)}
            {filters.team !== "all" && !teams.some((t) => t.key === filters.team) && <option value={filters.team}>Équipe hors filtres</option>}
          </select>
        </Field>
      </div>
    </div>
  );
}

// ---------- leaderboard ----------
// Vues du classement : un nombre réduit de colonnes par défaut, le tableau complet à la demande
const LEADERBOARD_PRESETS = {
  essentiel: { label: "Essentiel", keys: ["elo", "match", "rating", "acs", "kd", "kast", "fkDiff", "clutchPct"] },
  combat: { label: "Combat", keys: ["rating", "acs", "kd", "kill", "death", "fk", "fd", "multiKill"] },
  complet: { label: "Complet", keys: null }, // toutes les colonnes
};
const LEADERBOARD_PREF_KEY = "vt_leaderboard_columns_v1";

function readLeaderboardPref() {
  try {
    const raw = JSON.parse(localStorage.getItem(LEADERBOARD_PREF_KEY) || "null");
    if (raw && (LEADERBOARD_PRESETS[raw.preset] || (raw.preset === "perso" && Array.isArray(raw.keys)))) return raw;
  } catch { /* stockage indisponible : vue par défaut */ }
  return { preset: "essentiel", keys: null };
}

function ColumnPicker({ visibleKeys, onChange, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const esc = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [onClose]);
  const toggle = (key) => onChange(visibleKeys.includes(key) ? visibleKeys.filter((k) => k !== key) : STAT_FIELDS.map((f) => f.key).filter((k) => k === key || visibleKeys.includes(k)));
  return (
    <div ref={ref} className="vt-panel vt-cut-sm" style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 20, padding: 10, width: 280, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 10px", boxShadow: "0 10px 30px rgba(0,0,0,0.45)" }}>
      {STAT_FIELDS.map((f) => (
        <label key={f.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
          <input type="checkbox" checked={visibleKeys.includes(f.key)} onChange={() => toggle(f.key)} />
          {f.label}
        </label>
      ))}
    </div>
  );
}

function Leaderboard({ players, onOpenPlayer, query, sortKey, sortDir, onSort, teamLogos, showEvolution = true }) {
  const deferredQuery = useDeferredValue(query);
  const [pref, setPref] = useState(readLeaderboardPref);
  const [pickerOpen, setPickerOpen] = useState(false);
  const savePref = (next) => {
    setPref(next);
    try { localStorage.setItem(LEADERBOARD_PREF_KEY, JSON.stringify(next)); } catch { /* préférence non mémorisée */ }
  };
  const visibleKeys = pref.preset === "perso" ? pref.keys : (LEADERBOARD_PRESETS[pref.preset].keys || STAT_FIELDS.map((f) => f.key));
  const columns = STAT_FIELDS.filter((f) => visibleKeys.includes(f.key));

  const rows = useMemo(() => {
    const normalizedQuery = deferredQuery.trim().toLowerCase();
    const filtered = normalizedQuery
      ? players.filter((p) => p.name.toLowerCase().includes(normalizedQuery))
      : players;
    return [...filtered].sort((a, b) => {
      let compareAsc;
      if (sortKey === "name") {
        compareAsc = a.name.localeCompare(b.name, "fr", { sensitivity: "base" });
      } else if (sortKey === "nationality") {
        const an = countryLabel(a.nationality) || "￿";
        const bn = countryLabel(b.nationality) || "￿";
        compareAsc = an.localeCompare(bn, "fr", { sensitivity: "base" });
        if (compareAsc === 0) compareAsc = num(b.stats.rating) - num(a.stats.rating);
      } else {
        compareAsc = statCompareAsc(a, b, sortKey);
      }
      return sortDir === "asc" ? compareAsc : -compareAsc;
    });
  }, [players, sortKey, sortDir, deferredQuery]);

  if (players.length === 0) {
    return (
      <div className="vt-panel vt-cut" style={{ padding: 48, textAlign: "center", color: "var(--text-dim)" }}>
        <Crosshair size={28} style={{ marginBottom: 10, opacity: 0.6 }} />
        <div className="vt-display" style={{ fontSize: 20, color: "var(--text)", marginBottom: 6 }}>Aucun joueur pour le moment</div>
        <div style={{ fontSize: 14 }}>Ajoute un joueur ou importe ton tableur pour démarrer le suivi.</div>
      </div>
    );
  }

  const statSort = sortKey !== "name" && sortKey !== "nationality";
  const arrow = (key) => (sortKey === key ? (sortDir === "desc" ? <ArrowDown size={12} /> : <ArrowUp size={12} />) : null);
  const hiddenSort = statSort && !visibleKeys.includes(sortKey) ? STAT_FIELDS.find((f) => f.key === sortKey) : null;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
        <span className="vt-label" style={{ marginRight: 4 }}>Vue</span>
        {Object.entries(LEADERBOARD_PRESETS).map(([id, p]) => (
          <button key={id} className="vt-btn vt-cut-sm" style={{ padding: "5px 10px", fontSize: 11, borderColor: pref.preset === id ? "var(--steel)" : undefined, background: pref.preset === id ? "var(--panel-raised)" : "var(--panel)" }}
            onClick={() => savePref({ preset: id, keys: null })}>{p.label}</button>
        ))}
        <div style={{ position: "relative" }}>
          <button className="vt-btn vt-cut-sm" style={{ padding: "5px 10px", fontSize: 11, borderColor: pref.preset === "perso" ? "var(--steel)" : undefined, background: pref.preset === "perso" ? "var(--panel-raised)" : "var(--panel)" }}
            onClick={() => setPickerOpen((o) => !o)}>Colonnes{pref.preset === "perso" ? ` (${visibleKeys.length})` : ""}</button>
          {pickerOpen && <ColumnPicker visibleKeys={visibleKeys} onChange={(keys) => savePref({ preset: "perso", keys })} onClose={() => setPickerOpen(false)} />}
        </div>
        {hiddenSort && <span style={{ fontSize: 12, color: "var(--text-dim)" }}>Trié par {hiddenSort.label} (colonne masquée)</span>}
      </div>

      <div className="vt-panel vt-cut vt-scroll vt-board" style={{ overflow: "auto", maxHeight: "calc(100vh - 160px)" }}>
        <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0, minWidth: 320 + columns.length * 88 }}>
          <thead>
            <tr>
              <th className="vt-th vt-stick vt-stick-0" style={{ padding: "10px 14px", textAlign: "left", width: 56 }}>#</th>
              <th className="vt-th vt-stick vt-stick-1" style={{ padding: "10px 14px", textAlign: "left" }} onClick={() => onSort("name")} title="Clique pour changer le tri : A→Z, puis Z→A, puis par nationalité">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  Joueur {sortKey === "nationality" ? <Globe size={12} /> : arrow("name")}
                </span>
              </th>
              {columns.map((f) => (
                <SortHeader key={f.key} field={f} sortKey={sortKey} sortDir={sortDir} onClick={onSort} />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((player, i) => {
              const rank = i + 1;
              const medal = rank === 1 ? "vt-medal-1" : rank === 2 ? "vt-medal-2" : rank === 3 ? "vt-medal-3" : "";
              const logo = getLogo(teamLogos, currentTeam(player));
              return (
                <tr key={player.id} className="vt-row" style={{ cursor: "pointer", contentVisibility: "auto", containIntrinsicSize: "48px" }} onClick={() => onOpenPlayer(player.id)}>
                  <td className={"vt-display vt-mono vt-stick vt-stick-0 " + medal} style={{ padding: "12px 14px", fontSize: 18, fontWeight: 700 }}>{rank}</td>
                  <td className="vt-stick vt-stick-1" style={{ padding: "12px 14px", overflow: "hidden" }}>
                    {/* grand drapeau estompé derrière le nom (la colonne Pays sert au tri) */}
                    {player.nationality && <span className="vt-flag-row"><CountryFlag code={player.nationality} style={{ width: 46, height: 32 }} /></span>}
                    <div style={{ display: "flex", alignItems: "center", gap: 8, position: "relative" }}>
                      {rank === 1 && statSort && <span className="vt-ping" title="Meilleur sur cette colonne" />}
                      {logo ? <img src={logo} className="vt-logo" alt="" /> : isFreeAgent(player) && <FreeAgentIcon />}
                      <div style={{ minWidth: 0 }}>
                        <div className="vt-display" style={{ fontWeight: 600, fontSize: 15, whiteSpace: "nowrap" }}>{player.name}</div>
                        {currentTeam(player) ? <div style={{ fontSize: 12, color: "var(--text-dim)", whiteSpace: "nowrap" }}>{currentTeam(player)}</div> : isFreeAgent(player) && <div style={{ fontSize: 12, color: "var(--gold)", whiteSpace: "nowrap" }}>Agent libre</div>}
                      </div>
                    </div>
                  </td>
                  {columns.map((f) => (
                    <td key={f.key} className="vt-mono" style={{ padding: "12px 14px", textAlign: "right", color: (showEvolution && evolutionColor(player, f)) || "var(--text)" }}>
                      {fmtStat(player.stats[f.key], f)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Image d'un agent : téléversée par toi (même stockage que les logos), sinon case vide en
// pointillés à la couleur du rôle. Cliquer dessus permet d'ajouter / changer l'image.
function AgentIcon({ agent, teamLogos, onSetLogo, size = 36 }) {
  const ref = useRef(null);
  const key = agentLogoKey(agent);
  const image = teamLogos[key];
  return (
    <>
      <button
        type="button" title={onSetLogo ? (image ? `${agent} — changer l'image` : `${agent} — ajouter une image`) : agent}
        onClick={(e) => { e.stopPropagation(); if (onSetLogo) ref.current?.click(); }}
        style={{
          width: size, height: size, flexShrink: 0, padding: 0, cursor: onSetLogo ? "pointer" : "default",
          background: image ? "var(--panel-raised)" : "transparent", border: image ? "1px solid var(--line)" : "1px dashed var(--line)",
          display: "inline-flex", alignItems: "center", justifyContent: "center", overflow: "hidden", color: "var(--text-dim)",
        }}
      >
        {image ? <img src={image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <ImageIcon size={Math.round(size * 0.4)} />}
      </button>
      {onSetLogo && (
        <input ref={ref} type="file" accept="image/*" style={{ display: "none" }}
          onChange={(e) => { const file = e.target.files?.[0]; if (file) onSetLogo(key, file); e.target.value = ""; }} />
      )}
    </>
  );
}

function RoleBadge({ role }) {
  if (!role) return null;
  const info = ROLES[role];
  return (
    <span className="vt-label" style={{ color: info.color, whiteSpace: "nowrap" }}>{info.label}</span>
  );
}

function PlayerAgents({ profile, teamLogos, onSetLogo }) {
  const { top, role, plays } = profile;
  return (
    <div style={{ marginBottom: 22 }}>
      <div className="vt-label" style={{ marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
        Agents {role.role && <RoleBadge role={role.role} />}
        <span style={{ textTransform: "none", letterSpacing: 0 }}>· {plays.length} map{plays.length > 1 ? "s" : ""} avec agent</span>
      </div>
      {top.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14 }}>
          Aucun agent saisi pour l'instant (bouton « Compo & agents » sur chaque map d'un match).
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
          {top.map((a, i) => (
            <div key={a.agent} className="vt-panel vt-cut-sm" style={{ padding: 12, display: "flex", alignItems: "center", gap: 12 }}>
              <AgentIcon agent={a.agent} teamLogos={teamLogos} onSetLogo={onSetLogo} size={44} />
              <div style={{ minWidth: 0 }}>
                <div className="vt-display" style={{ fontWeight: 700, fontSize: 16 }}>
                  <span style={{ color: "var(--text-dim)", marginRight: 6 }}>#{i + 1}</span>
                  {teamLogos[agentLogoKey(a.agent)] ? null : a.agent}
                </div>
                <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
                  {a.maps} map{a.maps > 1 ? "s" : ""} · {Math.round(a.share * 100)} % · {Math.round(a.winRate * 100)} % de victoires
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {role.role && (
        <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 6 }}>
          Rôle déduit de ses agents, les maps récentes comptant davantage :{" "}
          {Object.entries(role.shares).sort((x, y) => y[1] - x[1]).map(([r, share]) => `${roleLabel(r)} ${Math.round(share * 100)} %`).join(" · ")}
        </div>
      )}
    </div>
  );
}

// ---------- Elo individuel : derniers changements ----------
function EloHistory({ history }) {
  if (!history.length) return null;
  const recent = [...history].reverse().slice(0, 10);
  // meilleur Elo de la carrière (le premier atteint en cas d'égalité)
  const peak = history.reduce((best, h) => (!best || h.eloAfter > best.eloAfter ? h : best), null);
  return (
    <div style={{ marginBottom: 22 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div className="vt-label">Historique Elo</div>
        {peak && (
          <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
            Meilleur Elo : <span className="vt-mono" style={{ color: "var(--gold)", fontWeight: 700 }}>{Math.round(peak.eloAfter)}</span>
            {" "}({peak.tournamentName}{peak.date ? `, ${peak.date}` : ""})
          </div>
        )}
      </div>
      <div className="vt-panel vt-cut" style={{ padding: 4 }}>
        {recent.map((h, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 16px", borderBottom: i < recent.length - 1 ? "1px solid var(--line)" : "none" }}>
            <div style={{ fontSize: 13 }}>
              {h.type === "trophy" ? (
                <span style={{ color: TROPHY_COLOR[h.tournamentType] || TROPHY_COLOR.Autre }}>
                  <Trophy size={12} style={{ display: "inline", marginRight: 5 }} />{h.tournamentType} — {h.tournamentName} ({h.teamName})
                </span>
              ) : (
                <>
                  <ResultMark result={h.result} forfeit={h.walkover ? "walkover" : h.forfeit ? "abandon" : null} style={{ marginRight: 6 }} />
                  {h.teamName} vs {h.opponentName}
                  <span style={{ color: "var(--text-dim)" }}> — {h.tournamentName} · <MatchLink id={h.matchId}>{h.matchLabel}</MatchLink></span>
                  {h.participation < 1 && <span style={{ color: "var(--text-dim)", fontSize: 11 }}> · participation ×{h.participation.toFixed(2)}</span>}
                </>
              )}
            </div>
            <div className="vt-mono" style={{ display: "flex", gap: 12, flexShrink: 0, fontSize: 12 }}>
              <span style={{ fontWeight: 700, color: h.delta >= 0 ? "var(--green)" : "var(--red)" }}>{h.delta >= 0 ? "+" : ""}{Math.round(h.delta)}</span>
              <span style={{ color: "var(--text-dim)", width: 40, textAlign: "right" }}>{Math.round(h.eloAfter)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- player detail ----------
function PlayerDetail({ player, players, tournaments, teamLogos, onSetLogo, agentProfile, iglCount = null, eloHistory = [], clubStatuses = [], onOpenTeam, onAddMatch, onEditProfile, onCorrectStats, onDeletePlayer, onUpdate, onBack }) {
  const canEdit = useCanEdit();
  const confirm = useConfirm();
  const [tab, setTab] = usePageTab("player");
  const period = usePeriod(tournaments, { playerId: player.id, allowLast: true });
  const [compareOpen, setCompareOpen] = useState(false);
  const history = [...(player.teamHistory || [])].reverse();
  const logo = getLogo(teamLogos, currentTeam(player));
  return (
    <div>
      <BackButton fallbackLabel="Classement" onFallback={onBack} style={{ marginBottom: 16 }} />

      <div className="vt-panel vt-cut" style={{ position: "relative", overflow: "hidden", padding: "20px 22px", marginBottom: 18 }}>
        {player.nationality && <span className="vt-flag-header"><CountryFlag code={player.nationality} style={{ width: 120, height: 80 }} /></span>}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12, position: "relative" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
            {logo ? <img src={logo} className="vt-logo-lg" alt="" style={{ marginTop: 4 }} /> : isFreeAgent(player) && <span style={{ marginTop: 4 }}><FreeAgentIcon size={40} /></span>}
            <div>
              <h1 className="vt-display" style={{ fontSize: 32, fontWeight: 700, textTransform: "uppercase" }}>{player.name}</h1>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                {currentTeam(player) ? <span style={{ color: "var(--steel)", fontSize: 14 }}>{currentTeam(player)}</span> : isFreeAgent(player) && <FreeAgentBadge />}
                {iglCount && iglCount.iglMaps > 0 && (
                  <span style={{ fontSize: 12, color: "var(--text-dim)", display: "inline-flex", alignItems: "center" }}>
                    {isIgl(iglCount) && <IglBadge title="IGL de métier" />}
                    <span style={{ marginLeft: 6 }}>IGL sur {Math.round(iglShare(iglCount) * 100)} % de ses maps ({iglCount.iglMaps}/{iglCount.maps})</span>
                  </span>
                )}
                {player.nationality && <span style={{ fontSize: 13, color: "var(--text-dim)", display: "inline-flex", alignItems: "center", gap: 6 }}><CountryFlag code={player.nationality} /> {countryLabel(player.nationality)}</span>}
              </div>
              {clubStatuses.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  {clubStatuses.map((c) => {
                    const info = LEGEND_LEVELS[c.level];
                    return (
                      <button key={c.teamKey} type="button" title={c.reasons.join(" · ")} onClick={() => onOpenTeam?.(c.teamKey)} className="vt-cut-sm"
                        style={{ background: "var(--panel-raised)", border: `1px solid ${info.color}`, color: info.color, padding: "3px 8px", fontSize: 11, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4, fontFamily: "'Rajdhani', sans-serif", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>
                        {c.level === "legend" && <Crown size={11} />}{info.label} — {c.teamName}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {canEdit && <button className="vt-btn vt-btn-primary vt-cut-sm" onClick={onAddMatch}><ListPlus size={14} /> Ajouter un match</button>}
            <button className="vt-btn vt-cut-sm" onClick={() => setCompareOpen(true)}><GitCompare size={14} /> Comparer</button>
            {canEdit && <button className="vt-btn vt-cut-sm" onClick={onEditProfile}><UserCog size={14} /> Profil</button>}
            {canEdit && <button className="vt-btn vt-cut-sm" onClick={onCorrectStats}><Pencil size={14} /> Corriger</button>}
            {canEdit && <button className="vt-btn vt-cut-sm" title="Supprimer le joueur" onClick={async () => {
              if (await confirm({ title: `Supprimer ${player.name} ?`, message: "Le joueur et ses stats carrière seront supprimés définitivement. Cette action est irréversible.", confirmLabel: "Supprimer", danger: true })) onDeletePlayer();
            }}><Trash2 size={14} /></button>}
          </div>
        </div>
      </div>

      <div className="vt-scroll" style={{ display: "flex", gap: 8, marginBottom: 18, overflowX: "auto" }}>
        <button
          className="vt-btn vt-cut-sm"
          style={{ flexShrink: 0, background: tab === "profile" ? "var(--panel-raised)" : "var(--panel)", borderColor: tab === "profile" ? "var(--steel)" : "var(--line)" }}
          onClick={() => setTab("profile")}
        >
          Profil
        </button>
        <button
          className="vt-btn vt-cut-sm"
          style={{ flexShrink: 0, background: tab === "performance" ? "var(--panel-raised)" : "var(--panel)", borderColor: tab === "performance" ? "var(--steel)" : "var(--line)" }}
          onClick={() => setTab("performance")}
        >
          <Activity size={14} /> Performances
        </button>
        <button
          className="vt-btn vt-cut-sm"
          style={{ flexShrink: 0, background: tab === "matches" ? "var(--panel-raised)" : "var(--panel)", borderColor: tab === "matches" ? "var(--steel)" : "var(--line)" }}
          onClick={() => setTab("matches")}
        >
          <Swords size={14} /> Matchs
        </button>
        <button
          className="vt-btn vt-cut-sm"
          style={{ flexShrink: 0, background: tab === "records" ? "var(--panel-raised)" : "var(--panel)", borderColor: tab === "records" ? "var(--steel)" : "var(--line)" }}
          onClick={() => setTab("records")}
        >
          <Flame size={14} /> Records
        </button>
      </div>

      {(tab === "matches" || tab === "performance") && period.bar("L'Elo reste celui calculé sur tout l'historique.")}
      {tab === "matches" ? (
        <PlayerMatchesTab playerId={player.id} tournaments={tournaments} teamLogos={teamLogos} matchIds={period.ids} />
      ) : tab === "performance" ? (
        <PlayerPerformance player={player} tournaments={tournaments} eloHistory={eloHistory} matchIds={period.ids} onOpenTeam={onOpenTeam} />
      ) : tab === "records" ? (
        <PlayerRecordsSection player={player} tournaments={tournaments} players={players} />
      ) : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 22 }}>
            {HEADLINE_KEYS.map((k) => {
              const f = STAT_FIELDS.find((x) => x.key === k);
              return (
                <StatCard
                  key={k}
                  label={f.label}
                  value={fmtStat(player.stats[k], f)}
                  accent={k === "rating" ? "var(--red)" : k === "clutchPct" ? "var(--gold)" : k === "mvp" ? "var(--gold)" : k === "mj" ? "var(--steel)" : undefined}
                  rank={getRank(players, k, player.id)}
                />
              );
            })}
          </div>

          {agentProfile && <PlayerAgents profile={agentProfile} teamLogos={teamLogos} onSetLogo={onSetLogo} />}

          <TrophySection player={player} onUpdate={onUpdate} />

          <EloHistory history={eloHistory} />

          <div className="vt-label" style={{ marginBottom: 8 }}>Autres stats</div>
          <div className="vt-panel vt-cut" style={{ padding: 4, marginBottom: 22 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
              {STAT_FIELDS.filter((f) => !HEADLINE_KEYS.includes(f.key)).map((f) => (
                <div key={f.key} style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)" }}>
                  <div className="vt-label" style={{ display: "flex", alignItems: "center" }}>{f.label}<RankBadge rank={getRank(players, f.key, player.id)} /></div>
                  <div className="vt-mono" style={{ fontSize: 17, marginTop: 3 }}>{fmtStat(player.stats[f.key], f)}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12, marginBottom: 22 }}>
            <div className="vt-panel vt-cut-sm" style={{ padding: 16 }}>
              <div className="vt-label" style={{ marginBottom: 12 }}>Détail des multi-kills</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 14 }}>
                <div>Double <strong className="vt-mono" style={{ float: "right" }}>{num(player.stats.doubleKill)}</strong></div>
                <div>Triple <strong className="vt-mono" style={{ float: "right" }}>{num(player.stats.tripleKill)}</strong></div>
                <div>Quad <strong className="vt-mono" style={{ float: "right" }}>{num(player.stats.quadKill)}</strong></div>
                <div>Ace <strong className="vt-mono" style={{ float: "right" }}>{num(player.stats.ace)}</strong></div>
              </div>
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--line)", display: "flex", justifyContent: "space-between" }}>
                <span className="vt-label">Total Multi Kill</span>
                <strong className="vt-mono">{num(player.stats.multiKill)}</strong>
              </div>
            </div>

            <div className="vt-panel vt-cut-sm" style={{ padding: 16 }}>
              <div className="vt-label" style={{ marginBottom: 12 }}>Détail des clutches gagnés</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 14 }}>
                <div>1v1 <strong className="vt-mono" style={{ float: "right" }}>{num(player.stats.clutch1v1)}</strong></div>
                <div>1v2 <strong className="vt-mono" style={{ float: "right" }}>{num(player.stats.clutch1v2)}</strong></div>
                <div>1v3 <strong className="vt-mono" style={{ float: "right" }}>{num(player.stats.clutch1v3)}</strong></div>
                <div>1v4 <strong className="vt-mono" style={{ float: "right" }}>{num(player.stats.clutch1v4)}</strong></div>
                <div>1v5 <strong className="vt-mono" style={{ float: "right" }}>{num(player.stats.clutch1v5)}</strong></div>
              </div>
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--line)", display: "flex", justifyContent: "space-between" }}>
                <span className="vt-label">Total Clutch</span>
                <strong className="vt-mono">{num(player.stats.clutch)}</strong>
              </div>
            </div>
          </div>

          <div className="vt-label" style={{ marginBottom: 8 }}>Historique d'équipes</div>
          {history.length === 0 ? (
            <div className="vt-panel vt-cut-sm" style={{ padding: 20, color: "var(--text-dim)", fontSize: 14 }}>Aucune équipe enregistrée.</div>
          ) : (
            <div className="vt-panel vt-cut" style={{ padding: 4 }}>
              {history.map((e, i) => {
                const eLogo = getLogo(teamLogos, e.team);
                const isCurrent = i === 0 && !e.until;
                const impliedUntil = i > 0 ? history[i - 1].since : "";
                const label = teamPeriodLabel(e, isCurrent, impliedUntil);
                return (
                  <div key={e.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: i < history.length - 1 ? "1px solid var(--line)" : "none" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {eLogo && <img src={eLogo} className="vt-logo" alt="" />}
                      <span className="vt-display" style={{ fontWeight: 600, fontSize: 15 }}>{e.team}</span>
                      {label && <span style={{ color: "var(--text-dim)", fontSize: 13, marginLeft: 4 }}>{label}</span>}
                    </div>
                    {isCurrent && <span className="vt-label" style={{ color: "var(--red)" }}>Actuelle</span>}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {compareOpen && <ComparePlayersModal basePlayer={player} players={players} onClose={() => setCompareOpen(false)} />}
    </div>
  );
}

// ==================== tournaments ====================

function TeamModal({ team, players, organizations = [], organizationsEnabled = false, teamIglEnabled = false, suggestIgl, suggestRoster, isCurrentTournament = false, onClose, onSave, onCreatePlayer }) {
  const isEdit = !!team;
  const [name, setName] = useState(team?.name || "");
  // "auto" = l'organisation qui porte ce nom (créée si elle n'existe pas encore)
  const [orgChoice, setOrgChoice] = useState(team?.organizationId || "auto");
  const sortedOrgs = [...organizations].sort((a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" }));
  const autoOrg = organizations.find((o) => normalizedTeamName(o.name) === normalizedTeamName(name));

  const save = () => {
    if (!name.trim()) return;
    const base = {
      id: team?.id || uid(), name: name.trim(), playerIds: selectedIds, eliminated: team?.eliminated || false,
      iglId: iglChoice && selectedIds.includes(iglChoice) ? iglChoice : null,
    };
    const extra = { freeAgentIds: freeAgentIds.filter((id) => departed.includes(id)), clubNames };
    if (!organizationsEnabled) { onSave({ ...base, organizationId: team?.organizationId || null }, null, extra); return; }
    if (orgChoice !== "auto") { onSave({ ...base, organizationId: orgChoice }, null, extra); return; }
    if (autoOrg) { onSave({ ...base, organizationId: autoOrg.id }, null, extra); return; }
    const created = { id: "org_" + uid(), name: name.trim(), rosterOverride: null };
    onSave({ ...base, organizationId: created.id }, created, extra);
  };
  const [playerIds, setPlayerIds] = useState(team?.playerIds || []);
  // Nouvelle équipe : tant que la sélection n'a pas été touchée, on reprend le roster actif de
  // l'équipe existante (même organisation ou même nom).
  const [touched, setTouched] = useState(Boolean(team));
  const suggestion = !touched && suggestRoster && name.trim()
    ? suggestRoster(name.trim(), orgChoice !== "auto" ? orgChoice : null)
    : null;
  const selectedIds = touched ? playerIds : (suggestion?.ids || []);
  // Tournoi actuel : joueurs du roster actuel de l'équipe qui ne sont pas inscrits. On propose
  // (décoché par défaut) de les rendre agents libres : ne pas jouer un tournoi ne veut pas
  // forcément dire avoir quitté l'équipe.
  const baseline = isEdit ? (team?.playerIds || []) : (suggestRoster && name.trim() ? suggestRoster(name.trim(), orgChoice !== "auto" ? orgChoice : null).ids : []);
  const clubNames = new Set([normalizedTeamName(name), ...(suggestRoster && name.trim() ? [normalizedTeamName(suggestRoster(name.trim(), orgChoice !== "auto" ? orgChoice : null).teamName)] : [])]);
  const departed = isCurrentTournament
    ? baseline.filter((id) => !selectedIds.includes(id) && clubNames.has(normalizedTeamName(currentTeam(players.find((p) => p.id === id) || {}))))
    : [];
  const [freeAgentIds, setFreeAgentIds] = useState([]);
  // IGL pour tout le tournoi ("" = aucun) ; une nouvelle équipe reprend le dernier IGL connu du club
  const [iglId, setIglId] = useState(team ? team.iglId || "" : null);
  const suggestedIgl = iglId === null && suggestIgl && name.trim() ? suggestIgl(name.trim(), orgChoice !== "auto" ? orgChoice : null) : null;
  const iglChoice = iglId === null ? (suggestedIgl && selectedIds.includes(suggestedIgl) ? suggestedIgl : "") : iglId;
  const [search, setSearch] = useState("");
  const [newPlayerName, setNewPlayerName] = useState("");

  const toggle = (id) => {
    setPlayerIds(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);
    setTouched(true);
  };

  const createAndAdd = () => {
    if (!newPlayerName.trim()) return;
    const p = onCreatePlayer(newPlayerName.trim());
    setPlayerIds([...selectedIds, p.id]);
    setTouched(true);
    setNewPlayerName("");
  };

  const filtered = players.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <ModalShell title={isEdit ? `Modifier l'équipe — ${team.name}` : "Nouvelle équipe"} onClose={onClose} wide>
      <Field label="Nom de l'équipe *">
        <input className="vt-input" style={{ width: "100%" }} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
      {organizationsEnabled && (
        <Field label="Organisation">
          <select className="vt-select" style={{ width: "100%" }} value={orgChoice} onChange={(e) => setOrgChoice(e.target.value)}>
            <option value="auto">{autoOrg ? `Automatique : ${autoOrg.name}` : "Automatique : nouvelle organisation avec ce nom"}</option>
            {sortedOrgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4 }}>
            Choisis une organisation existante si l'équipe a changé de nom : elle garde alors son historique.
          </div>
        </Field>
      )}

      <div className="vt-label" style={{ margin: "14px 0 8px" }}>Créer un nouveau joueur et l'ajouter</div>
      <div style={{ display: "flex", gap: 8 }}>
        <input className="vt-input" style={{ flex: 1 }} placeholder="Nom du joueur" value={newPlayerName} onChange={(e) => setNewPlayerName(e.target.value)} />
        <button className="vt-btn vt-cut-sm" onClick={createAndAdd}><Plus size={14} /> Créer</button>
      </div>

      <div className="vt-label" style={{ margin: "16px 0 8px" }}>Composition ({selectedIds.length} joueur{selectedIds.length > 1 ? "s" : ""})</div>
      {suggestion?.ids.length > 0 && (
        <div style={{ fontSize: 12, color: "var(--steel)", marginBottom: 8 }}>
          Roster actif de {suggestion.teamName} repris automatiquement — coche ou décoche pour l'ajuster.
        </div>
      )}
      {departed.length > 0 && (
        <div className="vt-panel vt-cut-sm" style={{ padding: 10, marginBottom: 8, fontSize: 13 }}>
          <span className="vt-label">Pas inscrits à ce tournoi</span>
          {departed.map((id) => (
            <label key={id} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, cursor: "pointer" }}>
              <input type="checkbox" checked={freeAgentIds.includes(id)}
                onChange={() => setFreeAgentIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))} />
              <span>{players.find((p) => p.id === id)?.name || "?"} a quitté l'équipe → <strong>agent libre</strong></span>
            </label>
          ))}
          <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 6 }}>
            Laisse décoché si le joueur fait toujours partie de l'équipe (remplaçant non inscrit, absent…).
          </div>
        </div>
      )}
      {isCurrentTournament && (
        <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 8 }}>
          Tournoi le plus récent : les joueurs cochés seront rattachés à cette équipe sur leur profil
          (transfert automatique s'ils étaient ailleurs ou agents libres).
        </div>
      )}
      <input className="vt-input" style={{ width: "100%", marginBottom: 8 }} placeholder="Rechercher un joueur…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="vt-panel vt-cut-sm vt-scroll" style={{ maxHeight: 220, overflowY: "auto" }}>
        {filtered.length === 0 && <div style={{ padding: 14, color: "var(--text-dim)", fontSize: 13 }}>Aucun joueur.</div>}
        {filtered.map((p) => (
          <label key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderBottom: "1px solid var(--line)", cursor: "pointer" }}>
            <input type="checkbox" checked={selectedIds.includes(p.id)} onChange={() => toggle(p.id)} />
            <span className="vt-display" style={{ fontSize: 14 }}>{p.name}</span>
            {currentTeam(p) ? <span style={{ fontSize: 12, color: "var(--text-dim)" }}>({currentTeam(p)})</span> : isFreeAgent(p) && <span style={{ fontSize: 12, color: "var(--gold)" }}>(agent libre)</span>}
          </label>
        ))}
      </div>

      <div style={{ marginTop: 16 }}>
        <Field label="IGL du tournoi">
          {teamIglEnabled ? (
            <>
              <select className="vt-select" style={{ width: "100%", color: iglChoice ? undefined : "var(--text-dim)" }} value={iglChoice} onChange={(e) => setIglId(e.target.value)}>
                <option value="">— Aucun (à cocher match par match) —</option>
                {selectedIds.map((id) => <option key={id} value={id}>{players.find((p) => p.id === id)?.name || "?"}</option>)}
              </select>
              <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4 }}>
                Compte comme IGL dans chaque match de ce tournoi où l'IGL de l'équipe n'est pas coché
                (et seulement s'il a joué le match). Un IGL choisi dans un match reste prioritaire.
                {iglId === null && suggestedIgl && iglChoice === suggestedIgl && <> Repris du dernier IGL connu du club.</>}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
              Disponible après le script SQL <span className="vt-mono">supabase/etape-igl-tournoi.sql</span> (à exécuter une fois dans Supabase, puis recharger la page).
            </div>
          )}
        </Field>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button
          className="vt-btn vt-btn-primary vt-cut-sm"
          onClick={save}
        >
          {isEdit ? "Enregistrer" : "Créer l'équipe"}
        </button>
      </div>
    </ModalShell>
  );
}

function CreateTournamentModal({ onClose, onSave }) {
  const [name, setName] = useState("");
  const [type, setType] = useState(TROPHY_TYPES[0]);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [groups, setGroups] = useState(false);
  const [doubleElim, setDoubleElim] = useState(false);

  return (
    <ModalShell title="Nouveau tournoi" onClose={onClose}>
      <Field label="Nom du tournoi *">
        <input className="vt-input" style={{ width: "100%" }} value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="ex : Champions 2026" />
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Type">
          <select className="vt-select" style={{ width: "100%" }} value={type} onChange={(e) => setType(e.target.value)}>
            {TROPHY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Date">
          <input type="date" className="vt-input" style={{ width: "100%" }} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <div className="vt-label" style={{ margin: "14px 0 8px" }}>Format</div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, cursor: "pointer" }}>
        <input type="checkbox" checked={groups} onChange={(e) => setGroups(e.target.checked)} />
        <span style={{ fontSize: 14 }}>Phase de poules</span>
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
        <input type="checkbox" checked={doubleElim} onChange={(e) => setDoubleElim(e.target.checked)} />
        <span style={{ fontSize: 14 }}>Play-offs à double élimination</span>
      </label>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 8 }}>
        Ces cases sont juste des étiquettes affichées sur le tournoi — tu ajoutes ensuite les matchs
        toi-même, poules comme play-offs, avec l'étiquette de ton choix. La date sert à classer les
        tournois dans la liste, même ajoutés dans le désordre.
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button
          className="vt-btn vt-btn-primary vt-cut-sm"
          onClick={() => { if (name.trim()) onSave({ id: uid(), name: name.trim(), type, date, format: { groups, doubleElim }, teams: [], matches: [], winnerTeamId: null, finished: false }); }}
        >
          Créer
        </button>
      </div>
    </ModalShell>
  );
}

function EditTournamentModal({ tournament, onClose, onSave }) {
  const [name, setName] = useState(tournament.name);
  const [type, setType] = useState(tournament.type);
  const [date, setDate] = useState(tournament.date || "");
  const [groups, setGroups] = useState(tournament.format.groups);
  const [doubleElim, setDoubleElim] = useState(tournament.format.doubleElim);
  const [winnerTeamId, setWinnerTeamId] = useState(tournament.winnerTeamId || "");

  return (
    <ModalShell title={`Modifier — ${tournament.name}`} onClose={onClose}>
      <Field label="Nom du tournoi *">
        <input className="vt-input" style={{ width: "100%" }} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Type">
          <select className="vt-select" style={{ width: "100%" }} value={type} onChange={(e) => setType(e.target.value)}>
            {TROPHY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Date">
          <input type="date" className="vt-input" style={{ width: "100%" }} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <div className="vt-label" style={{ margin: "14px 0 8px" }}>Format</div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, cursor: "pointer" }}>
        <input type="checkbox" checked={groups} onChange={(e) => setGroups(e.target.checked)} />
        <span style={{ fontSize: 14 }}>Phase de poules</span>
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
        <input type="checkbox" checked={doubleElim} onChange={(e) => setDoubleElim(e.target.checked)} />
        <span style={{ fontSize: 14 }}>Play-offs à double élimination</span>
      </label>

      {tournament.finished && (
        <Field label="Équipe gagnante">
          <select className="vt-select" style={{ width: "100%" }} value={winnerTeamId} onChange={(e) => setWinnerTeamId(e.target.value)}>
            {tournament.teams.filter((t) => !t.eliminated || t.id === winnerTeamId).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4 }}>
            Changer le vainqueur met à jour automatiquement les trophées des joueurs concernés.
          </div>
        </Field>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button
          className="vt-btn vt-btn-primary vt-cut-sm"
          onClick={() => {
            if (!name.trim()) return;
            onSave({ name: name.trim(), type, date, format: { groups, doubleElim }, ...(tournament.finished ? { winnerTeamId: winnerTeamId || null } : {}) });
          }}
        >
          Enregistrer
        </button>
      </div>
    </ModalShell>
  );
}

function FinishTournamentModal({ tournament, onClose, onSave }) {
  const [winnerTeamId, setWinnerTeamId] = useState("");
  return (
    <ModalShell title={`Terminer — ${tournament.name}`} onClose={onClose}>
      <Field label="Équipe gagnante *">
        <select className="vt-select" style={{ width: "100%" }} value={winnerTeamId} onChange={(e) => setWinnerTeamId(e.target.value)}>
          <option value="">— Choisir —</option>
          {tournament.teams.filter((t) => !t.eliminated || t.id === winnerTeamId).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </Field>
      <div style={{ fontSize: 13, color: "var(--text-dim)" }}>
        Chaque joueur de l'équipe gagnante recevra automatiquement un trophée
        « {tournament.type} — {tournament.name} » sur son profil.
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button className="vt-btn vt-btn-primary vt-cut-sm" onClick={() => { if (winnerTeamId) onSave(winnerTeamId); }}>
          <Crown size={14} /> Valider le vainqueur
        </button>
      </div>
    </ModalShell>
  );
}

function TournamentsList({ tournaments, onOpen, teamLogos }) {
  if (tournaments.length === 0) {
    return (
      <div className="vt-panel vt-cut" style={{ padding: 48, textAlign: "center", color: "var(--text-dim)" }}>
        <Trophy size={28} style={{ marginBottom: 10, opacity: 0.6 }} />
        <div className="vt-display" style={{ fontSize: 20, color: "var(--text)", marginBottom: 6 }}>Aucun tournoi pour le moment</div>
        <div style={{ fontSize: 14 }}>Crée un tournoi pour suivre poules, play-offs et stats en direct.</div>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {[...chronologicalTournaments(tournaments)].reverse().map((t) => {
        const winner = t.teams.find((x) => x.id === t.winnerTeamId);
        const logo = winner ? getLogo(teamLogos, winner.name) : null;
        return (
          <div key={t.id} className="vt-panel vt-cut vt-row" style={{ padding: "16px 18px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }} onClick={() => onOpen(t.id)}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Trophy size={20} color={t.finished ? "#E8B95E" : "#7FA1C4"} />
              <div>
                <div className="vt-display" style={{ fontSize: 17, fontWeight: 700 }}>{t.name}</div>
                <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
                  {t.date && <>{t.date} · </>}<span style={{ color: TROPHY_COLOR[t.type] || TROPHY_COLOR.Autre, fontWeight: 600 }}>{t.type}</span> · {t.teams.length} équipe{t.teams.length > 1 ? "s" : ""} · {t.matches.length} match{t.matches.length > 1 ? "s" : ""}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {t.finished && winner ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--gold)" }}>
                  {logo && <img src={logo} className="vt-logo" alt="" />}
                  <Crown size={14} /> {winner.name}
                </span>
              ) : (
                <span className="vt-label" style={{ color: "var(--steel)" }}>En cours</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const TOURNAMENT_TABS = [
  ["overview", "Aperçu", Trophy],
  ["matches", "Matchs", ListPlus],
  ["players", "Joueurs", Users],
  ["teams", "Équipes", Shield],
  ["agents", "Agents", Crosshair],
  ["maps", "Maps", MapIcon],
  ["records", "Records", Flame],
];

function averageCoverage(quality) {
  const values = quality.coverage.map((c) => c.value).filter((v) => v !== null);
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}
const coverageColor = (v) => (v === null ? "var(--text-dim)" : v >= 0.9 ? "var(--green)" : v >= 0.6 ? "var(--gold)" : "var(--red)");

function TournamentDetail({ tournament, tournaments, players, agentPlays = [], teamLogos, onBack, onOpenPlayer, onOpenTeam, onOpenQuality, onAddTeam, onEditTeam, onAddMatch, onEditMatch, onApplyMatch, onFinish, onEditInfo, onToggleEliminated, onMoveMatch }) {
  const canEdit = useCanEdit();
  const [tab, setTab] = usePageTab("tournament");
  const typeColor = TROPHY_COLOR[tournament.type] || TROPHY_COLOR.Autre;
  const quality = useMemo(() => computeDataQuality([tournament]), [tournament]);
  const completeness = averageCoverage(quality);
  const toComplete = new Set(quality.issues.map((i) => i.matchId)).size;
  return (
    <div>
      <BackButton fallbackLabel="Tournois" onFallback={onBack} style={{ marginBottom: 16 }} />

      <div className="vt-panel vt-cut" style={{ padding: "20px 22px", marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 className="vt-display" style={{ fontSize: 30, fontWeight: 700, textTransform: "uppercase" }}>{tournament.name}</h1>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
              {tournament.date && <span className="vt-mono" style={{ color: "var(--text-dim)", fontSize: 13 }}>{tournament.date}</span>}
              <span className="vt-display" style={{ color: typeColor, fontSize: 14, fontWeight: 700 }}>{tournament.type}</span>
              {tournament.format.groups && <span className="vt-label">Poules</span>}
              {tournament.format.doubleElim && <span className="vt-label">Double élim.</span>}
              {tournament.finished ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--gold)", fontSize: 13 }}>
                  <Crown size={13} /> Terminé — {tournament.teams.find((t) => t.id === tournament.winnerTeamId)?.name}
                </span>
              ) : (
                <span className="vt-label" style={{ color: "var(--steel)" }}>En cours</span>
              )}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {canEdit && <button className="vt-btn vt-cut-sm" onClick={onEditInfo}><Pencil size={14} /> Modifier</button>}
            {canEdit && !tournament.finished && (
              <button className="vt-btn vt-btn-primary vt-cut-sm" onClick={onFinish} disabled={tournament.teams.length < 2}>
                <Crown size={14} /> Terminer le tournoi
              </button>
            )}
          </div>
        </div>
      </div>


      <div className="vt-scroll" role="tablist" style={{ display: "flex", gap: 8, marginBottom: 18, overflowX: "auto" }}>
        {TOURNAMENT_TABS.map(([id, label, Icon]) => (
          <button key={id} role="tab" aria-selected={tab === id} className="vt-btn vt-cut-sm" onClick={() => setTab(id)}
            style={{ flexShrink: 0, background: tab === id ? "var(--panel-raised)" : "var(--panel)", borderColor: tab === id ? "var(--steel)" : "var(--line)" }}>
            <Icon size={14} /> {label}{id === "matches" ? ` (${tournament.matches.length})` : ""}
          </button>
        ))}
      </div>

      {tab === "overview" && (<>
        <TournamentAwards tournament={tournament} players={players} agentPlays={agentPlays} teamLogos={teamLogos} onOpenPlayer={onOpenPlayer} />
        <div className="vt-panel vt-cut-sm" style={{ padding: "12px 14px", marginBottom: 22, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span className="vt-label">Données du tournoi</span>
          <span className="vt-mono" style={{ fontWeight: 700, color: coverageColor(completeness) }}>{completeness === null ? "—" : `${Math.round(completeness * 100)} % complètes`}</span>
          <span style={{ fontSize: 13, color: "var(--text-dim)" }}>
            {toComplete === 0 ? "Tous les matchs sont complets." : `${toComplete} match${toComplete > 1 ? "s" : ""} à compléter ou corriger.`}
          </span>
          {onOpenQuality && <button className="vt-btn vt-cut-sm" style={{ marginLeft: "auto", padding: "5px 10px", fontSize: 12 }} onClick={onOpenQuality}>Voir le détail</button>}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div className="vt-label">Équipes</div>
          {canEdit && <button className="vt-btn vt-cut-sm" onClick={onAddTeam}><Users size={14} /> Ajouter une équipe</button>}
        </div>
        {tournament.teams.length === 0 ? (
          <div className="vt-panel vt-cut-sm" style={{ padding: 18, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Aucune équipe pour l'instant.</div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10, marginBottom: 22 }}>
            {tournament.teams.map((team) => {
              const logo = getLogo(teamLogos, team.name);
              const isWinner = tournament.winnerTeamId === team.id;
              return (
                <div key={team.id} className="vt-panel vt-cut-sm" style={{ padding: 14, opacity: team.eliminated ? 0.55 : 1, border: isWinner ? "1px solid var(--gold)" : team.eliminated ? "1px solid var(--red)" : undefined }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, cursor: "pointer" }} onClick={() => canEdit && onEditTeam(team)}>
                    {logo && <img src={logo} className="vt-logo" alt="" />}
                    <span className="vt-display" style={{ fontWeight: 700, fontSize: 15 }}>{team.name}</span>
                    {isWinner && <Crown size={14} color="#E8B95E" />}
                    {team.eliminated && <span className="vt-label" style={{ color: "var(--red)" }}>Éliminée</span>}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-dim)", lineHeight: 1.6, cursor: "pointer" }} onClick={() => canEdit && onEditTeam(team)}>
                    {team.playerIds.map((id) => players.find((p) => p.id === id)?.name).filter(Boolean).join(", ") || "Aucun joueur"}
                    {team.iglId && team.playerIds.includes(team.iglId) && (
                      <div style={{ marginTop: 4, display: "flex", alignItems: "center" }}>
                        <IglBadge title="IGL pour tout le tournoi (sauf si un autre IGL est coché dans un match)" />
                        <span style={{ marginLeft: 6, color: "var(--text)" }}>{players.find((p) => p.id === team.iglId)?.name || "?"}</span>
                      </div>
                    )}
                  </div>
                  {canEdit && <button
                    className="vt-btn vt-cut-sm"
                    style={{ marginTop: 10, padding: "4px 8px", fontSize: 11 }}
                    onClick={(e) => { e.stopPropagation(); onToggleEliminated(team.id); }}
                  >
                    {team.eliminated ? "Réintégrer" : "Marquer éliminée"}
                  </button>}
                </div>
              );
            })}
          </div>
        )}
      </>)}

      {tab === "matches" && (<>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div className="vt-label">Matchs</div>
          {canEdit && <button className="vt-btn vt-btn-primary vt-cut-sm" onClick={onAddMatch} disabled={tournament.teams.length < 2}>
            <ListPlus size={14} /> Ajouter un match
          </button>}
        </div>
        {tournament.matches.length === 0 ? (
          <div className="vt-panel vt-cut-sm" style={{ padding: 18, color: "var(--text-dim)", fontSize: 14 }}>Aucun match pour l'instant.</div>
        ) : (
          <div className="vt-panel vt-cut" style={{ padding: 4 }}>
            {[...tournament.matches].reverse().map((m, i, arr) => {
              const teamA = tournament.teams.find((t) => t.id === m.teamAId);
              const teamB = tournament.teams.find((t) => t.id === m.teamBId);
              const winner = tournament.teams.find((t) => t.id === m.winnerTeamId && !isDraw(m));
              const loser = isForfeit(m) ? (winner?.id === teamA?.id ? teamB : teamA) : null;
              return (
                <div key={m.id} style={{ padding: "12px 16px", borderBottom: i < arr.length - 1 ? "1px solid var(--line)" : "none", display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div>
                    <div className="vt-display" style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 2 }}>
                      <MatchLink id={m.id}>{m.label}</MatchLink>
                      {m.date && m.date !== tournament.date && <span className="vt-mono" style={{ marginLeft: 8, fontSize: 11 }}>{m.date}</span>}
                    </div>
                    <div style={{ fontSize: 14 }}>
                      {teamA?.name || "?"} <span style={{ color: "var(--text-dim)" }}>vs</span> {teamB?.name || "?"}
                      {winner && <span style={{ marginLeft: 10, color: "var(--gold)", fontSize: 12 }}><Crown size={11} style={{ display: "inline", marginRight: 3 }} />{winner.name}</span>}
                      {isDraw(m) && <span style={{ marginLeft: 10, color: "var(--steel)", fontSize: 12 }}>Match nul</span>}
                      {loser && <span style={{ marginLeft: 8, color: "var(--text-dim)", fontSize: 12 }}>· {isWalkover(m) ? "forfait" : "abandon"} de {loser.name}</span>}
                    </div>
                    {m.mapScores && m.mapScores.length > 0 && (
                      <div className="vt-mono" style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 3 }}>
                        {m.mapScores.filter((s) => s.a !== "" || s.b !== "").map((s) => `${s.map ? s.map + " " : ""}${s.a || 0}-${s.b || 0}`).join(" · ")}
                      </div>
                    )}
                    {(() => {
                      const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
                      const played = (m.mapScores || []).map((s, idx) => ({ s, idx })).filter(({ s }) => isPlayedMap(s));
                      const subs = played.slice(1).map(({ s, idx }, k) => {
                        const before = played[k].s;
                        const text = [
                          substitutionSummary(before.lineupA, s.lineupA, nameOf),
                          substitutionSummary(before.lineupB, s.lineupB, nameOf),
                        ].filter(Boolean).join(" · ");
                        return text && Array.isArray(s.lineupA) && Array.isArray(before.lineupA) ? `Map ${idx + 1} : ${text}` : "";
                      }).filter(Boolean);
                      return subs.length > 0 && (
                        <div style={{ fontSize: 11, color: "var(--gold)", marginTop: 3 }}>↺ {subs.join(" — ")}</div>
                      );
                    })()}
                    <div style={{ marginTop: 4 }}>
                      {m.appliedToStats ? (
                        <span style={{ fontSize: 11, color: "var(--green)" }}>✓ Dans les statistiques carrière</span>
                      ) : (
                        <span style={{ fontSize: 11, color: "var(--text-dim)" }} title="Le match compte déjà pour l'Elo, les records et les statistiques historiques">Hors statistiques carrière</span>
                      )}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    {canEdit && onMoveMatch && arr.length > 1 && (
                      <span style={{ display: "inline-flex", gap: 2 }}>
                        {/* liste affichée du plus récent au plus ancien : monter = plus tard */}
                        <button className="vt-btn vt-cut-sm" style={{ padding: "5px 6px" }} title="Plus tard (monter)" aria-label={`Placer ${m.label} plus tard`}
                          disabled={!canMoveMatch(tournament, m.id, 1)} onClick={() => onMoveMatch(m.id, 1)}><ArrowUp size={12} /></button>
                        <button className="vt-btn vt-cut-sm" style={{ padding: "5px 6px" }} title="Plus tôt (descendre)" aria-label={`Placer ${m.label} plus tôt`}
                          disabled={!canMoveMatch(tournament, m.id, -1)} onClick={() => onMoveMatch(m.id, -1)}><ArrowDown size={12} /></button>
                      </span>
                    )}
                    {canEdit && !m.appliedToStats && (
                      <button className="vt-btn vt-cut-sm" style={{ padding: "5px 9px", fontSize: 11 }} onClick={() => onApplyMatch(m.id)}>
                        Ajouter aux stats carrière
                      </button>
                    )}
                    {canEdit && <button className="vt-btn vt-cut-sm" style={{ padding: "5px 9px" }} onClick={() => onEditMatch(m)}><Pencil size={12} /></button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </>)}

      {tab === "players" && <TournamentPlayersTab tournament={tournament} players={players} onOpenPlayer={onOpenPlayer} />}
      {tab === "teams" && <TournamentTeamsTab tournament={tournament} tournaments={tournaments} teamLogos={teamLogos} onOpenTeam={onOpenTeam} />}
      {tab === "agents" && <TournamentAgentsTab tournament={tournament} players={players} teamLogos={teamLogos} />}
      {tab === "maps" && <TournamentMapsTab tournament={tournament} />}
      {tab === "records" && <TournamentRecordsTab tournament={tournament} players={players} />}
    </div>
  );
}

// ---------- onglets de la page tournoi ----------
const statText = (stats, key) => fmtStat(stats[key], STAT_FIELDS.find((f) => f.key === key) || { decimals: 2 });

function TournamentAwards({ tournament, players, agentPlays, teamLogos, onOpenPlayer }) {
  const rows = useMemo(() => computeTournamentPlayers(tournament), [tournament]);
  const mvp = useMemo(() => tournamentMvp(tournament, rows), [tournament, rows]);
  const allStar = useMemo(() => tournamentAllStar(tournament, agentPlays, rows), [tournament, agentPlays, rows]);
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
  const winner = tournament.teams.find((t) => t.id === tournament.winnerTeamId);
  const share = Math.round(TOURNAMENT_AWARDS_CONFIG.minShare * 100);
  if (!rows.length) return null;
  return (
    <div style={{ marginBottom: 22 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "stretch" }}>
        <div className={"vt-panel vt-cut-sm" + (mvp ? " vt-row" : "")} style={{ flex: "1 1 240px", maxWidth: 360, padding: 16, border: "1px solid var(--gold)", cursor: mvp ? "pointer" : "default" }}
          onClick={() => mvp && onOpenPlayer(mvp.id)}>
          <div className="vt-label" style={{ color: "var(--gold)", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}><Crown size={13} /> MVP du tournoi</div>
          {mvp ? (<>
            <div className="vt-display" style={{ fontSize: 26, fontWeight: 700 }}>{nameOf(mvp.id)}</div>
            <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 10 }}>{winner?.name} · {mvp.matches} match{mvp.matches > 1 ? "s" : ""}</div>
            {[["Rating", "rating"], ["ACS", "acs"], ["KAST", "kast"]].map(([label, key]) => (
              <div key={key} style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span>{label}</span><strong className="vt-mono">{statText(mvp.stats, key)}</strong></div>
            ))}
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span>K/D</span><strong className="vt-mono">{round(computeDerived(mvp.stats).kd, 2)}</strong></div>
          </>) : (
            <div style={{ color: "var(--text-dim)", fontSize: 13 }}>
              {tournament.winnerTeamId ? "Aucun joueur du vainqueur n'a de Rating saisi sur assez de matchs." : "Désigné quand le tournoi a un vainqueur : le meilleur Rating de l'équipe qui gagne."}
            </div>
          )}
        </div>
        <div style={{ flex: "999 1 320px" }}>
          <div className="vt-label" style={{ marginBottom: 8 }}>Équipe-type du tournoi</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
            {allStar.slots.map(({ slot, member }) => {
              const info = ROLES[slot];
              return (
                <div key={slot} className={"vt-panel vt-cut-sm" + (member ? " vt-row" : "")} style={{ padding: 12, borderTop: `3px solid ${info.color}`, cursor: member ? "pointer" : "default" }}
                  onClick={() => member && onOpenPlayer(member.id)}>
                  <div className="vt-label" style={{ color: info.color, marginBottom: 6 }}>{info.label}</div>
                  {member ? (<>
                    <div className="vt-display" style={{ fontWeight: 700, fontSize: 17 }}>{nameOf(member.id)}</div>
                    <div style={{ fontSize: 11, color: "var(--text-dim)", display: "flex", alignItems: "center", gap: 4, marginBottom: 6 }}>
                      {getLogo(teamLogos, member.teamName) && <img src={getLogo(teamLogos, member.teamName)} className="vt-logo" alt="" style={{ width: 14, height: 14 }} />}
                      {member.teamName}
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}><span>Rating</span><strong className="vt-mono">{member.rating.toFixed(2)}</strong></div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}><span>Matchs</span><strong className="vt-mono">{member.matches}</strong></div>
                    {member.role !== slot && <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 4 }}>Rôle : {member.role ? roleLabel(member.role) : "inconnu"}</div>}
                  </>) : <div style={{ color: "var(--text-dim)", fontSize: 12 }}>— Personne d'éligible</div>}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <InfoTip label="Comment sont choisis le MVP et l'équipe-type ?" style={{ marginTop: 8 }}>
        Il faut avoir joué au moins {share} % des matchs de son équipe et avoir un Rating saisi sur au moins
        {" "}{Math.round(TOURNAMENT_AWARDS_CONFIG.minRatingShare * 100)} % de ses matchs. MVP du tournoi : le
        meilleur Rating de l'équipe qui gagne le tournoi. Équipe-type : le meilleur Rating du tournoi à chaque poste
        (Smoker, Duelliste, Initiateur, Sentinelle, Flex). Le poste est déduit des agents joués pendant le tournoi,
        sinon des agents joués jusqu'à la fin du tournoi.
        {allStar.withoutRole > 0 && <> {allStar.withoutRole} joueur{allStar.withoutRole > 1 ? "s" : ""} sans rôle connu (agents non saisis).</>}
      </InfoTip>
    </div>
  );
}

// valeur d'une stat cumulée, ou null si elle n'a jamais été saisie
const statValue = (stats, key) => (hasStatValue(stats?.[key]) ? num(stats[key]) : null);
const ratingFmt = (v) => v.toFixed(2);

function TournamentPlayersTab({ tournament, players, onOpenPlayer }) {
  const rows = useMemo(() => computeTournamentPlayers(tournament).map((r) => {
    const d = computeDerived(r.stats);
    const has = r.statMatches > 0;
    return {
      ...r, name: players.find((p) => p.id === r.id)?.name || "?",
      rating: statValue(r.stats, "rating"), acs: statValue(r.stats, "acs"), kast: statValue(r.stats, "kast") === null ? null : normPct(r.stats.kast),
      kd: has ? d.kd : null, kill: has ? num(r.stats.kill) : null, fkDiff: has ? d.fkDiff : null,
    };
  }), [tournament, players]);
  return (
    <DataTable label="Joueurs du tournoi" rows={rows} rowKey={(r) => r.id} onRowClick={(r) => onOpenPlayer(r.id)} minWidth={820}
      initialSort={{ key: "rating", dir: "desc" }} empty="Aucun joueur aligné pour l'instant."
      footer={rows.some((r) => r.statMatches < r.matches) ? "Les stats ne portent que sur les matchs où elles ont été saisies." : null}
      columns={[
        { key: "name", label: "Joueur", strong: true, defaultDir: "asc" },
        { key: "teamName", label: "Équipe", align: "left", defaultDir: "asc", render: (r) => <span style={{ color: "var(--text-dim)", fontSize: 13 }}>{r.teamName}</span> },
        { key: "matches", label: "Matchs" },
        { key: "maps", label: "Maps" },
        { key: "rating", label: "Rating", strong: true, format: ratingFmt },
        { key: "acs", label: "ACS", format: Math.round },
        { key: "kd", label: "K/D", format: ratingFmt, title: "Kills / deaths" },
        { key: "kast", label: "KAST", format: (v) => `${Math.round(v)}%` },
        { key: "kill", label: "K / D / A", title: "Kills / deaths / assists (trié par kills)", render: (r) => (r.kill === null ? <span style={{ color: "var(--text-dim)" }}>—</span> : `${num(r.stats.kill)} / ${num(r.stats.death)} / ${num(r.stats.assist)}`) },
        { key: "fkDiff", label: "FK − FD", title: "First kills moins first deaths", format: (v) => signed(v), color: (r) => signColor(r.fkDiff) },
      ]} />
  );
}

function TournamentTeamsTab({ tournament, tournaments, teamLogos, onOpenTeam }) {
  const rows = useMemo(() => computeTournamentTeams(tournament, tournaments).map((r, i) => ({ ...r, rank: i, maps: r.mapsWon - r.mapsLost })), [tournament, tournaments]);
  return (
    <DataTable label="Équipes du tournoi" rows={rows} rowKey={(r) => r.id} onRowClick={onOpenTeam ? (r) => onOpenTeam(r.orgKey) : undefined} minWidth={680}
      empty="Aucune équipe pour l'instant." rowStyle={(r) => ({ opacity: r.eliminated && !r.winner ? 0.7 : 1 })}
      columns={[
        { key: "name", label: "Équipe", defaultDir: "asc", value: (r) => r.name, render: (r) => {
          const logo = getLogo(teamLogos, r.name);
          return (
            <span className="vt-display" style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700 }}>
              {logo && <img src={logo} className="vt-logo" alt="" />}{r.name}
              {r.winner && <Crown size={13} color="#E8B95E" />}
              {r.eliminated && <span className="vt-label" style={{ color: "var(--red)" }}>Éliminée</span>}
            </span>
          );
        } },
        { key: "wins", label: "Victoires", strong: true },
        ...(rows.some((r) => r.draws) ? [{ key: "draws", label: "Nuls" }] : []),
        { key: "losses", label: "Défaites" },
        ...(rows.some((r) => r.forfeits) ? [{ key: "forfeits", label: "FF", title: "Matchs gagnés ou perdus par forfait (sans map jouée)", format: (v) => v || "—" }] : []),
        { key: "maps", label: "Maps", title: "Maps gagnées - perdues (trié par différence)", render: (r) => `${r.mapsWon}-${r.mapsLost}` },
        { key: "roundsFor", label: "Rounds", title: "Rounds gagnés - perdus", render: (r) => `${r.roundsFor}-${r.roundsAgainst}` },
        { key: "roundDiff", label: "Diff.", title: "Différence de rounds", format: (v) => signed(v), color: (r) => signColor(r.roundDiff) },
        { key: "eloChange", label: "Elo", title: "Elo gagné ou perdu pendant le tournoi", value: (r) => (r.matches ? r.eloChange : null), format: (v) => signed(v), color: (r) => signColor(r.eloChange) },
      ]} />
  );
}

function TournamentAgentsTab({ tournament, players, teamLogos }) {
  const navigate = useNavigate();
  const overview = useMemo(() => computeAgentOverview([tournament]), [tournament]);
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
  return <AgentTable overview={overview} teamLogos={teamLogos} nameOf={nameOf} onOpen={(a) => navigate({ name: "agent", agent: a })}
    footer={`Sur les ${overview.totalMaps} map${overview.totalMaps > 1 ? "s" : ""} du tournoi où les agents ont été saisis.`}
    empty="Aucun agent saisi dans ce tournoi." />;
}

// Tableau des agents (page Agents et onglet Agents d'un tournoi)
function AgentTable({ overview, rows = overview.agents, teamLogos, nameOf, onOpen, footer, empty, nameExtra, rowStyle, face }) {
  return (
    <DataTable label="Agents" rows={rows} rowKey={(a) => a.agent} onRowClick={(a) => onOpen(a.agent)} minWidth={760}
      initialSort={{ key: "pickRate", dir: "desc" }} footer={footer} empty={empty} rowStyle={rowStyle}
      columns={[
        { key: "agent", label: "Agent", defaultDir: "asc", render: (a) => (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            {face ? face(a) : <AgentFace agent={a.agent} teamLogos={teamLogos} size={26} />}
            <span className="vt-display" style={{ fontWeight: 700, fontSize: 15 }}>{a.agent}</span>
            {nameExtra && nameExtra(a)}
          </span>
        ) },
        { key: "role", label: "Rôle", align: "left", defaultDir: "asc", render: (a) => <RoleBadge role={a.role} /> },
        { key: "pickRate", label: "Pick rate", strong: true, title: "Part des maps où au moins une équipe a pris l'agent", format: pct },
        { key: "maps", label: "Maps" },
        { key: "winRate", label: "Victoires", value: (a) => (a.maps ? a.winRate : null), format: pct },
        { key: "rating", label: "Rating", format: ratingFmt },
        { key: "best", label: "Meilleur joueur", align: "left", sortable: false, render: (a) => (a.bestPlayer?.ranked
          ? <span style={{ fontSize: 13 }}>{nameOf(a.bestPlayer.playerId)} <span className="vt-mono" style={{ color: "var(--text-dim)" }}>{fixed(a.bestPlayer.rating)}</span></span>
          : <span style={{ color: "var(--text-dim)" }}>—</span>) },
      ]} />
  );
}

function TournamentMapsTab({ tournament }) {
  const overview = useMemo(() => computeMapOverview([tournament], getMaps()), [tournament]);
  const maps = overview.maps.filter((m) => m.played || m.picks || m.bans);
  return (
    <DataTable label="Maps du tournoi" rows={maps} rowKey={(m) => m.map} minWidth={620} initialSort={{ key: "played", dir: "desc" }}
      empty="Aucune map saisie dans ce tournoi."
      footer={`${overview.playedTotal} map${overview.playedTotal > 1 ? "s" : ""} jouée${overview.playedTotal > 1 ? "s" : ""} · picks et bans sur ${overview.vetoMatches} match${overview.vetoMatches > 1 ? "s" : ""} avec veto saisi.`}
      columns={[
        { key: "map", label: "Map", defaultDir: "asc", strong: true, render: (m) => <MapNameLink name={m.map} /> },
        { key: "played", label: "Jouée", strong: true },
        { key: "picks", label: "Pick" },
        { key: "bans", label: "Ban" },
        { key: "deciders", label: "Decider" },
        { key: "avgRounds", label: "Rounds / map", value: (m) => (m.played ? m.avgRounds : null), format: (v) => v.toFixed(1) },
      ]} />
  );
}

function TournamentRecordsTab({ tournament, players }) {
  const { BO3, BO5 } = useMemo(() => collectMatchRecords([tournament], players), [tournament, players]);
  const sections = [["BO3", BO3], ["BO5", BO5]].filter(([, entries]) => entries.length);
  if (!sections.length) return <div className="vt-panel vt-cut-sm" style={{ padding: 18, color: "var(--text-dim)", fontSize: 14 }}>Aucune stat saisie dans ce tournoi.</div>;
  return sections.map(([label, entries]) => (
    <div key={label} style={{ marginBottom: 20 }}>
      <div className="vt-label" style={{ marginBottom: 8 }}>Records sur un match · {label}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10 }}>
        {RECORD_FIELDS.map((f) => <RecordCard key={f.key} field={f} entries={entries} />)}
      </div>
    </div>
  ));
}

// ---------- historique des matchs (profil joueur et page équipe) ----------
// Période d'analyse d'une page (chaque page garde la sienne). ids = null : tout l'historique.
// scope : { teamKey?, playerId?, allowLast?, allowRoster?, rosterSince? }
function usePeriod(tournaments, scope = {}) {
  const { view, patchView } = useViewState();
  const period = view.period || ALL_PERIOD;
  const setPeriod = (next) => patchView({ period: next === ALL_PERIOD ? undefined : next });
  const { teamKey = null, playerId = null, allowLast = false, allowRoster = false, rosterSince = "" } = scope;
  const options = useMemo(() => periodOptions(tournaments, { teamKey, playerId, allowLast, allowRoster }), [tournaments, teamKey, playerId, allowLast, allowRoster]);
  // une période qui n'existe plus (tournoi supprimé…) revient à tout l'historique
  const value = options.some((o) => o.value === period) ? period : ALL_PERIOD;
  const ids = useMemo(() => periodMatchIds(tournaments, value, { teamKey, playerId, rosterSince }), [tournaments, value, teamKey, playerId, rosterSince]);
  const scoped = useMemo(() => restrictTournaments(tournaments, ids), [tournaments, ids]);
  const bar = (note) => <PeriodBar value={value} onChange={setPeriod} options={options} count={ids ? ids.size : 0} note={note} />;
  return { period: value, ids, scoped, bar };
}

function PlayerMatchesTab({ playerId, tournaments, teamLogos, matchIds = null }) {
  const rows = useMemo(() => playerMatchHistory(playerId, tournaments).filter((r) => !matchIds || matchIds.has(r.matchId)), [playerId, tournaments, matchIds]);
  return <MatchHistoryTab rows={rows} mode="player" teamLogos={teamLogos} />;
}
function TeamMatchesTab({ teamKey, tournaments, teamLogos, matchIds = null }) {
  const rows = useMemo(() => teamMatchHistory(teamKey, tournaments).filter((r) => !matchIds || matchIds.has(r.matchId)), [teamKey, tournaments, matchIds]);
  return <MatchHistoryTab rows={rows} mode="team" teamLogos={teamLogos} />;
}
// ---------- résultat d'un match : V / N / D, forfait ----------
const RESULT_COLOR = { W: "var(--green)", D: "var(--steel)", L: "var(--red)" };
// forfeit : "walkover" (forfait avant le match) ou "abandon" (en cours de match) ; true = l'un des deux
function ResultMark({ result, forfeit = null, style }) {
  return (
    <span className="vt-mono" title={result ? `${RESULT_WORD[result]}${forfeit ? (forfeit === "abandon" ? " (abandon)" : " (forfait)") : ""}` : "Résultat inconnu"}
      style={{ fontWeight: 700, color: RESULT_COLOR[result] || "var(--text-dim)", whiteSpace: "nowrap", ...style }}>
      {RESULT_LETTER[result] || "—"}
      {forfeit && <span style={{ marginLeft: 4, fontSize: 10, fontWeight: 600, padding: "0 3px", border: "1px solid currentColor", verticalAlign: 1 }}>{forfeit === "abandon" ? "AB" : "FF"}</span>}
    </span>
  );
}
// bilan « 5V-1N-2D » (le nul n'apparaît que s'il y en a)
const recordText = ({ wins = 0, draws = 0, losses = 0 }) => `${wins}V-${draws ? `${draws}N-` : ""}${losses}D`;
// valeur de tri d'un résultat : victoire > nul > défaite, puis différence de maps
const resultSortValue = (r) => (r.result ? { W: 2, D: 1, L: 0 }[r.result] * 100 + r.mapsWon - r.mapsLost : null);

function MatchHistoryTab({ rows, mode, teamLogos }) {
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ tournamentId: "", agent: "", opponentKey: "", result: "" });
  const options = useMemo(() => matchHistoryOptions(rows), [rows]);
  const shown = useMemo(() => filterMatchHistory(rows, filters), [rows, filters]);
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const record = {
    wins: shown.filter((r) => r.result === "W").length,
    draws: shown.filter((r) => r.result === "D").length,
    losses: shown.filter((r) => r.result === "L").length,
  };
  const winRate = winRateOf(record);
  const select = (k, label, list) => (
    <select className="vt-select" aria-label={label} value={filters[k]} onChange={set(k)} style={{ maxWidth: 220 }}>
      <option value="">{label}</option>
      {list}
    </select>
  );
  const resultCell = (r) => (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <ResultMark result={r.result} forfeit={r.forfeit} />
      <span className="vt-mono">{r.forfeit === "walkover" ? "forfait" : `${r.mapsWon}-${r.mapsLost}`}</span>
    </span>
  );
  const opponentCell = (r) => {
    const logo = getLogo(teamLogos, r.opponentName);
    return <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{logo && <img src={logo} className="vt-logo" alt="" style={{ width: 18, height: 18 }} />}{r.opponentName}</span>;
  };
  const common = [
    { key: "seq", label: "Date", title: "Ordre réel des matchs", render: (r) => <span className="vt-mono" style={{ fontSize: 12 }}>{r.date || "—"}</span> },
    { key: "tournamentName", label: "Tournoi", align: "left", defaultDir: "asc", render: (r) => <span style={{ fontSize: 13 }}>{r.tournamentName} <span style={{ color: "var(--text-dim)" }}>· {r.label}</span></span> },
  ];
  const columns = mode === "player" ? [
    ...common,
    { key: "teamName", label: "Équipe", align: "left", defaultDir: "asc", render: (r) => <span style={{ fontSize: 13, color: "var(--text-dim)" }}>{r.teamName}</span> },
    { key: "opponentName", label: "Adversaire", align: "left", defaultDir: "asc", render: opponentCell },
    { key: "result", label: "Résultat", align: "left", value: resultSortValue, render: resultCell },
    { key: "agents", label: "Agents", align: "left", sortable: false, render: (r) => (r.agents.length
      ? <span style={{ display: "inline-flex", gap: 3 }}>{r.agents.map((a) => <AgentFace key={a} agent={a} teamLogos={teamLogos} size={22} />)}</span>
      : <span style={{ color: "var(--text-dim)" }}>—</span>) },
    { key: "rating", label: "Rating", strong: true, format: (v) => v.toFixed(2) },
    { key: "acs", label: "ACS", format: Math.round },
    { key: "kill", label: "K / D / A", title: "Trié par kills", render: (r) => (r.kill === null ? <span style={{ color: "var(--text-dim)" }}>—</span> : `${r.kill} / ${r.death ?? "—"} / ${r.assist ?? "—"}`) },
    { key: "kast", label: "KAST", format: (v) => `${Math.round(v)}%` },
    { key: "eloDelta", label: "Elo", title: "Elo gagné ou perdu sur ce match", format: (v) => signed(v), color: (r) => signColor(r.eloDelta) },
  ] : [
    ...common,
    { key: "opponentName", label: "Adversaire", align: "left", defaultDir: "asc", render: opponentCell },
    { key: "result", label: "Résultat", align: "left", value: resultSortValue, render: resultCell },
    { key: "mapNames", label: "Maps", align: "left", sortable: false, render: (r) => <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{r.mapNames.join(", ") || "—"}</span> },
    { key: "roundDiff", label: "Rounds", title: "Rounds gagnés - perdus (trié par différence)", value: (r) => (r.forfeit === "walkover" ? null : r.roundDiff), render: (r) => (r.forfeit === "walkover" ? <span style={{ color: "var(--text-dim)" }}>—</span> : <span style={{ color: signColor(r.roundDiff) }}>{r.roundsFor}-{r.roundsAgainst}</span>) },
    { key: "eloDelta", label: "Elo", title: "Elo de l'équipe gagné ou perdu sur ce match", format: (v) => signed(v), color: (r) => signColor(r.eloDelta) },
  ];
  if (!rows.length) return <div className="vt-panel vt-cut-sm" style={{ padding: 18, color: "var(--text-dim)", fontSize: 14 }}>Aucun match enregistré dans les tournois.</div>;
  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        {select("tournamentId", "Tous les tournois", options.tournaments.map(([id, name]) => <option key={id} value={id}>{name}</option>))}
        {mode === "player" && options.agents.length > 0 && select("agent", "Tous les agents", options.agents.map((a) => <option key={a} value={a}>{a}</option>))}
        {select("opponentKey", "Tous les adversaires", options.opponents.map(([key, name]) => <option key={key} value={key}>{name}</option>))}
        {select("result", "Victoires et défaites", [<option key="W" value="W">Victoires</option>, ...(options.draws ? [<option key="D" value="D">Matchs nuls</option>] : []), <option key="L" value="L">Défaites</option>])}
        <span style={{ fontSize: 13, color: "var(--text-dim)", marginLeft: "auto" }}>
          {shown.length} match{shown.length > 1 ? "s" : ""}{record.wins + record.draws + record.losses ? ` · ${recordText(record)}${winRate !== null ? ` (${Math.round(winRate * 100)} %)` : ""}` : ""}
        </span>
      </div>
      <DataTable label="Historique des matchs" rows={shown} rowKey={(r) => r.matchId} initialSort={{ key: "seq", dir: "desc" }}
        onRowClick={(r) => navigate({ name: "match", id: r.matchId })} minWidth={mode === "player" ? 1100 : 900}
        empty="Aucun match ne correspond à ces filtres." columns={columns} />
    </div>
  );
}

function RecordCard({ field, entries }) {
  const validEntries = validRecordEntries(entries, field);
  if (validEntries.length === 0) return null;
  const fmt = (v) => round(v, field.decimals) + (field.suffix || "");
  const top = pickBest(validEntries, field);
  const bottom = pickWorst(validEntries, field);
  const showBottom = bottom !== top;

  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
      <div className="vt-label" style={{ marginBottom: 10 }}>{field.label}</div>

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Flame size={14} color="#E8B95E" />
        <span className="vt-display" style={{ fontWeight: 700, fontSize: 14 }}>{top.playerName}</span>
        <span className="vt-mono" style={{ color: "var(--gold)", fontWeight: 700, marginLeft: "auto" }}>{fmt(top[field.key])}</span>
      </div>
      <div style={{ fontSize: 11, color: "var(--text-dim)", marginLeft: 22, marginBottom: showBottom ? 10 : 0 }}>
        {top.tournamentName} · <MatchLink id={top.matchId}>{top.matchLabel}</MatchLink>{top.opponentName ? ` vs ${top.opponentName}` : ""}
      </div>

      {showBottom && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 14 }} />
            <span className="vt-display" style={{ fontWeight: 600, fontSize: 14, color: "var(--text-dim)" }}>{bottom.playerName}</span>
            <span className="vt-mono" style={{ color: "var(--text-dim)", marginLeft: "auto" }}>{fmt(bottom[field.key])}</span>
          </div>
          <div style={{ fontSize: 11, color: "var(--text-dim)", marginLeft: 22 }}>
            {bottom.tournamentName} · <MatchLink id={bottom.matchId}>{bottom.matchLabel}</MatchLink>{bottom.opponentName ? ` vs ${bottom.opponentName}` : ""}
          </div>
        </>
      )}
    </div>
  );
}

function MatchDurationCard({ title, entries }) {
  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
      <div className="vt-label" style={{ marginBottom: 10 }}>{title}</div>
      {entries.length === 0 ? (
        <div style={{ color: "var(--text-dim)", fontSize: 13 }}>Aucun match {title} enregistré.</div>
      ) : (() => {
        const longest = [...entries].sort((a, b) => b.totalRounds - a.totalRounds)[0];
        const shortest = [...entries].sort((a, b) => a.totalRounds - b.totalRounds)[0];
        const showShortest = shortest !== longest;
        return (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Flame size={14} color="#E8B95E" />
              <span className="vt-display" style={{ fontWeight: 700, fontSize: 14 }}>Plus long</span>
              <span className="vt-mono" style={{ color: "var(--gold)", fontWeight: 700, marginLeft: "auto" }}>{longest.totalRounds} rounds</span>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-dim)", marginLeft: 22, marginBottom: showShortest ? 10 : 0 }}>
              {longest.tournamentName} · <MatchLink id={longest.matchId}>{longest.matchLabel}</MatchLink> — {longest.teamAName} vs {longest.teamBName}
            </div>
            {showShortest && (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 14 }} />
                  <span className="vt-display" style={{ fontWeight: 600, fontSize: 14, color: "var(--text-dim)" }}>Plus court</span>
                  <span className="vt-mono" style={{ color: "var(--text-dim)", marginLeft: "auto" }}>{shortest.totalRounds} rounds</span>
                </div>
                <div style={{ fontSize: 11, color: "var(--text-dim)", marginLeft: 22 }}>
                  {shortest.tournamentName} · <MatchLink id={shortest.matchId}>{shortest.matchLabel}</MatchLink> — {shortest.teamAName} vs {shortest.teamBName}
                </div>
              </>
            )}
          </>
        );
      })()}
    </div>
  );
}

function RecordsSection({ title, entries, Card = RecordCard, emptyText = "Aucun match de ce format enregistré pour l'instant." }) {
  return (
    <div style={{ marginBottom: 28 }}>
      <div className="vt-label" style={{ marginBottom: 10 }}>{title}</div>
      {entries.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 18, color: "var(--text-dim)", fontSize: 14 }}>
          {emptyText}
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10 }}>
          {RECORD_FIELDS.map((f) => <Card key={f.key} field={f} entries={entries} />)}
        </div>
      )}
    </div>
  );
}

function PersonalRecordCard({ field, entries }) {
  const validEntries = validRecordEntries(entries, field);
  if (validEntries.length === 0) return null;
  const fmt = (v) => round(v, field.decimals) + (field.suffix || "");
  const best = pickBest(validEntries, field);
  const worst = pickWorst(validEntries, field);
  const showWorst = worst !== best;

  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
      <div className="vt-label" style={{ marginBottom: 10 }}>{field.label}</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ fontSize: 12, color: "var(--green)" }}>Meilleur</span>
        <span className="vt-mono" style={{ color: "var(--green)", fontWeight: 700 }}>{fmt(best[field.key])}</span>
      </div>
      <div style={{ fontSize: 11, color: "var(--text-dim)", marginBottom: showWorst ? 8 : 0 }}>
        {best.tournamentName} · <MatchLink id={best.matchId}>{best.matchLabel}</MatchLink>{best.opponentName ? ` vs ${best.opponentName}` : ""}
      </div>
      {showWorst && (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontSize: 12, color: "var(--red)" }}>Plus faible</span>
            <span className="vt-mono" style={{ color: "var(--red)", fontWeight: 700 }}>{fmt(worst[field.key])}</span>
          </div>
          <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
            {worst.tournamentName} · <MatchLink id={worst.matchId}>{worst.matchLabel}</MatchLink>{worst.opponentName ? ` vs ${worst.opponentName}` : ""}
          </div>
        </>
      )}
    </div>
  );
}

function PlayerRecordsSection({ player, tournaments, players }) {
  const { BO3, BO5 } = useMemo(() => {
    const all = collectMatchRecords(tournaments, players);
    return {
      BO3: all.BO3.filter((e) => e.playerId === player.id),
      BO5: all.BO5.filter((e) => e.playerId === player.id),
    };
  }, [tournaments, players, player.id]);

  return (
    <div>
      <RecordsSection title="BO3" entries={BO3} Card={PersonalRecordCard} emptyText="Aucun match BO3 enregistré pour ce joueur." />
      <RecordsSection title="BO5" entries={BO5} Card={PersonalRecordCard} emptyText="Aucun match BO5 enregistré pour ce joueur." />
    </div>
  );
}

// green/red for a compared player's cell relative to the base player, for a given stat column
function compareColor(baseVal, otherVal, field) {
  const norm = (v) => {
    let n = num(v);
    if (field.suffix === "%" && n !== 0 && Math.abs(n) <= 1) n *= 100;
    return round(n, field.decimals);
  };
  const b = norm(baseVal), o = norm(otherVal);
  if (o === b) return null;
  const better = RANK_ASCENDING.has(field.key) ? o < b : o > b;
  return better ? "var(--green)" : "var(--red)";
}

function ComparePlayersModal({ basePlayer, players, onClose }) {
  const [selected, setSelected] = useState([]);
  const [search, setSearch] = useState("");

  const toggle = (id) => setSelected((ids) => ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  const others = players.filter((p) => p.id !== basePlayer.id && p.name.toLowerCase().includes(search.toLowerCase()));
  const compared = [basePlayer, ...selected.map((id) => players.find((p) => p.id === id)).filter(Boolean)];

  return (
    <ModalShell title={`Comparer — ${basePlayer.name}`} onClose={onClose} wide>
      <input className="vt-input" style={{ width: "100%", marginBottom: 8 }} placeholder="Rechercher un joueur à comparer…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="vt-panel vt-cut-sm vt-scroll" style={{ maxHeight: 160, overflowY: "auto", marginBottom: 16 }}>
        {others.length === 0 && <div style={{ padding: 14, color: "var(--text-dim)", fontSize: 13 }}>Aucun autre joueur.</div>}
        {others.map((p) => (
          <label key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderBottom: "1px solid var(--line)", cursor: "pointer" }}>
            <input type="checkbox" checked={selected.includes(p.id)} onChange={() => toggle(p.id)} />
            <span className="vt-display" style={{ fontSize: 14 }}>{p.name}</span>
            {currentTeam(p) ? <span style={{ fontSize: 12, color: "var(--text-dim)" }}>({currentTeam(p)})</span> : isFreeAgent(p) && <span style={{ fontSize: 12, color: "var(--gold)" }}>(agent libre)</span>}
          </label>
        ))}
      </div>

      {selected.length === 0 ? (
        <div style={{ fontSize: 13, color: "var(--text-dim)" }}>Sélectionne au moins un joueur pour lancer la comparaison.</div>
      ) : (
        <div className="vt-panel vt-cut-sm vt-scroll" style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", minWidth: 160 + compared.length * 110 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--line)" }}>
                <th className="vt-th" style={{ padding: "8px 10px", textAlign: "left" }}>Stat</th>
                {compared.map((p) => (
                  <th key={p.id} className="vt-th" style={{ padding: "8px 10px", textAlign: "right" }}>{p.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {STAT_FIELDS.map((f) => (
                <tr key={f.key} style={{ borderBottom: "1px solid var(--line)" }}>
                  <td style={{ padding: "7px 10px", fontSize: 13, color: "var(--text-dim)", whiteSpace: "nowrap" }}>{f.label}</td>
                  {compared.map((p, i) => {
                    const color = i === 0 ? "var(--text)" : (compareColor(basePlayer.stats[f.key], p.stats[f.key], f) || "var(--text)");
                    return (
                      <td key={p.id} className="vt-mono" style={{ padding: "7px 10px", textAlign: "right", color }}>
                        {fmtStat(p.stats[f.key], f)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Fermer</button>
      </div>
    </ModalShell>
  );
}

// ---------- face-à-face entre deux équipes ----------
function HeadToHeadModal({ teamKey, tournaments, players, organizations, teamLogos, onClose }) {
  const navigate = useNavigate();
  const ranking = useMemo(() => computeTeamElo(tournaments, undefined, organizations, players), [tournaments, organizations, players]);
  const met = useMemo(() => opponentsOf(teamKey, tournaments), [teamKey, tournaments]);
  const entryOf = (key) => ranking.find((r) => r.key === key) || null;
  const base = entryOf(teamKey);
  const byName = (a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" });
  const metTeams = ranking.filter((r) => met.has(r.key)).sort((a, b) => met.get(b.key) - met.get(a.key) || byName(a, b));
  const otherTeams = ranking.filter((r) => r.key !== teamKey && !met.has(r.key)).sort(byName);
  const [opponentKey, setOpponentKey] = useState(metTeams[0]?.key || otherTeams[0]?.key || "");
  const opponent = entryOf(opponentKey);
  const h2h = useMemo(() => buildHeadToHead(teamKey, opponentKey, tournaments), [teamKey, opponentKey, tournaments]);
  if (!base) return null;

  const { record } = h2h;
  const played = record.wins + record.draws + record.losses;
  const chance = opponent ? winChance(base.elo, opponent.elo) : null;
  const playerName = (id) => players.find((p) => p.id === id)?.name || "?";
  const teamHead = (entry, align) => {
    const logo = entry && getLogo(teamLogos, entry.name);
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: align === "right" ? "flex-end" : "flex-start", minWidth: 0, flex: "1 1 0" }}>
        {align !== "right" && logo && <img src={logo} className="vt-logo" alt="" style={{ width: 32, height: 32 }} />}
        <div style={{ minWidth: 0, textAlign: align }}>
          <div className="vt-display" style={{ fontSize: 17, fontWeight: 700, textTransform: "uppercase", overflow: "hidden", textOverflow: "ellipsis" }}>{entry?.name || "—"}</div>
          <div className="vt-mono" style={{ fontSize: 12, color: "var(--text-dim)" }}>{entry ? `${Math.round(entry.elo)} Elo` : ""}</div>
        </div>
        {align === "right" && logo && <img src={logo} className="vt-logo" alt="" style={{ width: 32, height: 32 }} />}
      </div>
    );
  };
  const topPlayers = (list, name) => (
    <div className="vt-panel vt-cut-sm" style={{ padding: 12 }}>
      <div className="vt-label" style={{ marginBottom: 8 }}>{name}</div>
      {list.length === 0 ? <div style={{ fontSize: 13, color: "var(--text-dim)" }}>Aucune stat.</div> : list.map((p) => (
        <div key={p.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "4px 0", fontSize: 13 }}>
          <button type="button" className="vt-link" onClick={() => navigate({ name: "player", id: p.id })}>{playerName(p.id)}</button>
          <span className="vt-mono" style={{ color: "var(--text-dim)" }}><span style={{ color: "var(--text)", fontWeight: 700 }}>{p.rating.toFixed(2)}</span> · {p.matches} match{p.matches > 1 ? "s" : ""}</span>
        </div>
      ))}
    </div>
  );

  return (
    <ModalShell title={`Face-à-face — ${base.name}`} onClose={onClose} wide maxWidth={760}>
      <select className="vt-select" aria-label="Adversaire" value={opponentKey} onChange={(e) => setOpponentKey(e.target.value)} style={{ width: "100%", marginBottom: 16 }}>
        {metTeams.length > 0 && (
          <optgroup label="Déjà affrontées">
            {metTeams.map((r) => <option key={r.key} value={r.key}>{r.name} ({met.get(r.key)} match{met.get(r.key) > 1 ? "s" : ""})</option>)}
          </optgroup>
        )}
        {otherTeams.length > 0 && (
          <optgroup label="Jamais affrontées">
            {otherTeams.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
          </optgroup>
        )}
      </select>

      {!opponent ? (
        <div style={{ fontSize: 13, color: "var(--text-dim)" }}>Aucune autre équipe à comparer.</div>
      ) : (<>
        <div className="vt-panel vt-cut-sm" style={{ padding: 14, marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {teamHead(base, "left")}
            <div style={{ textAlign: "center", flexShrink: 0 }}>
              <div className="vt-mono vt-display" style={{ fontSize: 28, fontWeight: 700, whiteSpace: "nowrap" }}>
                <span style={{ color: record.wins > record.losses ? "var(--green)" : undefined }}>{record.wins}</span>
                <span style={{ color: "var(--text-dim)", margin: "0 6px" }}>-</span>
                <span style={{ color: record.losses > record.wins ? "var(--green)" : undefined }}>{record.losses}</span>
              </div>
              <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                {played ? `${played} match${played > 1 ? "s" : ""}${record.draws ? ` · ${record.draws} nul${record.draws > 1 ? "s" : ""}` : ""}` : "Jamais affrontées"}
              </div>
            </div>
            {teamHead(opponent, "right")}
          </div>
          {played > 0 && (
            <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "4px 14px", marginTop: 10, fontSize: 12, color: "var(--text-dim)" }}>
              <span>Maps <span className="vt-mono" style={{ color: "var(--text)" }}>{record.mapsWon}-{record.mapsLost}</span></span>
              <span>Rounds <span className="vt-mono" style={{ color: "var(--text)" }}>{record.roundsFor}-{record.roundsAgainst}</span></span>
              {record.walkovers > 0 && <span>dont {record.walkovers} forfait{record.walkovers > 1 ? "s" : ""} sans map jouée</span>}
            </div>
          )}
          {chance !== null && (
            <div style={{ marginTop: 12 }}>
              <div style={{ display: "flex", height: 6, overflow: "hidden", background: "var(--panel-raised)" }}>
                <div style={{ width: `${chance * 100}%`, background: "var(--red)" }} />
                <div style={{ flex: 1, background: "var(--steel)" }} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12, marginTop: 4 }}>
                <span className="vt-mono" style={{ whiteSpace: "nowrap" }}>{Math.round(chance * 100)} %</span>
                <span style={{ color: "var(--text-dim)", textAlign: "center", fontSize: 11 }}>chance de victoire estimée aujourd'hui (Elo)</span>
                <span className="vt-mono" style={{ whiteSpace: "nowrap" }}>{100 - Math.round(chance * 100)} %</span>
              </div>
            </div>
          )}
        </div>

        {played > 0 && (<>
          {h2h.maps.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div className="vt-label" style={{ marginBottom: 8 }}>Par map</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
                {h2h.maps.map((mp) => (
                  <div key={mp.map} className="vt-panel vt-cut-sm" style={{ padding: "8px 10px" }}>
                    <div className="vt-display" style={{ fontSize: 14, fontWeight: 600 }}>{mp.map}</div>
                    <div className="vt-mono" style={{ fontSize: 13 }}>
                      <span style={{ color: mp.wins > mp.losses ? "var(--green)" : mp.wins < mp.losses ? "var(--red)" : undefined }}>{mp.wins}-{mp.losses}</span>
                      <span style={{ color: "var(--text-dim)", fontSize: 11 }}> · {mp.played} jouée{mp.played > 1 ? "s" : ""}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="vt-label" style={{ marginBottom: 8 }}>Meilleurs joueurs sur ces matchs</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 8, marginBottom: 14 }}>
            {topPlayers(h2h.players.A, base.name)}
            {topPlayers(h2h.players.B, opponent.name)}
          </div>

          <div className="vt-label" style={{ marginBottom: 8 }}>Matchs</div>
          <div className="vt-panel vt-cut-sm">
            {h2h.matches.map((m, i) => (
              <button key={m.matchId} type="button" className="vt-row" onClick={() => navigate({ name: "match", id: m.matchId })}
                style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "9px 12px", background: "none", border: "none", borderBottom: i < h2h.matches.length - 1 ? "1px solid var(--line)" : "none", color: "inherit", textAlign: "left", cursor: "pointer", font: "inherit" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 70 }}>
                  <ResultMark result={m.result} forfeit={m.forfeit} />
                  <span className="vt-mono">{m.forfeit === "walkover" ? "" : `${m.mapsWon}-${m.mapsLost}`}</span>
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ fontSize: 13 }}>{m.tournamentName}{m.label ? <span style={{ color: "var(--text-dim)" }}> · {m.label}</span> : null}</span>
                  {m.maps.length > 0 && (
                    <span style={{ display: "block", fontSize: 11, color: "var(--text-dim)" }}>
                      {m.maps.map((mp) => `${mp.map || "?"} ${mp.for}-${mp.against}`).join(" · ")}
                    </span>
                  )}
                </span>
                <span className="vt-mono" style={{ fontSize: 12, color: "var(--text-dim)", flexShrink: 0 }}>{m.date || "—"}</span>
              </button>
            ))}
          </div>
        </>)}
      </>)}
    </ModalShell>
  );
}

function RankedCountList({ title, rows, countKey, unit }) {
  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
      <div className="vt-label" style={{ marginBottom: 10 }}>{title}</div>
      {rows.length === 0 ? (
        <div style={{ color: "var(--text-dim)", fontSize: 13 }}>Aucune donnée pour l'instant.</div>
      ) : rows.map((p, i) => (
        <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0", borderBottom: i < rows.length - 1 ? "1px solid var(--line)" : "none" }}>
          <span className="vt-display" style={{ fontSize: 13 }}>{i + 1}. {p.name}</span>
          <span className="vt-mono" style={{ fontSize: 13, color: "var(--gold)" }}>{p[countKey]} {unit}</span>
        </div>
      ))}
    </div>
  );
}

function RecordsView({ tournaments, players, organizations = [], filters, onFiltersChange }) {
  const scopedTournaments = useMemo(() => filterTournamentScope(tournaments, filters, false), [tournaments, filters]);
  const eligibleIds = useMemo(() => eligiblePlayerIdsForFilters(scopedTournaments, filters), [scopedTournaments, filters]);
  const recordTournaments = useMemo(() => trimTournamentStatsForFilters(scopedTournaments, filters, eligibleIds), [scopedTournaments, filters, eligibleIds]);
  const { BO3, BO5 } = useMemo(() => collectMatchRecords(recordTournaments, players), [recordTournaments, players]);
  const durations = useMemo(() => collectMatchDurationRecords(scopedTournaments), [scopedTournaments]);
  const mvpMjCounts = useMemo(() => computeMvpMjCounts(scopedTournaments), [scopedTournaments]);

  const topMvp = players.filter((p) => eligibleIds.has(p.id) && (mvpMjCounts[p.id]?.mvp || 0) > 0)
    .sort((a, b) => (mvpMjCounts[b.id]?.mvp || 0) - (mvpMjCounts[a.id]?.mvp || 0)).slice(0, 10)
    .map((p) => ({ id: p.id, name: p.name, mvp: mvpMjCounts[p.id]?.mvp || 0 }));
  const topMj = players.filter((p) => eligibleIds.has(p.id) && (mvpMjCounts[p.id]?.mj || 0) > 0)
    .sort((a, b) => (mvpMjCounts[b.id]?.mj || 0) - (mvpMjCounts[a.id]?.mj || 0)).slice(0, 10)
    .map((p) => ({ id: p.id, name: p.name, mj: mvpMjCounts[p.id]?.mj || 0 }));

  return (
    <div>
      <DataFiltersPanel filters={filters} onChange={onFiltersChange} tournaments={tournaments} organizations={organizations} />
      <InfoTip label="Comment sont choisis les records ?" style={{ marginBottom: 20 }}>
        Meilleure et plus faible performance d'un joueur sur un seul match, tous tournois confondus.
        Le format (BO3/BO5) est déterminé par le nombre de maps gagnées par l'équipe qui l'emporte.
      </InfoTip>
      <RecordsSection title="BO3" entries={BO3} />
      <RecordsSection title="BO5" entries={BO5} />

      <div className="vt-label" style={{ marginBottom: 10 }}>Durée des matchs</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10, marginBottom: 28 }}>
        <MatchDurationCard title="BO3" entries={durations.BO3} />
        <MatchDurationCard title="BO5" entries={durations.BO5} />
      </div>

      <div className="vt-label" style={{ marginBottom: 4 }}>MVP & MJ</div>
      <InfoTip label="Qui est MVP / MJ ?" style={{ marginBottom: 10 }}>
        Sur chaque match, le meilleur rating toutes équipes confondues est le MVP ; le meilleur
        rating de l'équipe adverse au MVP est nommé MJ. Comptés sur tous les matchs enregistrés,
        ajoutés aux statistiques carrière ou non.
      </InfoTip>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10 }}>
        <RankedCountList title="Plus de MVP" rows={topMvp} countKey="mvp" unit="MVP" />
        <RankedCountList title="Plus de MJ" rows={topMj} countKey="mj" unit="MJ" />
      </div>
    </div>
  );
}

function TeamsLeaderboard({ tournaments, players = [], organizations = [], teamLogos, hiddenTeams, onToggleHidden, onOpenTeam }) {
  const canEdit = useCanEdit();
  const ranking = useMemo(() => computeTeamElo(tournaments, undefined, organizations, players), [tournaments, organizations, players]);
  const playerNames = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  const hiddenSet = new Set(hiddenTeams);
  const visible = ranking.filter((t) => !hiddenSet.has(t.name.trim().toLowerCase()));
  const eloMin = Math.min(...visible.map((t) => t.elo));
  const eloMax = Math.max(...visible.map((t) => t.elo));
  const hidden = ranking.filter((t) => hiddenSet.has(t.name.trim().toLowerCase()));

  if (ranking.length === 0) {
    return (
      <div className="vt-panel vt-cut" style={{ padding: 48, textAlign: "center", color: "var(--text-dim)" }}>
        <Shield size={28} style={{ marginBottom: 10, opacity: 0.6 }} />
        <div className="vt-display" style={{ fontSize: 20, color: "var(--text)", marginBottom: 6 }}>Aucune équipe classée pour l'instant</div>
        <div style={{ fontSize: 14 }}>Ajoute des matchs dans tes tournois pour faire vivre ce classement.</div>
      </div>
    );
  }

  return (
    <div>
      <InfoTip label="Comment fonctionne l'Elo ?" style={{ marginBottom: 16 }}>
        L'Elo appartient aux joueurs : celui d'une équipe est la moyenne de ses 5 joueurs principaux
        (ceux qui ont le plus joué lors de son dernier tournoi). Il suit donc le roster : un joueur
        qui change d'équipe emporte son Elo avec lui. Recalculé sur tous les matchs enregistrés,
        dans l'ordre chronologique ; battre un favori rapporte gros, un remplaçant gagne selon ses
        maps jouées, et gagner un tournoi donne un bonus à chaque joueur du roster vainqueur.
      </InfoTip>
      <div className="vt-panel vt-cut" style={{ padding: 4, marginBottom: hidden.length > 0 ? 16 : 0 }}>
        {visible.map((team, i) => {
          const rank = i + 1;
          const medal = rank === 1 ? "vt-medal-1" : rank === 2 ? "vt-medal-2" : rank === 3 ? "vt-medal-3" : "";
          const logo = getLogo(teamLogos, team.name);
          const pct = eloBarPercent(team.elo, eloMin, eloMax);
          const last = team.history[team.history.length - 1];
          return (
            <div
              key={team.key} className="vt-row"
              style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderBottom: i < visible.length - 1 ? "1px solid var(--line)" : "none", cursor: "pointer" }}
              onClick={() => onOpenTeam(team.key)}
            >
              <div className={"vt-display vt-mono " + medal} style={{ fontSize: 18, fontWeight: 700, width: 26, flexShrink: 0 }}>{rank}</div>
              {logo && <img src={logo} className="vt-logo" alt="" />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="vt-display" style={{ fontWeight: 600, fontSize: 15 }}>{team.name}</div>
                {team.roster.length > 0 && (
                  <div style={{ fontSize: 11, color: "var(--text-dim)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {team.roster.map((r) => playerNames.get(r.id) || "?").join(" · ")}
                  </div>
                )}
                <div style={{ height: 4, background: "var(--panel-raised)", marginTop: 5, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${pct}%`, background: "var(--red)" }} />
                </div>
              </div>
              {last && (
                <span className="vt-mono" style={{ fontSize: 12, fontWeight: 700, color: last.delta >= 0 ? "var(--green)" : "var(--red)", flexShrink: 0, minWidth: 42, textAlign: "right" }}>
                  {last.delta >= 0 ? "+" : ""}{Math.round(last.delta)}
                </span>
              )}
              <div className="vt-mono vt-display" style={{ fontWeight: 700, fontSize: 18, flexShrink: 0 }}>{Math.round(team.elo)}</div>
{canEdit && (              <button
                className="vt-btn vt-cut-sm" style={{ padding: "5px 8px", flexShrink: 0 }}
                title="Retirer du classement (org dissoute)"
                onClick={(e) => { e.stopPropagation(); onToggleHidden(team.name); }}
              >
                <X size={12} />
              </button>)}
            </div>
          );
        })}
      </div>

      {hidden.length > 0 && (
        <>
          <div className="vt-label" style={{ marginBottom: 8 }}>Équipes retirées ({hidden.length})</div>
          <div className="vt-panel vt-cut" style={{ padding: 4 }}>
            {hidden.map((team, i) => (
              <div key={team.key} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", opacity: 0.6, borderBottom: i < hidden.length - 1 ? "1px solid var(--line)" : "none" }}>
                <div style={{ flex: 1 }} className="vt-display">{team.name}</div>
                <div className="vt-mono">{Math.round(team.elo)}</div>
{canEdit && (                <button className="vt-btn vt-cut-sm" style={{ padding: "5px 9px", fontSize: 11 }} onClick={() => onToggleHidden(team.name)}>
                  Réintégrer
                </button>)}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ---------- page Match ----------
// stat d'un match : « — » si elle n'a pas été saisie (jamais un faux 0)
const sv = (v, format = (x) => x) => (hasStatValue(v) ? format(num(v)) : "—");

function MatchPage({ matchId, tournaments, players, teamLogos, onBack, onEdit, onOpenPlayer, onOpenTeam }) {
  const canEdit = useCanEdit();
  const data = useMemo(() => buildMatchPage(matchId, tournaments), [matchId, tournaments]);
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
  if (!data) {
    return (
      <div>
        <BackButton fallbackLabel="Tournois" onFallback={() => onBack(null)} style={{ marginBottom: 16 }} />
        <div className="vt-panel vt-cut-sm" style={{ padding: 20, color: "var(--text-dim)" }}>Match introuvable.</div>
      </div>
    );
  }
  const { tournament, match, teamA, teamB, winnerId, outcome, mapsA, mapsB, eloA, eloB, maps, veto, rowsA, rowsB, unknownPlayers } = data;
  const quitter = outcome === "walkover" || outcome === "abandon" ? (winnerId === teamA?.id ? teamB : teamA) : null;
  const teamBlock = (team, side) => {
    const logo = team ? getLogo(teamLogos, team.name) : null;
    const won = team && winnerId === team.id;
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexDirection: side === "A" ? "row" : "row-reverse", minWidth: 0, flex: 1, justifyContent: "flex-start" }}>
        {logo ? <img src={logo} className="vt-logo-lg" alt="" /> : null}
        <div style={{ textAlign: side === "A" ? "left" : "right", minWidth: 0 }}>
          <button type="button" className="vt-link vt-display" style={{ fontSize: 24, fontWeight: 700, textDecoration: "none", color: won ? "var(--text)" : "var(--text-dim)" }}
            onClick={() => team && onOpenTeam(team)}>{team?.name || "?"}</button>
          {won && <div className="vt-label" style={{ color: "var(--gold)" }}><Crown size={10} style={{ display: "inline", marginRight: 3 }} />{outcome === "walkover" ? "Vainqueur par forfait" : "Vainqueur"}</div>}
          {team && quitter?.id === team.id && <div className="vt-label" style={{ color: "var(--red)" }}>{outcome === "walkover" ? "Forfait" : "Abandon"}</div>}
        </div>
      </div>
    );
  };
  const eloLine = (e) => (e ? `${Math.round(e.before)} Elo · ${Math.round(e.expected * 100)} % de chances · ${e.delta >= 0 ? "+" : ""}${Math.round(e.delta)}` : "—");
  const lineupCol = (ids, agents, igl) => (ids || []).map((id) => (
    <div key={id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "3px 0" }}>
      {agents[id] ? <AgentFace agent={canonicalAgent(agents[id])} teamLogos={teamLogos} size={24} /> : <span style={{ width: 24 }} />}
      <button type="button" className="vt-link" style={{ textDecoration: "none" }} onClick={() => onOpenPlayer(id)}>{nameOf(id)}</button>
      {igl === id && <IglBadge title="IGL de ce match" />}
    </div>
  ));
  const statsTable = (team, rows) => (
    <div style={{ marginBottom: 18 }}>
      <div className="vt-label" style={{ marginBottom: 6 }}>{team?.name || "?"}</div>
      <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 980 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--line)" }}>
              {["Joueur", "Agents", "Maps", "Rating", "ACS", "K / D / A", "KAST", "FK / FD", "Clutch", "Elo"].map((h, i) => (
                <th key={h} className="vt-th" style={{ padding: "8px 10px", textAlign: i < 2 ? "left" : "right", cursor: "default" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const st = r.stats || {};
              return (
                <tr key={r.id} className="vt-row" style={{ borderBottom: "1px solid var(--line)", cursor: "pointer" }} onClick={() => onOpenPlayer(r.id)}>
                  <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>
                    <span className="vt-display" style={{ fontWeight: 600 }}>{nameOf(r.id)}</span>
                    {r.mvp && <span className="vt-label" style={{ marginLeft: 6, color: "var(--gold)" }}>MVP</span>}
                    {r.mj && <span className="vt-label" style={{ marginLeft: 6, color: "var(--steel)" }}>MJ</span>}
                    {r.igl && <IglBadge title="IGL de ce match" />}
                  </td>
                  <td style={{ padding: "6px 10px" }}><div style={{ display: "flex", gap: 3 }}>{r.agents.map((a) => <AgentFace key={a} agent={a} teamLogos={teamLogos} size={26} />)}</div></td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right" }}>{r.maps}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700 }}>{sv(st.rating, (v) => v.toFixed(2))}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right" }}>{sv(st.acs, Math.round)}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right", whiteSpace: "nowrap" }}>{sv(st.kill)} / {sv(st.death)} / {sv(st.assist)}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right" }}>{hasStatValue(st.kast) ? `${Math.round(normPct(st.kast))}%` : "—"}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right" }}>{sv(st.fk)} / {sv(st.fd)}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right" }}>{sv(st.clutch)}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right", whiteSpace: "nowrap" }}>
                    {r.elo ? (
                      <span title={r.elo.participation < 1 ? `participation ×${r.elo.participation.toFixed(2)}` : undefined}>
                        <span style={{ color: "var(--text-dim)" }}>{Math.round(r.elo.before)} → </span>{Math.round(r.elo.after)}
                        <span style={{ marginLeft: 6, fontWeight: 700, color: r.elo.delta >= 0 ? "var(--green)" : "var(--red)" }}>{r.elo.delta >= 0 ? "+" : ""}{Math.round(r.elo.delta)}</span>
                      </span>
                    ) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
  const pickLabel = (p) => (p === "A" ? `Pick ${teamA?.name || "A"}` : p === "B" ? `Pick ${teamB?.name || "B"}` : p === "decider" ? "Decider" : "");

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <BackButton fallbackLabel={tournament.name} onFallback={() => onBack(tournament.id)} />
        {canEdit && <button className="vt-btn vt-cut-sm" onClick={() => onEdit(tournament, match)}><Pencil size={14} /> Modifier le match</button>}
      </div>

      <div className="vt-panel vt-cut" style={{ padding: "20px 22px", marginBottom: 20 }}>
        <div style={{ textAlign: "center", fontSize: 12, color: "var(--text-dim)", marginBottom: 12 }}>
          {match.label} · {tournament.name}{tournament.date ? ` · ${tournament.date}` : ""}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          {teamBlock(teamA, "A")}
          <div style={{ textAlign: "center" }}>
            <div className="vt-mono vt-display" style={{ fontSize: 40, fontWeight: 700, whiteSpace: "nowrap" }}>
              {outcome === "walkover" ? <span style={{ color: "var(--text-dim)" }}>FF</span> : <>
                <span style={{ color: winnerId === teamA?.id ? "var(--text)" : "var(--text-dim)" }}>{mapsA}</span>
                <span style={{ color: "var(--text-dim)", margin: "0 10px" }}>—</span>
                <span style={{ color: winnerId === teamB?.id ? "var(--text)" : "var(--text-dim)" }}>{mapsB}</span>
              </>}
            </div>
            {outcome === "draw" && <div className="vt-label" style={{ color: "var(--steel)" }}>Match nul</div>}
          </div>
          {teamBlock(teamB, "B")}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginTop: 12, fontSize: 12, color: "var(--text-dim)", flexWrap: "wrap" }}>
          {outcome === "walkover" ? <span>Elo avant le match : {eloA ? Math.round(eloA.before) : "—"} · sans effet sur l'Elo</span> : <span>Avant le match : {eloLine(eloA)}</span>}
          {outcome === "walkover" ? <span>{eloB ? Math.round(eloB.before) : "—"}</span> : <span>{eloLine(eloB)}</span>}
        </div>
        {quitter && (
          <div role="note" style={{ marginTop: 12, textAlign: "center", fontSize: 13, color: "var(--text-dim)" }}>
            {outcome === "walkover"
              ? <>{quitter.name} a déclaré forfait : aucune map jouée, le match compte dans les bilans mais pas dans l'Elo.</>
              : <>{quitter.name} a abandonné en cours de match : les maps jouées comptent normalement, la victoire revient à l'autre équipe.</>}
          </div>
        )}
      </div>

      {unknownPlayers.length > 0 && (
        <div className="vt-panel vt-cut-sm" style={{ padding: 12, marginBottom: 16, border: "1px solid var(--red)", color: "var(--red)", fontSize: 13 }}>
          Équipe inconnue : {unknownPlayers.map(nameOf).join(", ")} — stats ignorées dans les calculs.
        </div>
      )}

      <div className="vt-label" style={{ marginBottom: 8 }}>Maps</div>
      {maps.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Aucun score de map saisi.</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 10, marginBottom: 22 }}>
          {maps.map((m) => (
            <div key={m.index} className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 8 }}>
                <span className="vt-display" style={{ fontWeight: 700, fontSize: 16 }}>
                  Map {m.index + 1}{m.name && <> · <MapNameLink name={m.name} /></>}
                </span>
                <span className="vt-mono" style={{ fontWeight: 700 }}>
                  <span style={{ color: m.a > m.b ? "var(--green)" : "var(--text-dim)" }}>{m.a}</span> – <span style={{ color: m.b > m.a ? "var(--green)" : "var(--text-dim)" }}>{m.b}</span>
                </span>
              </div>
              {m.pick && <div className="vt-label" style={{ marginBottom: 8 }}>{pickLabel(m.pick)}</div>}
              {(m.lineupA || m.lineupB) ? (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, fontSize: 13 }}>
                  <div>{lineupCol(m.lineupA, m.agents, data.igl.A)}</div>
                  <div>{lineupCol(m.lineupB, m.agents, data.igl.B)}</div>
                </div>
              ) : <div style={{ fontSize: 12, color: "var(--text-dim)" }}>Compo non saisie.</div>}
            </div>
          ))}
        </div>
      )}

      {(veto.bans.length > 0 || veto.picks.some((p) => p.by === "decider" && !p.played)) && (
        <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 22 }}>
          <span className="vt-label" style={{ marginRight: 8 }}>Veto</span>
          {veto.bans.map((b, i) => <span key={i} style={{ marginRight: 12 }}>Ban {b.side === "A" ? teamA?.name : teamB?.name} : <strong style={{ color: "var(--text)" }}>{b.map}</strong></span>)}
          {veto.picks.filter((p) => p.by === "decider" && !p.played).map((p) => <span key={p.map}>Decider non jouée : <strong style={{ color: "var(--text)" }}>{p.map}</strong></span>)}
        </div>
      )}

      <div className="vt-label" style={{ marginBottom: 8 }}>Statistiques</div>
      {rowsA.length + rowsB.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14 }}>Aucune stat de joueur saisie.</div>
      ) : (
        <>
          {statsTable(teamA, rowsA)}
          {statsTable(teamB, rowsB)}
        </>
      )}
    </div>
  );
}

function MapNameLink({ name }) {
  const navigate = useNavigate();
  return <button type="button" className="vt-link" onClick={() => navigate({ name: "map", map: name })}>{name}</button>;
}

// ---------- classement Elo historique ----------
function EloHistoryView({ tournaments, players, onBack, onOpenPlayer, onOpenTeam }) {
  const options = useMemo(() => eloSnapshotOptions(tournaments), [tournaments]);
  const [tournamentId, setTournamentId] = useState(() => options.tournaments[0]?.tournamentId || "");
  const [minMatches, setMinMatches] = useState("3");
  const [limit, setLimit] = useState(50);
  const selected = options.tournaments.some((s) => s.tournamentId === tournamentId) ? tournamentId : options.tournaments[0]?.tournamentId;
  const ranking = useMemo(
    () => (selected ? historicalRanking(tournaments, selected, { minMatches: Math.max(0, num(minMatches)) }) : null),
    [tournaments, selected, minMatches],
  );
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const seasonLabel = new Map(options.seasons.map((s) => [s.tournamentId, s.ongoing ? `Saison ${s.year} (en cours)` : `Fin de saison ${s.year}`]));
  const delta = (v) => (Math.round(v) === 0 ? <span style={{ color: "var(--text-dim)" }}>=</span>
    : <span style={{ color: v > 0 ? "var(--green)" : "var(--red)" }}>{v > 0 ? "+" : ""}{Math.round(v)}</span>);
  return (
    <div>
      <BackButton fallbackLabel="Classement" onFallback={onBack} style={{ marginBottom: 16 }} />
      <h1 className="vt-display" style={{ fontSize: 28, fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Classement historique</h1>
      <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 16 }}>
        L'Elo de chaque joueur tel qu'il était à la fin d'un tournoi ou d'une saison. Tous les matchs sont rejoués dans l'ordre de leurs dates.
      </div>
      {!ranking ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 18, color: "var(--text-dim)" }}>Aucun tournoi pour l'instant.</div>
      ) : (<>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginBottom: 14, alignItems: "end" }}>
          <Field label="Classement à la fin de">
            <select className="vt-select" style={{ width: "100%" }} value={selected} onChange={(e) => { setTournamentId(e.target.value); setLimit(50); }}>
              {options.seasons.length > 0 && (
                <optgroup label="Fin de saison">
                  {options.seasons.map((s) => <option key={"y" + s.year} value={s.tournamentId}>Saison {s.year}{s.ongoing ? " (en cours)" : ""}</option>)}
                </optgroup>
              )}
              <optgroup label="Fin d'un tournoi">
                {options.tournaments.map((s) => <option key={s.tournamentId} value={s.tournamentId}>{s.tournamentName}{s.date ? ` (${s.date})` : ""}</option>)}
              </optgroup>
            </select>
          </Field>
          <Field label="Matchs joués minimum">
            <input type="number" min="0" className="vt-input vt-mono" style={{ width: "100%" }} value={minMatches} onChange={(e) => setMinMatches(e.target.value)} />
          </Field>
        </div>
        <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 10 }}>
          {seasonLabel.has(selected) && <strong style={{ color: "var(--gold)" }}>{seasonLabel.get(selected)} · </strong>}
          Après {ranking.snapshot.tournamentName}{ranking.snapshot.date ? ` (${ranking.snapshot.date})` : ""} · {ranking.rows.length} joueurs classés
          {ranking.previous && <> · variations depuis {ranking.previous.tournamentName}</>}
        </div>
        <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--line)" }}>
                {[["#", "left"], ["", "left"], ["Joueur", "left"], ["Équipe", "left"], ["Elo", "right"], ["Variation", "right"], ["Meilleur Elo", "right"], ["Matchs", "right"]].map(([h, align], i) => (
                  <th key={i} className="vt-th" style={{ padding: "10px 12px", textAlign: align }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ranking.rows.slice(0, limit).map((r) => {
                const p = byId.get(r.id);
                return (
                  <tr key={r.id} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td className="vt-mono" style={{ padding: "8px 12px", width: 40 }}>{r.rank}</td>
                    <td className="vt-mono" style={{ padding: "8px 4px", width: 46, fontSize: 11 }}>
                      {r.isNew || r.rankChange === null ? <span style={{ color: "var(--steel)" }}>NEW</span>
                        : r.rankChange > 0 ? <span style={{ color: "var(--green)" }}>▲{r.rankChange}</span>
                        : r.rankChange < 0 ? <span style={{ color: "var(--red)" }}>▼{-r.rankChange}</span>
                        : <span style={{ color: "var(--text-dim)" }}>=</span>}
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      <button type="button" className="vt-link" style={{ display: "inline-flex", alignItems: "center", gap: 6 }} onClick={() => onOpenPlayer(r.id)}>
                        <CountryFlag code={p?.nationality} /> {p?.name || "?"}
                      </button>
                    </td>
                    <td style={{ padding: "8px 12px", fontSize: 13 }}>
                      {r.orgKey ? <button type="button" className="vt-link" onClick={() => onOpenTeam(r.orgKey)}>{r.teamName}</button> : r.teamName || "—"}
                    </td>
                    <td className="vt-mono" style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700 }}>{Math.round(r.elo)}</td>
                    <td className="vt-mono" style={{ padding: "8px 12px", textAlign: "right" }}>{delta(r.delta)}</td>
                    <td className="vt-mono" style={{ padding: "8px 12px", textAlign: "right", color: r.peak > r.elo + 0.5 ? "var(--text-dim)" : "var(--gold)" }} title={r.peak > r.elo + 0.5 ? "" : "Au plus haut à cette date"}>{Math.round(r.peak)}</td>
                    <td className="vt-mono" style={{ padding: "8px 12px", textAlign: "right", color: "var(--text-dim)" }}>{r.matches}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {ranking.rows.length > limit && (
          <button className="vt-btn vt-cut-sm" style={{ marginTop: 10 }} onClick={() => setLimit((n) => n + 100)}>Afficher plus ({ranking.rows.length - limit} restants)</button>
        )}
      </>)}
    </div>
  );
}

// ---------- qualité des données ----------
function DataQualityView({ tournaments, tournamentId = "", onSelectTournament, onBack, onFix }) {
  const selected = tournaments.find((t) => t.id === tournamentId) || null;
  const scope = useMemo(() => (selected ? [selected] : tournaments), [selected, tournaments]);
  const q = useMemo(() => computeDataQuality(scope), [scope]);
  // complétude de chaque tournoi : moyenne des taux de couverture, et matchs à reprendre
  const perTournament = useMemo(() => tournaments.filter((t) => t.matches.length).map((t) => {
    const tq = computeDataQuality([t]);
    return { id: t.id, name: t.name, date: t.date, matches: t.matches.length, value: averageCoverage(tq), toFix: new Set(tq.issues.map((i) => i.matchId)).size };
  }).sort((a, b) => (a.value ?? -1) - (b.value ?? -1) || b.toFix - a.toFix), [tournaments]);
  const [openKind, setOpenKind] = useState(null);
  const navigate = useNavigate();
  const canEdit = useCanEdit();
  // matchs du tournoi choisi à reprendre, dans l'ordre du tournoi, avec tous leurs problèmes
  const toFix = useMemo(() => matchesToFix(selected), [selected]);
  const groupsOf = (labels) => Object.entries(labels)
    .map(([kind, label]) => ({ kind, label, items: q.issues.filter((i) => i.kind === kind) }))
    .filter((g) => g.items.length);
  const coherence = groupsOf(COHERENCE_LABELS);
  const groups = groupsOf(ISSUE_LABELS);
  const colorOf = (v) => (v === null ? "var(--text-dim)" : v >= 0.9 ? "var(--green)" : v >= 0.6 ? "var(--gold)" : "var(--red)");
  const issueGroup = (g, color) => (
    <div key={g.kind} className="vt-panel vt-cut-sm" style={{ marginBottom: 8 }}>
      <button type="button" onClick={() => setOpenKind(openKind === g.kind ? null : g.kind)} aria-expanded={openKind === g.kind}
        style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", background: "none", border: "none", color: "var(--text)", cursor: "pointer", fontSize: 14 }}>
        <span>{g.label}</span>
        <span className="vt-mono" style={{ fontWeight: 700, color }}>{g.items.length}{openKind === g.kind ? " ▴" : " ▾"}</span>
      </button>
      {openKind === g.kind && (
        <div style={{ borderTop: "1px solid var(--line)", padding: "4px 14px 10px" }}>
          {g.items.map((i) => (
            <div key={i.kind + i.matchId} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--line)", fontSize: 13, flexWrap: "wrap" }}>
              <span><MatchLink id={i.matchId}>{i.teams} · {i.label}</MatchLink> <span style={{ color: "var(--text-dim)" }}>— {i.tournamentName}{i.date ? ` (${i.date})` : ""}</span></span>
              <span style={{ color: "var(--text-dim)" }}>{i.detail}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <div>
      <BackButton fallbackLabel="Tournois" onFallback={onBack} style={{ marginBottom: 16 }} />
      <h1 className="vt-display" style={{ fontSize: 28, fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Qualité des données</h1>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", margin: "10px 0" }}>
        <label className="vt-label" htmlFor="vt-quality-scope">Tournoi</label>
        <select id="vt-quality-scope" className="vt-input" style={{ maxWidth: 320 }} value={selected?.id || ""} onChange={(e) => { setOpenKind(null); onSelectTournament(e.target.value); }}>
          <option value="">Tous les tournois</option>
          {tournaments.filter((t) => t.matches.length).map((t) => <option key={t.id} value={t.id}>{t.name}{t.date ? ` (${t.date})` : ""}</option>)}
        </select>
        {selected && <button className="vt-btn vt-cut-sm" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => navigate({ name: "tournament", id: selected.id })}>Ouvrir le tournoi</button>}
      </div>
      <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 18 }}>
        {q.totals.matches} matchs · {q.totals.maps} maps jouées · {q.totals.aligned} joueurs alignés. Plus les matchs sont complets
        et cohérents, plus l'Elo, les rôles, les agents, l'IGL et les records sont fiables.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 10, marginBottom: 24 }}>
        {q.coverage.map((c) => (
          <div key={c.key} className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
            <div className="vt-label" style={{ marginBottom: 6 }}>{c.label}</div>
            <div className="vt-mono vt-display" style={{ fontSize: 26, fontWeight: 700, color: colorOf(c.value) }}>{c.value === null ? "—" : `${Math.round(c.value * 100)} %`}</div>
            <div style={{ height: 4, background: "var(--panel-raised)", margin: "6px 0" }}><div style={{ height: "100%", width: `${Math.round((c.value || 0) * 100)}%`, background: colorOf(c.value) }} /></div>
            <div style={{ fontSize: 11, color: "var(--text-dim)" }}>{c.count}</div>
          </div>
        ))}
      </div>
      {!selected && perTournament.length > 1 && (<>
        <div className="vt-label" style={{ marginBottom: 8 }}>Par tournoi</div>
        <div className="vt-panel vt-cut-sm" style={{ marginBottom: 24 }}>
          {perTournament.map((t, i) => (
            <button key={t.id} type="button" className="vt-row" onClick={() => onSelectTournament(t.id)}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", background: "none", border: "none", borderBottom: i < perTournament.length - 1 ? "1px solid var(--line)" : "none", color: "var(--text)", cursor: "pointer", textAlign: "left", fontSize: 14 }}>
              <span style={{ flex: 1, minWidth: 0 }}>{t.name} <span style={{ color: "var(--text-dim)", fontSize: 12 }}>{t.date}</span></span>
              <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{t.toFix ? `${t.toFix}/${t.matches} à reprendre` : "complet"}</span>
              <span style={{ width: 70, height: 4, background: "var(--panel-raised)", flexShrink: 0 }}><span style={{ display: "block", height: "100%", width: `${Math.round((t.value || 0) * 100)}%`, background: coverageColor(t.value) }} /></span>
              <span className="vt-mono" style={{ width: 48, textAlign: "right", fontWeight: 700, color: coverageColor(t.value) }}>{t.value === null ? "—" : `${Math.round(t.value * 100)} %`}</span>
            </button>
          ))}
        </div>
      </>)}
      {selected && (<>
        <div className="vt-label" style={{ marginBottom: 8 }}>Matchs à reprendre ({toFix.length})</div>
        {toFix.length === 0 ? (
          <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--green)", fontSize: 14, marginBottom: 20 }}>Tous les matchs de ce tournoi sont complets et cohérents.</div>
        ) : (
          <div className="vt-panel vt-cut-sm" style={{ marginBottom: 24 }}>
            {toFix.map((m, i) => (
              <div key={m.matchId} style={{ padding: "10px 14px", borderBottom: i < toFix.length - 1 ? "1px solid var(--line)" : "none" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, marginBottom: 4 }}>
                  <span style={{ flex: 1, minWidth: 0 }}><span className="vt-mono" style={{ color: "var(--text-dim)", marginRight: 6 }}>{i + 1}.</span><MatchLink id={m.matchId}>{m.teams} · {m.label}</MatchLink></span>
                  {canEdit && onFix && <button className="vt-btn vt-cut-sm" style={{ padding: "4px 10px", fontSize: 12, flexShrink: 0 }} onClick={() => onFix(selected.id, m.matchId)}><Pencil size={12} /> Corriger</button>}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {m.problems.map((pb, k) => (
                    <span key={k} title={pb.label} style={{ fontSize: 11, padding: "2px 7px", border: `1px solid ${pb.coherence ? "var(--red)" : "var(--gold)"}`, color: pb.coherence ? "var(--red)" : "var(--gold)" }}>{pb.detail ? pb.detail.charAt(0).toUpperCase() + pb.detail.slice(1) : pb.label}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </>)}
      <div className="vt-label" style={{ marginBottom: 8 }}>Incohérences</div>
      {coherence.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--green)", fontSize: 14, marginBottom: 20 }}>Aucune incohérence détectée.</div>
      ) : <div style={{ marginBottom: 20 }}>{coherence.map((g) => issueGroup(g, "var(--red)"))}</div>}
      <div className="vt-label" style={{ marginBottom: 8 }}>À compléter</div>
      {groups.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--green)", fontSize: 14 }}>Rien à compléter : toutes les données sont renseignées.</div>
      ) : groups.map((g) => issueGroup(g, "var(--gold)"))}
    </div>
  );
}

// ---------- onglet Agents ----------
const pct = (v) => `${Math.round((v || 0) * 100)} %`;
const fixed = (v, d = 2) => (v === null || v === undefined ? "—" : v.toFixed(d));

function AgentsView({ tournaments, players, teamLogos, onSetLogo, onOpenAgent, gameDataVersion, settingsEnabled, onAddAgent, onRemoveAgent }) {
  const canEdit = useCanEdit();
  const confirm = useConfirm();
  const { scoped, bar } = usePeriod(tournaments);
  const overview = useMemo(() => computeAgentOverview(scoped), [scoped, gameDataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const byName = new Map(overview.agents.map((a) => [a.agent, a]));
  // tous les agents connus apparaissent (même jamais joués) pour pouvoir leur ajouter une image
  const allAgents = getAgents();
  const known = new Set(allAgents.map((a) => a.name));
  const customNames = new Set(allAgents.filter((a) => a.custom).map((a) => a.name));
  const rows = [
    ...overview.agents,
    ...allAgents.filter((a) => !byName.has(a.name)).map((a) => ({ agent: a.name, role: a.role, picks: 0, pickRate: 0, maps: 0, winRate: 0, rating: null, bestPlayer: null })),
  ];
  const playerName = (id) => players.find((p) => p.id === id)?.name || "?";
  return (
    <div>
      {canEdit && <AddGameItemForm kind="agent" enabled={settingsEnabled} onAdd={onAddAgent} />}
      {bar()}
      <InfoTip label="Comment sont calculées ces stats ?" style={{ marginBottom: 16 }}>
        Basé sur les {overview.totalMaps} map{overview.totalMaps > 1 ? "s" : ""} où les agents ont été saisis. Pick rate = part des
        maps où au moins une des deux équipes a pris l'agent. Rating = Rating du match, attribué aux maps jouées
        sur l'agent (estimation si le joueur a changé d'agent en cours de match). Clique sur une case vide pour
        ajouter l'image d'un agent.
      </InfoTip>
      <AgentTable overview={overview} rows={rows} teamLogos={teamLogos} nameOf={playerName} onOpen={onOpenAgent}
        rowStyle={(a) => ({ opacity: a.maps ? 1 : 0.55 })}
        face={(a) => <AgentIcon agent={a.agent} teamLogos={teamLogos} onSetLogo={onSetLogo} size={32} />}
        nameExtra={(a) => (<>
          {!known.has(a.agent) && <span className="vt-label">hors liste</span>}
          {customNames.has(a.agent) && <span className="vt-label">ajouté</span>}
          {canEdit && customNames.has(a.agent) && settingsEnabled && (
            <button className="vt-btn vt-cut-sm" style={{ padding: "3px 6px", marginLeft: 6 }} title="Retirer cet agent de la liste"
              onClick={async (e) => { e.stopPropagation(); if (await confirm({ title: `Retirer ${a.agent} ?`, message: "Il disparaît de la liste des agents. Les matchs déjà saisis ne changent pas.", confirmLabel: "Retirer", danger: true })) onRemoveAgent(a.agent); }}>
              <X size={11} />
            </button>
          )}
        </>)} />
    </div>
  );
}

function AgentDetail({ agent, tournaments, players, teamLogos, onSetLogo, onBack, onOpenPlayer, onOpenTeam, gameDataVersion }) {
  const data = useMemo(() => computeAgentDetail(agent, tournaments), [agent, tournaments, gameDataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const playerName = (id) => players.find((p) => p.id === id)?.name || "?";
  const ranked = data.players.filter((p) => p.ranked);
  const others = data.players.filter((p) => !p.ranked);
  const playerRow = (p, dim) => (
    <tr key={p.playerId} className="vt-row" style={{ borderBottom: "1px solid var(--line)", cursor: "pointer", opacity: dim ? 0.55 : 1 }} onClick={() => onOpenPlayer(p.playerId)}>
      <td style={{ padding: "9px 14px" }}><span className="vt-display" style={{ fontWeight: 600 }}>{playerName(p.playerId)}</span>
        {p.teams.length > 0 && <span style={{ fontSize: 12, color: "var(--text-dim)", marginLeft: 8 }}>{p.teams.join(", ")}</span>}</td>
      <td className="vt-mono" style={{ padding: "9px 14px", textAlign: "right", fontWeight: 700 }}>{fixed(p.rating)}</td>
      <td className="vt-mono" style={{ padding: "9px 14px", textAlign: "right" }}>{p.acs === null ? "—" : Math.round(p.acs)}</td>
      <td className="vt-mono" style={{ padding: "9px 14px", textAlign: "right" }}>{p.maps}</td>
      <td className="vt-mono" style={{ padding: "9px 14px", textAlign: "right" }}>{pct(p.winRate)}</td>
    </tr>
  );
  return (
    <div>
      <BackButton fallbackLabel="Agents" onFallback={onBack} style={{ marginBottom: 16 }} />
      <div className="vt-panel vt-cut" style={{ padding: "20px 22px", marginBottom: 20, display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <AgentIcon agent={data.agent} teamLogos={teamLogos} onSetLogo={onSetLogo} size={64} />
        <div>
          <h1 className="vt-display" style={{ fontSize: 30, fontWeight: 700, textTransform: "uppercase" }}>{data.agent}</h1>
          <RoleBadge role={data.role} />
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 22 }}>
        <StatCard label="Pick rate" value={pct(data.pickRate)} accent="var(--red)" />
        <StatCard label="Maps jouées" value={data.maps} />
        <StatCard label="Victoires" value={data.maps ? pct(data.winRate) : "—"} accent="var(--green)" />
        <StatCard label="Rating moyen" value={fixed(data.rating)} />
      </div>

      <div className="vt-label" style={{ marginBottom: 8 }}>Pick rate par map</div>
      {data.byMap.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Aucune map avec agents saisis.</div>
      ) : (
        <div className="vt-panel vt-cut" style={{ padding: 4, marginBottom: 22 }}>
          {data.byMap.map((r, i) => (
            <div key={r.mapName} style={{ display: "grid", gridTemplateColumns: "140px 1fr 70px 110px", alignItems: "center", gap: 12, padding: "9px 16px", borderBottom: i < data.byMap.length - 1 ? "1px solid var(--line)" : "none" }}>
              <span className="vt-display" style={{ fontWeight: 600 }}>{r.mapName}</span>
              <div style={{ height: 6, background: "var(--panel-raised)" }}><div style={{ height: "100%", width: `${Math.round(r.pickRate * 100)}%`, background: ROLES[data.role]?.color || "var(--red)" }} /></div>
              <span className="vt-mono" style={{ textAlign: "right", fontWeight: 700 }}>{pct(r.pickRate)}</span>
              <span style={{ fontSize: 12, color: "var(--text-dim)", textAlign: "right" }}>{r.picked} / {r.played} map{r.played > 1 ? "s" : ""}</span>
            </div>
          ))}
        </div>
      )}

      <div className="vt-label" style={{ marginBottom: 4 }}>Meilleurs joueurs</div>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 8 }}>
        Classés par Rating, à partir de {AGENT_STATS_CONFIG.minMapsForBestPlayers} maps sur l'agent ; les autres sont en grisé.
      </div>
      {data.players.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Personne n'a encore joué cet agent.</div>
      ) : (
        <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto", marginBottom: 22 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--line)" }}>
                {["Joueur", "Rating", "ACS", "Maps", "Victoires"].map((h, i) => <th key={h} className="vt-th" style={{ padding: "9px 14px", textAlign: i ? "right" : "left", cursor: "default" }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {ranked.map((p) => playerRow(p, false))}
              {others.map((p) => playerRow(p, true))}
            </tbody>
          </table>
        </div>
      )}

      <div className="vt-label" style={{ marginBottom: 8 }}>Équipes qui le jouent le plus</div>
      {data.teams.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14 }}>—</div>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {data.teams.slice(0, 12).map((t) => (
            <button key={t.key} className="vt-btn vt-cut-sm" onClick={() => onOpenTeam(t.key)} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              {getLogo(teamLogos, t.name) && <img src={getLogo(teamLogos, t.name)} className="vt-logo" alt="" />}
              {t.name} <span className="vt-mono" style={{ color: "var(--text-dim)" }}>{t.picks}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- ajout d'agents / de maps ----------
function AddGameItemForm({ kind, enabled, onAdd }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("duelist");
  if (!enabled) {
    return (
      <div className="vt-panel vt-cut-sm" style={{ padding: 12, fontSize: 12, color: "var(--text-dim)", marginBottom: 16 }}>
        Pour ajouter {kind === "agent" ? "un agent" : "une map"} depuis l'appli, exécute une fois
        <span className="vt-mono"> supabase/etape-e-reglages.sql </span> dans Supabase → SQL Editor, puis recharge la page.
      </div>
    );
  }
  const submit = () => {
    if (!name.trim()) return;
    onAdd(name.trim(), role);
    setName("");
  };
  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: 12, marginBottom: 16, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <span className="vt-label">{kind === "agent" ? "Ajouter un agent" : "Ajouter une map"}</span>
      <input className="vt-input" style={{ flex: "1 1 180px" }} placeholder={kind === "agent" ? "Nom de l'agent" : "Nom de la map"}
        value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
      {kind === "agent" && (
        <select className="vt-select" value={role} onChange={(e) => setRole(e.target.value)}>
          {["duelist", "controller", "initiator", "sentinel"].map((r) => <option key={r} value={r}>{ROLES[r].label}</option>)}
        </select>
      )}
      <button className="vt-btn vt-btn-primary vt-cut-sm" onClick={submit}><Plus size={14} /> Ajouter</button>
    </div>
  );
}

// ---------- onglet Maps ----------
function MapsView({ tournaments, gameDataVersion, settingsEnabled, onAddMap, onRemoveMap, onOpenMap }) {
  const canEdit = useCanEdit();
  const confirm = useConfirm();
  const period = usePeriod(tournaments);
  const overview = useMemo(() => computeMapOverview(period.scoped, getMaps()), [period.scoped, gameDataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const bar = (v, color) => (
    <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "flex-end" }}>
      <div style={{ width: 70, height: 5, background: "var(--panel-raised)" }}><div style={{ height: "100%", width: `${Math.round(v * 100)}%`, background: color }} /></div>
      <span className="vt-mono" style={{ width: 52, textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" }}>{pct(v)}</span>
    </div>
  );
  return (
    <div>
      {canEdit && <AddGameItemForm kind="map" enabled={settingsEnabled} onAdd={(name) => onAddMap(name)} />}
      {period.bar()}
      <InfoTip label="Comment sont calculés ces % ?" style={{ marginBottom: 16 }}>
        Jouée = part des {overview.playedTotal} maps jouées (avec un nom). Pick, ban et decider = part des {overview.vetoMatches} match{overview.vetoMatches > 1 ? "s" : ""} où
        le veto a été saisi (choix « Pick » de chaque map et « Bans » dans la fenêtre d'un match).
      </InfoTip>
      <DataTable label="Maps" rows={overview.maps} rowKey={(m) => m.map} onRowClick={(m) => onOpenMap(m.map)} minWidth={860}
        rowStyle={(m) => ({ opacity: m.played || m.bans ? 1 : 0.55 })}
        columns={[
          { key: "map", label: "Map", defaultDir: "asc", render: (m) => (<>
            <span className="vt-display" style={{ fontWeight: 700, fontSize: 15 }}>{m.map}</span>
            {isCustomMap(m.map) && <span className="vt-label" style={{ marginLeft: 8 }}>ajoutée</span>}
          </>) },
          { key: "playRate", label: "Jouée", title: "Part des maps jouées", render: (m) => bar(m.playRate, "var(--steel)") },
          { key: "played", label: "Fois" },
          { key: "pickRate", label: "Pick", title: "Part des matchs avec veto où la map a été prise", render: (m) => bar(m.pickRate, "var(--green)") },
          { key: "banRate", label: "Ban", render: (m) => bar(m.banRate, "var(--red)") },
          { key: "deciderRate", label: "Decider", title: "Map restante après les picks et bans", render: (m) => bar(m.deciderRate, "var(--gold)") },
          { key: "avgRounds", label: "Rounds / map", format: (v) => v.toFixed(1) },
          { key: "actions", label: "", sortable: false, render: (m) => (canEdit && isCustomMap(m.map) && settingsEnabled ? (
            <button className="vt-btn vt-cut-sm" style={{ padding: "4px 7px" }} title="Retirer cette map de la liste"
              onClick={async (e) => { e.stopPropagation(); if (await confirm({ title: `Retirer ${m.map} ?`, message: "Elle disparaît de la liste des maps. Les matchs déjà saisis ne changent pas.", confirmLabel: "Retirer", danger: true })) onRemoveMap(m.map); }}>
              <X size={12} />
            </button>
          ) : null) },
        ]} />
    </div>
  );
}

function MapDetail({ mapName, tournaments, teamLogos, onBack, onOpenTeam, onOpenAgent }) {
  const d = useMemo(() => computeMapDetail(mapName, tournaments), [mapName, tournaments]);
  const teamList = (rows, valueKey, unit, color) => (rows.length === 0 ? (
    <div className="vt-panel vt-cut-sm" style={{ padding: 14, color: "var(--text-dim)", fontSize: 13 }}>—</div>
  ) : (
    <div className="vt-panel vt-cut" style={{ padding: 4 }}>
      {rows.map((t, i) => (
        <div key={t.key} className="vt-row" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "8px 14px", cursor: "pointer", borderBottom: i < rows.length - 1 ? "1px solid var(--line)" : "none" }} onClick={() => onOpenTeam(t.key)}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            {getLogo(teamLogos, t.name) && <img src={getLogo(teamLogos, t.name)} className="vt-logo" alt="" />}
            <span className="vt-display" style={{ fontWeight: 600 }}>{t.name}</span>
          </span>
          <span className="vt-mono" style={{ color }}>{t[valueKey]} {unit}</span>
        </div>
      ))}
    </div>
  ));
  return (
    <div>
      <BackButton fallbackLabel="Maps" onFallback={onBack} style={{ marginBottom: 16 }} />
      <div className="vt-panel vt-cut" style={{ padding: "20px 22px", marginBottom: 20 }}>
        <h1 className="vt-display" style={{ fontSize: 30, fontWeight: 700, textTransform: "uppercase" }}>{mapName}</h1>
        <div style={{ fontSize: 13, color: "var(--text-dim)" }}>{d.played} map{d.played > 1 ? "s" : ""} jouée{d.played > 1 ? "s" : ""} · veto saisi sur {d.vetoMatches} match{d.vetoMatches > 1 ? "s" : ""}</div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 22 }}>
        <StatCard label="Jouée" value={pct(d.playRate)} />
        <StatCard label="Pick" value={pct(d.pickRate)} accent="var(--green)" />
        <StatCard label="Ban" value={pct(d.banRate)} accent="var(--red)" />
        <StatCard label="Decider" value={pct(d.deciderRate)} accent="var(--gold)" />
        <StatCard label="Rounds / map" value={d.avgRounds === null ? "—" : d.avgRounds.toFixed(1)} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14, marginBottom: 22 }}>
        <div><div className="vt-label" style={{ marginBottom: 8 }}>Équipes qui la choisissent le plus</div>{teamList(d.mostPicked, "picks", "pick", "var(--green)")}</div>
        <div><div className="vt-label" style={{ marginBottom: 8 }}>Équipes qui la bannissent le plus</div>{teamList(d.mostBanned, "bans", "ban", "var(--red)")}</div>
      </div>

      <div className="vt-label" style={{ marginBottom: 8 }}>Bilan des équipes sur {mapName}</div>
      {d.teamRecords.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 14, color: "var(--text-dim)", fontSize: 13, marginBottom: 22 }}>Aucune map jouée.</div>
      ) : (
        <div className="vt-panel vt-cut" style={{ padding: 4, marginBottom: 22 }}>
          {d.teamRecords.slice(0, 15).map((t, i, arr) => (
            <div key={t.key} className="vt-row" style={{ display: "grid", gridTemplateColumns: "1fr 90px 70px", alignItems: "center", gap: 8, padding: "8px 14px", cursor: "pointer", borderBottom: i < arr.length - 1 ? "1px solid var(--line)" : "none" }} onClick={() => onOpenTeam(t.key)}>
              <span className="vt-display" style={{ fontWeight: 600 }}>{t.name}</span>
              <span className="vt-mono" style={{ textAlign: "right", fontSize: 13 }}><span style={{ color: "var(--green)" }}>{t.wins}</span> – <span style={{ color: "var(--red)" }}>{t.played - t.wins}</span></span>
              <span className="vt-mono" style={{ textAlign: "right", fontWeight: 700 }}>{pct(t.winRate)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="vt-label" style={{ marginBottom: 8 }}>Agents les plus joués sur {mapName}</div>
      {d.agents.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 14, color: "var(--text-dim)", fontSize: 13 }}>Aucun agent saisi sur cette map.</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 8 }}>
          {d.agents.map((a) => (
            <div key={a.agent} className="vt-panel vt-cut-sm vt-row" style={{ padding: 10, display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }} onClick={() => onOpenAgent(a.agent)}>
              <AgentIcon agent={a.agent} teamLogos={teamLogos} size={34} />
              <div>
                <div className="vt-display" style={{ fontWeight: 700 }}>{a.agent}</div>
                <div style={{ fontSize: 12, color: "var(--text-dim)" }}>{pct(a.pickRate)} · {a.picks} map{a.picks > 1 ? "s" : ""}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- graphiques et analyses (pages Équipe et Joueur) ----------
// Graduations « rondes » pour l'axe vertical
function niceTicks(min, max, count = 4) {
  const span = max - min || 1;
  const raw = span / count;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) || raw;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

// Courbe d'une seule série (Elo ou Rating), un point par match. Survol : valeur + match ;
// clic : ouvre le match.
function LineChart({ points, format = (v) => String(v), color = "var(--red)", height = 210, reference = null, referenceLabel = "", emptyText = "Pas encore assez de matchs pour tracer une courbe." }) {
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState(null);
  const enough = points.length >= 2;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const update = () => setWidth(Math.max(260, el.clientWidth));
    update();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [enough]);
  if (!enough) return <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 13 }}>{emptyText}</div>;

  const pad = { left: 46, right: 14, top: 14, bottom: 26 };
  const values = points.map((p) => p.value);
  if (reference !== null) values.push(reference);
  let min = Math.min(...values), max = Math.max(...values);
  const margin = (max - min || Math.abs(max) * 0.1 || 1) * 0.08;
  min -= margin; max += margin;
  const ticks = niceTicks(min, max, 4).filter((v) => v >= min && v <= max);
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const x = (i) => pad.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const y = (v) => pad.top + (1 - (v - min) / (max - min)) * plotH;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const showDots = points.length <= 40;
  const firstYear = points[0].date?.slice(0, 4) || "";
  const lastYear = points[points.length - 1].date?.slice(0, 4) || "";
  const h = hover !== null ? points[hover] : null;
  const shown = h || points[points.length - 1];
  const matchCount = points.filter((p) => p.matchId).length;

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * width;
    const i = Math.round(((px - pad.left) / plotW) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  };

  return (
    <div ref={wrapRef} className="vt-panel vt-cut-sm" style={{ position: "relative", padding: "6px 4px 2px" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", minHeight: 22, padding: "2px 12px 0", fontSize: 12 }}>
        <span className="vt-mono" style={{ fontWeight: 700, fontSize: 14 }}>{format(shown.value)}</span>
        <span style={{ color: RESULT_COLOR[shown.result] || "var(--text)" }}>{shown.label}</span>
        <span style={{ color: "var(--text-dim)" }}>{shown.sub}{shown.date ? ` · ${shown.date}` : ""}</span>
        {!h && <span style={{ color: "var(--text-dim)", marginLeft: "auto" }}>dernier point — survole la courbe</span>}
      </div>
      <svg width={width - 8} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Courbe : ${points.length} points, de ${format(points[0].value)} à ${format(points[points.length - 1].value)}`}
        style={{ display: "block", cursor: h?.matchId ? "pointer" : "default" }}
        onMouseMove={onMove} onMouseLeave={() => setHover(null)}
        onClick={() => { if (h?.matchId) navigate({ name: "match", id: h.matchId }); }}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.left} x2={width - pad.right} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.06)" />
            <text x={pad.left - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--text-dim)" fontFamily="'JetBrains Mono', monospace">{format(v)}</text>
          </g>
        ))}
        {reference !== null && (
          <g>
            <line x1={pad.left} x2={width - pad.right} y1={y(reference)} y2={y(reference)} stroke="var(--text-dim)" strokeDasharray="4 4" strokeOpacity="0.6" />
            {referenceLabel && <text x={width - pad.right} y={y(reference) - 5} textAnchor="end" fontSize="10" fill="var(--text-dim)">{referenceLabel}</text>}
          </g>
        )}
        <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {showDots && points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.value)} r="2.5" fill={color} />
        ))}
        {h && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + plotH} stroke="rgba(255,255,255,0.25)" />
            <circle cx={x(hover)} cy={y(h.value)} r="5" fill={color} stroke="var(--panel)" strokeWidth="2" />
          </g>
        )}
        <text x={pad.left} y={height - 7} fontSize="11" fill="var(--text-dim)">{firstYear}</text>
        <text x={width - pad.right} y={height - 7} fontSize="11" fill="var(--text-dim)" textAnchor="end">{lastYear !== firstYear ? lastYear + " · " : ""}{matchCount} match{matchCount > 1 ? "s" : ""}</text>
      </svg>
    </div>
  );
}

// Forme récente : une case par match (le plus récent à droite), cliquable
function FormStrip({ form }) {
  const navigate = useNavigate();
  if (!form.results.length) return <div style={{ color: "var(--text-dim)", fontSize: 13 }}>Aucun match enregistré.</div>;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
      <div style={{ display: "flex", gap: 4 }}>
        {form.results.map((h, i) => (
          <button key={i} type="button" className="vt-mono" title={`${RESULT_WORD[h.result] || "Match"}${h.walkover ? " par forfait" : h.forfeit ? " (abandon)" : ""} vs ${h.opponentName} — ${h.tournamentName} · ${h.matchLabel || ""}`}
            onClick={() => h.matchId && navigate({ name: "match", id: h.matchId })}
            style={{ width: 26, height: 26, border: "none", cursor: "pointer", fontWeight: 700, fontSize: 12, color: "#0A0E13", background: RESULT_COLOR[h.result] || "var(--text-dim)", opacity: h.walkover ? 0.6 : 1 }}>
            {h.walkover ? "FF" : RESULT_LETTER[h.result] || "?"}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 13, color: "var(--text-dim)" }}>
        <strong style={{ color: "var(--text)" }}>{recordText(form)}</strong> sur les {form.results.length} derniers
        {form.streak && form.streak.count >= 2 && <> · série de <strong style={{ color: RESULT_COLOR[form.streak.result] }}>{form.streak.count} {{ W: "victoires", D: "matchs nuls", L: "défaites" }[form.streak.result]}</strong></>}
        {" · "}<span className="vt-mono" style={{ color: form.eloChange >= 0 ? "var(--green)" : "var(--red)" }}>{form.eloChange >= 0 ? "+" : ""}{Math.round(form.eloChange)} Elo</span>
      </div>
    </div>
  );
}

const pctText = (v) => (v === null || v === undefined ? "—" : `${Math.round(v * 100)} %`);
const signed = (v) => `${v > 0 ? "+" : ""}${Math.round(v)}`;
const winColor = (rate) => (rate === null || rate === undefined ? "var(--text-dim)" : rate >= 0.55 ? "var(--green)" : rate <= 0.45 ? "var(--red)" : "var(--text)");

function WinRateBar({ rate }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "flex-end" }}>
      <span className="vt-mono" style={{ color: winColor(rate), minWidth: 42, textAlign: "right" }}>{pctText(rate)}</span>
      <div style={{ width: 70, height: 4, background: "var(--panel-raised)" }}>
        {rate !== null && <div style={{ height: "100%", width: `${Math.round(rate * 100)}%`, background: winColor(rate) }} />}
      </div>
    </div>
  );
}

const thStyle = (align = "right") => ({ padding: "9px 12px", textAlign: align, cursor: "default", whiteSpace: "nowrap" });
const tdStyle = (align = "right") => ({ padding: "9px 12px", textAlign: align, whiteSpace: "nowrap" });

function TeamMapPool({ pool }) {
  if (!pool.maps.length) return <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 13, marginBottom: 22 }}>Aucune map nommée pour l'instant : renseigne le nom des maps dans la fenêtre des matchs.</div>;
  return (
    <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto", marginBottom: 22 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 780 }}>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--line)" }}>
            <th className="vt-th" style={thStyle("left")}>Map</th>
            <th className="vt-th" style={thStyle()}>Jouées</th>
            <th className="vt-th" style={thStyle()}>Bilan</th>
            <th className="vt-th" style={thStyle()}>% victoire</th>
            <th className="vt-th" style={thStyle()}>Diff. rounds</th>
            <th className="vt-th" style={thStyle()} title="Maps choisies par l'équipe">Pick</th>
            <th className="vt-th" style={thStyle()} title="Maps choisies par l'adversaire">Pick adv.</th>
            <th className="vt-th" style={thStyle()}>Decider</th>
            <th className="vt-th" style={thStyle()} title="Maps bannies par l'équipe">Ban</th>
            <th className="vt-th" style={thStyle()} title="Fois où l'adversaire l'a bannie">Ban adv.</th>
          </tr>
        </thead>
        <tbody>
          {pool.maps.map((r) => (
            <tr key={r.map} style={{ borderBottom: "1px solid var(--line)" }}>
              <td style={tdStyle("left")}><span className="vt-display" style={{ fontWeight: 600, fontSize: 15 }}><MapNameLink name={r.map} /></span></td>
              <td className="vt-mono" style={tdStyle()}>{r.played || "—"}</td>
              <td className="vt-mono" style={tdStyle()}>{r.played ? `${r.wins}-${r.played - r.wins}` : "—"}</td>
              <td style={tdStyle()}>{r.played ? <WinRateBar rate={r.winRate} /> : <span style={{ color: "var(--text-dim)" }}>—</span>}</td>
              <td className="vt-mono" style={{ ...tdStyle(), color: !r.played ? "var(--text-dim)" : r.roundDiff > 0 ? "var(--green)" : r.roundDiff < 0 ? "var(--red)" : "var(--text)" }}>{r.played ? signed(r.roundDiff) : "—"}</td>
              <td className="vt-mono" style={tdStyle()}>{r.picks || "—"}</td>
              <td className="vt-mono" style={tdStyle()}>{r.opponentPicks || "—"}</td>
              <td className="vt-mono" style={tdStyle()}>{r.deciders || "—"}</td>
              <td className="vt-mono" style={{ ...tdStyle(), color: r.bans ? "var(--red)" : undefined }}>{r.bans || "—"}</td>
              <td className="vt-mono" style={tdStyle()}>{r.opponentBans || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TeamAgentsSection({ data, teamLogos }) {
  const navigate = useNavigate();
  if (!data.maps) return <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 13, marginBottom: 22 }}>Aucune map avec agents pour l'instant.</div>;
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 8, marginBottom: 18 }}>
        {data.agents.map((a) => (
          <button key={a.agent} type="button" className="vt-panel vt-cut-sm vt-row" onClick={() => navigate({ name: "agent", agent: a.agent })}
            style={{ display: "flex", alignItems: "center", gap: 10, padding: 10, cursor: "pointer", color: "var(--text)", textAlign: "left", font: "inherit" }}>
            {teamLogos[agentLogoKey(a.agent)] && <AgentFace agent={a.agent} teamLogos={teamLogos} size={34} />}
            <div style={{ minWidth: 0 }}>
              <div className="vt-display" style={{ fontWeight: 600, fontSize: 14 }}>{a.agent}</div>
              <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                <span className="vt-mono" style={{ color: "var(--text)" }}>{pctText(a.pickRate)}</span> des maps · <span style={{ color: winColor(a.winRate) }}>{pctText(a.winRate)} V</span>
              </div>
            </div>
          </button>
        ))}
      </div>
      {data.comps.length > 0 && (
        <>
          <div className="vt-label" style={{ marginBottom: 8 }}>Compo la plus jouée par map</div>
          <div className="vt-panel vt-cut" style={{ padding: 4, marginBottom: 22 }}>
            {data.comps.map((c, i) => (
              <div key={c.mapName + i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "9px 14px", borderBottom: i < data.comps.length - 1 ? "1px solid var(--line)" : "none" }}>
                <span className="vt-display" style={{ fontWeight: 600, fontSize: 15, minWidth: 90 }}>{c.mapName ? <MapNameLink name={c.mapName} /> : "Map sans nom"}</span>
                <span style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", flex: 1 }}>
                  {c.agents.map((a) => <AgentFace key={a} agent={a} teamLogos={teamLogos} size={28} />)}
                </span>
                <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
                  {c.played} map{c.played > 1 ? "s" : ""} · <span style={{ color: winColor(c.wins / c.played) }}>{c.wins}V – {c.played - c.wins}D</span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function RecordByTypeTable({ rows }) {
  if (!rows.length) return null;
  return (
    <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto", marginBottom: 22 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 460 }}>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--line)" }}>
            <th className="vt-th" style={thStyle("left")}>Type de tournoi</th>
            <th className="vt-th" style={thStyle()}>Matchs</th>
            <th className="vt-th" style={thStyle()}>Bilan</th>
            <th className="vt-th" style={thStyle()}>% victoire</th>
            <th className="vt-th" style={thStyle()}>Elo</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.type} style={{ borderBottom: "1px solid var(--line)" }}>
              <td style={tdStyle("left")}><span className="vt-display" style={{ fontWeight: 600, color: TROPHY_COLOR[r.type] || "var(--text)" }}>{r.type}</span></td>
              <td className="vt-mono" style={tdStyle()}>{r.matches}</td>
              <td className="vt-mono" style={tdStyle()}>{r.wins}-{r.draws ? `${r.draws}-` : ""}{r.losses}</td>
              <td style={tdStyle()}><WinRateBar rate={r.winRate} /></td>
              <td className="vt-mono" style={{ ...tdStyle(), color: r.eloDelta >= 0 ? "var(--green)" : "var(--red)" }}>{signed(r.eloDelta)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Splits d'un joueur (par équipe ou par type de tournoi)
function SplitsTable({ rows, firstLabel, onOpen, showPeriod }) {
  if (!rows.length) return <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 13, marginBottom: 22 }}>Aucun match enregistré dans les tournois.</div>;
  const stat = (g, key, decimals, suffix = "") => {
    if (!num(g.stats.match)) return "—";
    if (key === "rating" && !num(g.stats._ratingCount)) return "—";
    if (key === "kast" && !num(g.stats._kastCount)) return "—";
    if (key === "acs" && !num(g.stats._acsCount)) return "—";
    return fmtStat(g.stats[key], { decimals, suffix });
  };
  return (
    <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto", marginBottom: 22 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--line)" }}>
            <th className="vt-th" style={thStyle("left")}>{firstLabel}</th>
            {showPeriod && <th className="vt-th" style={thStyle("left")}>Période</th>}
            <th className="vt-th" style={thStyle()}>Matchs</th>
            <th className="vt-th" style={thStyle()}>Bilan</th>
            <th className="vt-th" style={thStyle()}>Rating</th>
            <th className="vt-th" style={thStyle()}>ACS</th>
            <th className="vt-th" style={thStyle()}>KD</th>
            <th className="vt-th" style={thStyle()}>KAST</th>
            <th className="vt-th" style={thStyle()}>Elo</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.key} className={onOpen ? "vt-row" : undefined} style={{ borderBottom: "1px solid var(--line)", cursor: onOpen ? "pointer" : "default" }} onClick={() => onOpen?.(g.key)}>
              <td style={tdStyle("left")}><span className="vt-display" style={{ fontWeight: 600, fontSize: 15, color: showPeriod ? "var(--text)" : TROPHY_COLOR[g.label] || "var(--text)" }}>{g.label}</span></td>
              {showPeriod && <td style={{ ...tdStyle("left"), fontSize: 12, color: "var(--text-dim)" }}>{formatPeriod(g.first, g.last, false)}</td>}
              <td className="vt-mono" style={tdStyle()}>{g.matches}</td>
              <td className="vt-mono" style={tdStyle()}><span style={{ color: winColor(g.winRate) }}>{g.wins}-{g.draws ? `${g.draws}-` : ""}{g.losses}</span></td>
              <td className="vt-mono" style={{ ...tdStyle(), fontWeight: 700 }}>{stat(g, "rating", 2)}</td>
              <td className="vt-mono" style={tdStyle()}>{stat(g, "acs", 0)}</td>
              <td className="vt-mono" style={tdStyle()}>{stat(g, "kd", 2)}</td>
              <td className="vt-mono" style={tdStyle()}>{stat(g, "kast", 0, "%")}</td>
              <td className="vt-mono" style={{ ...tdStyle(), color: g.eloDelta >= 0 ? "var(--green)" : "var(--red)" }}>{signed(g.eloDelta)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Onglet « Performances » du profil joueur : courbes Elo et Rating, forme, splits
function PlayerPerformance({ player, tournaments, eloHistory, matchIds = null, onOpenTeam }) {
  // période : stats sur ses matchs ; l'Elo reste celui de tout l'historique, seule la courbe est réduite
  const splits = useMemo(() => computePlayerSplits(player.id, tournaments, { matchIds }), [player.id, tournaments, matchIds]);
  const ratingSeries = useMemo(() => playerRatingSeries(player.id, tournaments).filter((p) => !matchIds || matchIds.has(p.matchId)), [player.id, tournaments, matchIds]);
  const history = useMemo(() => historyInPeriod(eloHistory, matchIds), [eloHistory, matchIds]);
  const eloSeries = useMemo(() => playerEloSeries(history), [history]);
  const form = useMemo(() => recentForm(history, 10), [history]);
  return (
    <div>
      <div className="vt-label" style={{ marginBottom: 8 }}>Forme récente</div>
      <div style={{ marginBottom: 22 }}><FormStrip form={form} /></div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 14, marginBottom: 22 }}>
        <div>
          <div className="vt-label" style={{ marginBottom: 8 }}>Évolution de l'Elo</div>
          <LineChart points={eloSeries} format={(v) => String(Math.round(v))} color="var(--red)" reference={ELO_START} referenceLabel={`départ ${ELO_START}`} />
        </div>
        <div>
          <div className="vt-label" style={{ marginBottom: 8 }}>Rating match par match</div>
          <LineChart points={ratingSeries} format={(v) => v.toFixed(2)} color="var(--steel)" reference={1} referenceLabel="1,00" emptyText="Pas encore assez de matchs avec un Rating saisi." />
        </div>
      </div>

      <div className="vt-label" style={{ marginBottom: 4 }}>Par équipe</div>
      <InfoTip label="D'où viennent ces chiffres ?" style={{ marginBottom: 8 }}>
        Calculés sur les matchs des tournois (tous les matchs enregistrés, appliqués au classement ou non).
        Les stats ajoutées à la main sur le profil n'y figurent pas. La colonne Elo additionne les gains et pertes de ces matchs.
      </InfoTip>
      <SplitsTable rows={splits.byTeam} firstLabel="Équipe" showPeriod onOpen={onOpenTeam} />

      <div className="vt-label" style={{ marginBottom: 8 }}>Par type de tournoi</div>
      <SplitsTable rows={splits.byType} firstLabel="Type" />
    </div>
  );
}

// ---------- Meilleurs 5 d'une équipe ----------
function BestFiveSection({ teamKey, members, agentPlays, teamLogos, onOpenPlayer }) {
  const best = useMemo(() => computeBestFive(teamKey, members, agentPlays), [teamKey, members, agentPlays]);
  return (
    <div>
      <InfoTip label="Comment est choisie l'équipe-type ?" style={{ marginBottom: 8 }}>
        L'équipe-type de toute l'histoire du club : un joueur par poste, choisi selon son Rating avec
        cette équipe (au moins {BEST_FIVE_CONFIG.minMatches} matchs). Le rôle est celui qu'il jouait ici,
        déduit de ses agents. Le Flex revient à un vrai Flex s'il y en a un, sinon au meilleur joueur restant.
        L'un des 5 doit être un IGL de métier du club (IGL sur au moins {Math.round(IGL_CONFIG.share * 100)} % de ses maps avec l'équipe).
      </InfoTip>
      {(!best.iglAvailable || best.withoutRole > 0) && (
        <div style={{ fontSize: 12, color: "var(--gold)", marginBottom: 12 }}>
        {!best.iglAvailable && <> Aucun IGL de métier éligible pour l'instant : renseigne l'IGL de chaque équipe dans la fenêtre des matchs.</>}
        {best.withoutRole > 0 && <> {best.withoutRole} joueur{best.withoutRole > 1 ? "s" : ""} éligible{best.withoutRole > 1 ? "s" : ""} n'{best.withoutRole > 1 ? "ont" : "a"} pas
          encore assez de maps avec agents pour avoir un rôle : complète leurs matchs pour qu'{best.withoutRole > 1 ? "ils" : "il"} soi{best.withoutRole > 1 ? "ent" : "t"} classé{best.withoutRole > 1 ? "s" : ""}.</>}
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
        {best.slots.map(({ slot, member }) => {
          const info = ROLES[slot];
          const mine = member ? agentPlays.filter((p) => p.playerId === member.id && p.orgKey === teamKey) : [];
          const top = member ? topAgentsOf(mine) : [];
          return (
            <div key={slot} className={"vt-panel vt-cut-sm" + (member ? " vt-row" : "")} style={{ padding: 14, borderTop: `3px solid ${info.color}`, cursor: member ? "pointer" : "default" }} onClick={() => member && onOpenPlayer(member.id)}>
              <div className="vt-label" style={{ color: info.color, marginBottom: 8 }}>{info.label}</div>
              {member ? (
                <>
                  <div className="vt-display" style={{ fontWeight: 700, fontSize: 20, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {member.player?.name || "?"}
                    {member.legend?.level === "legend" && <Crown size={14} color="var(--gold)" />}
                    {member.igl && <IglBadge title={`IGL de métier dans cette équipe (${Math.round(member.iglShare * 100)} % de ses maps)`} />}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 10 }}>{formatPeriod(member.since, member.until, member.active)}</div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span>Rating</span><strong className="vt-mono">{member.rating.toFixed(2)}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span>Matchs</span><strong className="vt-mono">{member.stats.match}</strong>
                  </div>
                  {member.role !== slot && (
                    <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 6 }}>Rôle principal : {member.role ? roleLabel(member.role) : "inconnu"}</div>
                  )}
                  {top.length > 0 && (
                    <div style={{ display: "flex", gap: 6, marginTop: 10, alignItems: "center" }}>
                      {top.map((a) => <AgentFace key={a.agent} agent={a.agent} teamLogos={teamLogos} size={30} />)}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ color: "var(--text-dim)", fontSize: 13 }}>— Aucun joueur éligible à ce poste</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Barre d'Elo relative aux équipes classées : la plus faible à ~5 %, la meilleure à 100 %.
// (Sur une échelle 0-2000, 1000 et 1300 donnaient 50 % et 65 % : les écarts étaient invisibles.)
function eloBarPercent(elo, min, max) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max - min < 1) return 100;
  return Math.round(5 + ((elo - min) / (max - min)) * 95);
}

// ---------- page équipe ----------
const MEMBER_COLUMNS = [
  { key: "match", label: "Matchs", decimals: 0 },
  { key: "maps", label: "Maps", decimals: 0 },
  { key: "round", label: "Rounds", decimals: 0 },
  { key: "rating", label: "Rating", decimals: 2 },
  { key: "acs", label: "ACS", decimals: 0 },
  { key: "kd", label: "KD", decimals: 2 },
  { key: "kast", label: "KAST", decimals: 0, suffix: "%" },
];

function formatPeriod(since, until, active) {
  if (active) return since ? `depuis ${since}` : "—";
  if (since && until && since !== until) return `${since} → ${until}`;
  return since || until || "—";
}

function LegendBadge({ level, title }) {
  if (!level || level === "member") return null;
  const info = LEGEND_LEVELS[level];
  return (
    <span className="vt-label" title={title} style={{ marginLeft: 8, color: info.color, border: `1px solid ${info.color}`, padding: "1px 6px", whiteSpace: "nowrap" }}>
      {level === "legend" && <Crown size={10} style={{ display: "inline", marginRight: 3, verticalAlign: "-1px" }} />}{info.label}
    </span>
  );
}

function MemberTable({ rows, active, onOpenPlayer, detailed }) {
  const extra = detailed ? [
    { key: "fk", label: "FK / FD", value: (r) => num(r.stats.fk) - num(r.stats.fd), title: "First kills / first deaths (trié par différence)", render: (r) => `${num(r.stats.fk)} / ${num(r.stats.fd)}` },
    { key: "clutch", label: "Clutch", value: (r) => num(r.stats.clutch) },
    { key: "multiKill", label: "Multi", value: (r) => num(r.stats.multiKill) },
    { key: "mvp", label: "MVP / MJ", value: (r) => num(r.stats.mvp), title: "Trié par MVP", render: (r) => `${num(r.stats.mvp)} / ${num(r.stats.mj)}` },
  ] : [];
  const statCol = (c) => ({
    key: c.key, label: c.label,
    // sans match enregistré, seules les colonnes de volume valent 0 ; le reste est absent
    value: (r) => (["match", "maps", "round"].includes(c.key) ? num(r.stats[c.key])
      : num(r.stats.match) > 0 && hasStatValue(r.stats[c.key]) ? num(r.stats[c.key]) : null),
    format: (v) => fmtStat(v, c),
  });
  return (
    <div style={{ marginBottom: 22 }}>
      <DataTable label="Joueurs de l'équipe" rows={rows} rowKey={(r) => r.id} onRowClick={(r) => onOpenPlayer(r.id)} minWidth={detailed ? 1150 : 860}
        columns={[
          { key: "name", label: "Joueur", defaultDir: "asc", value: (r) => r.player?.name || "", render: (r) => (<>
            <span className="vt-display" style={{ fontWeight: 600, fontSize: 15 }}>{r.player?.name || "?"}</span>
            {r.igl && <IglBadge title={`IGL de métier dans cette équipe (${Math.round(r.iglShare * 100)} % de ses maps)`} />}
            {r.substitute && <span className="vt-label" style={{ marginLeft: 8 }}>Remplaçant</span>}
            <LegendBadge level={r.legend?.level} title={r.legend?.reasons.join(" · ")} />
          </>) },
          { key: "elo", label: "Elo", strong: true, format: Math.round },
          { key: "since", label: active ? "Arrivée" : "Période", align: "left", render: (r) => <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{formatPeriod(r.since, r.until, active)}</span> },
          ...MEMBER_COLUMNS.map(statCol),
          ...extra,
          { key: "trophies", label: "Trophées", align: "left", value: (r) => r.trophies.length, render: (r) => (r.trophies.length === 0 ? <span style={{ color: "var(--text-dim)" }}>—</span> : r.trophies.map((t, i) => (
            <span key={i} title={`${t.type} — ${t.tournamentName}`} style={{ marginRight: 4 }}><Trophy size={13} color={TROPHY_COLOR[t.type] || TROPHY_COLOR.Autre} /></span>
          ))) },
        ]} />
    </div>
  );
}

function RosterEditModal({ teamName, organization, players, currentIds, teamNames = new Set(), onClose, onSave }) {
  const [name, setName] = useState(organization?.name || teamName);
  const [selected, setSelected] = useState(currentIds);
  const [search, setSearch] = useState("");
  // joueurs retirés : rendus agents libres par défaut (on peut décocher, ex. s'il a rejoint
  // une autre équipe : son transfert se fait alors depuis son profil)
  const [keepClub, setKeepClub] = useState(() => new Set());
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
  const declaresThisClub = (id) => teamNames.has(String(currentTeam(players.find((p) => p.id === id) || {}) || "").trim().toLowerCase());
  const removed = currentIds.filter((id) => !selected.includes(id) && declaresThisClub(id));
  const added = selected.filter((id) => !currentIds.includes(id));
  const changes = () => ({
    joinIds: added,
    freeAgentIds: removed.filter((id) => !keepClub.has(id)),
  });
  const toggle = (id) => setSelected((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const filtered = players
    .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => Number(selected.includes(b.id)) - Number(selected.includes(a.id)) || a.name.localeCompare(b.name, "fr", { sensitivity: "base" }));
  return (
    <ModalShell title={`Roster actif — ${teamName}`} onClose={onClose} wide>
      <Field label="Nom de l'organisation">
        <input className="vt-input" style={{ width: "100%" }} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 10 }}>
        Par défaut, le roster actif vient du dernier tournoi de l'équipe. Corrige-le ici si besoin
        (joueur signé qui n'a encore rien joué, départ…) : ta correction fait foi. Les joueurs
        ajoutés sont transférés sur leur profil ; pour les joueurs retirés, choisis ci-dessous
        s'ils deviennent agents libres. Les 5 joueurs qui ont le plus joué récemment comptent
        pour l'Elo de l'équipe, les autres apparaissent comme remplaçants.
      </div>
      <div className="vt-label" style={{ marginBottom: 6 }}>Joueurs ({selected.length})</div>
      <input className="vt-input" style={{ width: "100%", marginBottom: 8 }} placeholder="Rechercher un joueur…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="vt-panel vt-cut-sm vt-scroll" style={{ maxHeight: 260, overflowY: "auto" }}>
        {filtered.map((p) => (
          <label key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderBottom: "1px solid var(--line)", cursor: "pointer" }}>
            <input type="checkbox" checked={selected.includes(p.id)} onChange={() => toggle(p.id)} />
            <span className="vt-display" style={{ fontSize: 14 }}>{p.name}</span>
            {currentTeam(p) ? <span style={{ fontSize: 12, color: "var(--text-dim)" }}>({currentTeam(p)})</span> : isFreeAgent(p) && <span style={{ fontSize: 12, color: "var(--gold)" }}>(agent libre)</span>}
          </label>
        ))}
      </div>
      {(added.length > 0 || removed.length > 0) && (
        <div className="vt-panel vt-cut-sm" style={{ padding: 12, marginTop: 12, fontSize: 13 }}>
          {added.length > 0 && (
            <div style={{ marginBottom: removed.length ? 10 : 0 }}>
              <span className="vt-label">Arrivées</span>
              <div style={{ marginTop: 4 }}>{added.map(nameOf).join(", ")} — transféré{added.length > 1 ? "s" : ""} vers {name.trim() || teamName} sur {added.length > 1 ? "leur" : "son"} profil.</div>
            </div>
          )}
          {removed.length > 0 && (
            <div>
              <span className="vt-label">Départs</span>
              {removed.map((id) => (
                <label key={id} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, cursor: "pointer" }}>
                  <input type="checkbox" checked={!keepClub.has(id)} onChange={() => setKeepClub((set) => {
                    const next = new Set(set);
                    if (next.has(id)) next.delete(id); else next.add(id);
                    return next;
                  })} />
                  <span>{nameOf(id)} devient <strong>agent libre</strong></span>
                </label>
              ))}
              <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 6 }}>
                Décoche si le joueur a rejoint une autre équipe : fais alors son transfert depuis son profil.
              </div>
            </div>
          )}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
        <button className="vt-btn vt-cut-sm" onClick={() => onSave({ ...organization, name: name.trim() || teamName, rosterOverride: null }, {})}>
          Revenir au roster automatique
        </button>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
          <button className="vt-btn vt-btn-primary vt-cut-sm" onClick={() => onSave({ ...organization, name: name.trim() || teamName, rosterOverride: selected }, changes())}>Enregistrer</button>
        </div>
      </div>
    </ModalShell>
  );
}

const TEAM_TABS = [
  ["overview", "Aperçu", Shield],
  ["players", "Joueurs", Users],
  ["performance", "Performances", MapIcon],
  ["matches", "Matchs", Swords],
  ["history", "Histoire", Trophy],
  ["best", "Meilleurs 5", Crown],
];

function TeamProfile({ teamKey, tournaments, players, organizations, organizationsEnabled, playerElo, agentPlays = [], teamLogos, hiddenTeams, onToggleHidden, onBack, onOpenPlayer, onSaveOrganization }) {
  const canEdit = useCanEdit();
  const data = useMemo(
    () => buildTeamPage(teamKey, tournaments, players, { organizations, playerElo }),
    [teamKey, tournaments, players, organizations, playerElo],
  );
  const [editingRoster, setEditingRoster] = useState(false);
  const [headToHeadOpen, setHeadToHeadOpen] = useState(false);
  const [tab, setTab] = usePageTab("team");
  const history = data?.entry.history;
  // période des onglets Joueurs, Performances et Matchs (Aperçu, Histoire et Meilleurs 5 : tout l'historique)
  const rosterSince = useMemo(() => rosterSinceDate(data?.active || []), [data]);
  const period = usePeriod(tournaments, { teamKey, allowLast: true, allowRoster: true, rosterSince });
  const { ids, scoped } = period;
  const insights = useMemo(() => ({
    form: recentForm(history || [], 10),
    eloSeries: teamEloSeries(history || []),
    mapPool: computeTeamMapPool(teamKey, tournaments),
  }), [history, teamKey, tournaments]);
  const periodInsights = useMemo(() => tab !== "performance" ? null : ({
    byType: teamRecordByType(historyInPeriod(history || [], ids)),
    mapPool: ids ? computeTeamMapPool(teamKey, scoped) : insights.mapPool,
    // seulement l'onglet Performances en a besoin : calculé à son ouverture
    teamAgents: computeTeamAgents(teamKey, scoped),
  }), [tab, history, ids, teamKey, scoped, insights.mapPool]);
  // onglet Joueurs sur une période : stats de la période, anciens joueurs sans match de la période masqués
  const periodMembers = useMemo(() => {
    if (!data || !ids || tab !== "players") return null;
    const stats = teamMemberStatsInPeriod(teamKey, tournaments, ids);
    const none = { ...emptyStats(), mvp: 0, mj: 0, played: 0 };
    const withStats = (r) => ({ ...r, stats: stats.get(r.id) || none });
    return { active: data.active.map(withStats), former: data.former.filter((r) => stats.get(r.id)?.played).map(withStats) };
  }, [data, ids, tab, teamKey, tournaments]);

  if (!data) {
    return (
      <div>
        <BackButton fallbackLabel="Équipes" onFallback={onBack} style={{ marginBottom: 16 }} />
        <div className="vt-panel vt-cut-sm" style={{ padding: 20, color: "var(--text-dim)" }}>Équipe introuvable.</div>
      </div>
    );
  }

  const { entry, rank, wins, draws, losses, bestGain, worstLoss, recent, palmares, legends, historic } = data;
  const { active, former } = periodMembers || data;
  const { form, eloSeries, mapPool } = insights;
  const playerName = (id) => players.find((p) => p.id === id)?.name || "?";
  const logo = getLogo(teamLogos, entry.name);
  const isHidden = hiddenTeams.includes(entry.name.trim().toLowerCase());
  const totalGames = wins + draws + losses;
  // un nul ne compte ni en victoire ni en défaite
  const winRate = Math.round((winRateOf({ wins, losses }) || 0) * 100);
  const pct = eloBarPercent(entry.elo, data.eloRange.min, data.eloRange.max);
  const canEditRoster = canEdit && organizationsEnabled && Boolean(entry.organization);

  return (
    <div>
      <BackButton fallbackLabel="Équipes" onFallback={onBack} style={{ marginBottom: 16 }} />

      <div className="vt-panel vt-cut" style={{ padding: "20px 22px", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {logo && <img src={logo} className="vt-logo-lg" alt="" />}
            <div>
              <h1 className="vt-display" style={{ fontSize: 30, fontWeight: 700, textTransform: "uppercase" }}>{entry.name}</h1>
              <div style={{ fontSize: 13, color: "var(--text-dim)" }}>#{rank} au classement Elo · Elo du roster actuel</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ textAlign: "right" }}>
              <div className="vt-mono vt-display" style={{ fontSize: 34, fontWeight: 700 }}>{Math.round(entry.elo)}</div>
              <div style={{ height: 4, width: 120, background: "var(--panel-raised)", overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${pct}%`, background: "var(--red)" }} />
              </div>
            </div>
            <button className="vt-btn vt-cut-sm" onClick={() => setHeadToHeadOpen(true)}><GitCompare size={14} /> Face-à-face</button>
{canEdit && (            <button className="vt-btn vt-cut-sm" onClick={() => onToggleHidden(entry.name)}>
              {isHidden ? "Réintégrer" : "Retirer"}
            </button>)}
          </div>
        </div>
      </div>

      <div className="vt-scroll" style={{ display: "flex", gap: 8, marginBottom: 18, overflowX: "auto" }}>
        {TEAM_TABS.map(([id, label, Icon]) => (
          <button key={id} className="vt-btn vt-cut-sm" onClick={() => setTab(id)}
            style={{ flexShrink: 0, background: tab === id ? "var(--panel-raised)" : "var(--panel)", borderColor: tab === id ? "var(--steel)" : "var(--line)" }}>
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {["players", "performance", "matches"].includes(tab) && period.bar(period.period === "roster"
        ? `Matchs depuis le ${rosterSince || "début"} (arrivée du dernier joueur du roster actuel). L'Elo reste celui de tout l'historique.`
        : "L'Elo reste celui calculé sur tout l'historique.")}

      {tab === "overview" && (<>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 22 }}>
        <StatCard label="Matchs" value={totalGames} />
        <StatCard label="Victoires" value={wins} accent="var(--green)" />
        {draws > 0 && <StatCard label="Nuls" value={draws} accent="var(--steel)" />}
        <StatCard label="Défaites" value={losses} accent="var(--red)" />
        <StatCard label="Taux de victoire" value={winRate + "%"} />
        <StatCard label="Trophées" value={palmares.length} accent="var(--gold)" />
      </div>

      <div className="vt-label" style={{ marginBottom: 8 }}>Forme récente</div>
      <div style={{ marginBottom: 22 }}><FormStrip form={form} /></div>

      <div className="vt-label" style={{ marginBottom: 4 }}>Évolution de l'Elo</div>
      <InfoTip label="Comment est tracée la courbe ?" style={{ marginBottom: 8 }}>
        Un point par match : l'Elo moyen des joueurs alignés avant le match, plus le gain ou la perte du match.
        Survole un point pour voir le match, clique pour l'ouvrir.
      </InfoTip>
      <div style={{ marginBottom: 22 }}>
        <LineChart points={eloSeries} format={(v) => String(Math.round(v))} color="var(--red)" reference={ELO_START} referenceLabel={`départ ${ELO_START}`} />
      </div>

      {(mapPool.best || mapPool.worst || mapPool.mostBanned) && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10, marginBottom: 10 }}>
          {[["Meilleure map", mapPool.best, "var(--green)"], ["Map la plus difficile", mapPool.worst, "var(--red)"]].filter(([, r]) => r).map(([label, r, c]) => (
            <div key={label} className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
              <div className="vt-label" style={{ marginBottom: 8 }}>{label}</div>
              <div className="vt-display" style={{ fontWeight: 700, fontSize: 20 }}><MapNameLink name={r.map} /></div>
              <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4 }}>
                <span className="vt-mono" style={{ color: c }}>{pctText(r.winRate)}</span> de victoires · {r.wins}-{r.played - r.wins} · {signed(r.roundDiff)} rounds
              </div>
            </div>
          ))}
          {mapPool.mostBanned && (
            <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
              <div className="vt-label" style={{ marginBottom: 8 }}>Map la plus bannie</div>
              <div className="vt-display" style={{ fontWeight: 700, fontSize: 20 }}><MapNameLink name={mapPool.mostBanned.map} /></div>
              <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4 }}>
                bannie {mapPool.mostBanned.bans} fois sur {mapPool.vetoMatches} veto{mapPool.vetoMatches > 1 ? "s" : ""} renseigné{mapPool.vetoMatches > 1 ? "s" : ""}
              </div>
            </div>
          )}
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10, marginBottom: 22 }}>
        <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
          <div className="vt-label" style={{ marginBottom: 8 }}>Plus gros gain Elo</div>
          {bestGain ? (
            <>
              <div className="vt-mono" style={{ color: "var(--green)", fontWeight: 700, fontSize: 20 }}>+{Math.round(bestGain.delta)}</div>
              <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 4 }}>vs {bestGain.opponentName} — {bestGain.tournamentName} · <MatchLink id={bestGain.matchId}>{bestGain.matchLabel}</MatchLink></div>
            </>
          ) : <div style={{ color: "var(--text-dim)", fontSize: 13 }}>Aucune victoire enregistrée.</div>}
        </div>
        <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
          <div className="vt-label" style={{ marginBottom: 8 }}>Plus grosse perte Elo</div>
          {worstLoss ? (
            <>
              <div className="vt-mono" style={{ color: "var(--red)", fontWeight: 700, fontSize: 20 }}>{Math.round(worstLoss.delta)}</div>
              <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 4 }}>vs {worstLoss.opponentName} — {worstLoss.tournamentName} · <MatchLink id={worstLoss.matchId}>{worstLoss.matchLabel}</MatchLink></div>
            </>
          ) : <div style={{ color: "var(--text-dim)", fontSize: 13 }}>Aucune défaite enregistrée.</div>}
        </div>
      </div>

      </>)}

      {tab === "players" && (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
        <div className="vt-label">
          Roster actif{entry.manualRoster && <span style={{ color: "var(--steel)", marginLeft: 8 }}>· corrigé à la main</span>}
        </div>
        {canEditRoster ? (
          <button className="vt-btn vt-cut-sm" style={{ padding: "5px 9px", fontSize: 11 }} onClick={() => setEditingRoster(true)}><UserCog size={12} /> Modifier le roster</button>
        ) : (
          <span style={{ fontSize: 11, color: "var(--text-dim)" }}>Correction manuelle disponible après le script SQL de l'étape C</span>
        )}
      </div>
      {active.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Aucun joueur.</div>
      ) : <MemberTable rows={active} active onOpenPlayer={onOpenPlayer} />}

      <div className="vt-label" style={{ marginBottom: 4 }}>Anciens joueurs ({former.length})</div>
      <InfoTip label="D'où viennent ces stats ?" style={{ marginBottom: 8 }}>
        Stats calculées uniquement sur leurs matchs avec {entry.name} ({ids ? "matchs de la période choisie" : "tous les matchs enregistrés"}).
      </InfoTip>
      {former.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Aucun ancien joueur.</div>
      ) : <MemberTable rows={former} detailed onOpenPlayer={onOpenPlayer} />}

      </>)}

      {tab === "performance" && (<>
      <div className="vt-label" style={{ marginBottom: 4 }}>Map pool</div>
      <InfoTip label="D'où viennent ces chiffres ?" style={{ marginBottom: 8 }}>
        Toutes les maps nommées des matchs de l'équipe. Pick / Ban : choix de l'équipe au veto ;
        Pick adv. / Ban adv. : choix de ses adversaires. Les vetos ne comptent que pour les matchs où ils ont été saisis
        ({periodInsights.mapPool.vetoMatches} match{periodInsights.mapPool.vetoMatches > 1 ? "s" : ""}).
      </InfoTip>
      <TeamMapPool pool={periodInsights.mapPool} />

      <div className="vt-label" style={{ marginBottom: 4 }}>Agents</div>
      <InfoTip label="D'où viennent ces chiffres ?" style={{ marginBottom: 8 }}>
        Part des maps où l'équipe a joué chaque agent et taux de victoire sur ces maps. Seules les {periodInsights.teamAgents.maps} map{periodInsights.teamAgents.maps > 1 ? "s" : ""} où les agents ont été saisis comptent.
      </InfoTip>
      <TeamAgentsSection data={periodInsights.teamAgents} teamLogos={teamLogos} />

      <div className="vt-label" style={{ marginBottom: 8 }}>Bilan par type de tournoi</div>
      <RecordByTypeTable rows={periodInsights.byType} />
      </>)}

      {tab === "history" && (<>
      <div className="vt-label" style={{ marginBottom: 8 }}>Palmarès</div>
      {palmares.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Aucun tournoi remporté pour l'instant.</div>
      ) : (
        <div className="vt-panel vt-cut" style={{ padding: 4, marginBottom: 22 }}>
          {[...palmares].sort((a, b) => (TROPHY_RANK[b.type] ?? 0) - (TROPHY_RANK[a.type] ?? 0) || String(b.date).localeCompare(String(a.date))).map((t, i, arr) => {
            const c = TROPHY_COLOR[t.type] || TROPHY_COLOR.Autre;
            return (
              <div key={t.tournamentId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "10px 16px", borderBottom: i < arr.length - 1 ? "1px solid var(--line)" : "none" }}>
                <span className="vt-display" style={{ fontWeight: 600, color: c, display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Trophy size={14} color={c} /> {t.type} — {t.tournamentName}
                  {t.date && <span className="vt-mono" style={{ fontSize: 11, color: "var(--text-dim)", fontWeight: 400 }}>{t.date.slice(0, 4)}</span>}
                </span>
                <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{t.playerIds.map(playerName).join(" · ")}</span>
              </div>
            );
          })}
        </div>
      )}

      <div className="vt-label" style={{ marginBottom: 4 }}>Légendes du club</div>
      <InfoTip label="Qui devient Légende ?" style={{ marginBottom: 8 }}>
        Trois chemins mènent au statut de Légende : une longévité exceptionnelle à elle seule, un gros
        palmarès avec une vraie durée dans l'équipe, ou un ensemble solide longévité + palmarès +
        performance. Les Figures historiques ont marqué l'équipe sans aller jusque-là.
      </InfoTip>
      {legends.length + historic.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Pas encore de légende ni de figure historique.</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 10, marginBottom: 22 }}>
          {[...legends, ...historic].map((m) => {
            const info = LEGEND_LEVELS[m.legend.level];
            return (
              <div key={m.id} className="vt-panel vt-cut-sm vt-row" style={{ padding: 14, cursor: "pointer", borderColor: m.legend.level === "legend" ? "var(--gold)" : undefined }} onClick={() => onOpenPlayer(m.id)}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
                  <span className="vt-display" style={{ fontWeight: 700, fontSize: 16 }}>{m.player?.name || "?"}</span>
                  <span className="vt-label" style={{ color: info.color, display: "inline-flex", alignItems: "center", gap: 4 }}>
                    {m.legend.level === "legend" && <Crown size={11} />}{info.label}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: "var(--text-dim)", marginBottom: 8 }}>
                  {formatPeriod(m.since, m.until, m.active)}{m.active ? " · dans le roster actuel" : ""}
                </div>
                {m.legend.reasons.map((reason) => (
                  <div key={reason} style={{ fontSize: 12, lineHeight: 1.6 }}>{reason}</div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      <div className="vt-label" style={{ marginBottom: 8 }}>Historique récent</div>
      {recent.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14 }}>Aucun événement enregistré.</div>
      ) : (
        <div className="vt-panel vt-cut" style={{ padding: 4 }}>
          {recent.map((h, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 16px", borderBottom: i < recent.length - 1 ? "1px solid var(--line)" : "none" }}>
              <div>
                {h.type === "trophy" ? (
                  <span className="vt-display" style={{ fontSize: 13, color: TROPHY_COLOR[h.tournamentType] || TROPHY_COLOR.Autre }}>
                    <Trophy size={12} style={{ display: "inline", marginRight: 5 }} />{h.tournamentType} — {h.tournamentName}
                  </span>
                ) : (
                  <span style={{ fontSize: 13 }}>
                    <ResultMark result={h.result} forfeit={h.walkover ? "walkover" : h.forfeit ? "abandon" : null} style={{ marginRight: 6 }} />
                    vs {h.opponentName} <span style={{ color: "var(--text-dim)" }}>— {h.tournamentName} · <MatchLink id={h.matchId}>{h.matchLabel}</MatchLink></span>
                  </span>
                )}
              </div>
              <span className="vt-mono" style={{ fontSize: 12, fontWeight: 700, color: h.delta >= 0 ? "var(--green)" : "var(--red)" }}>
                {h.delta >= 0 ? "+" : ""}{Math.round(h.delta)}
              </span>
            </div>
          ))}
        </div>
      )}

      </>)}

      {tab === "matches" && <TeamMatchesTab teamKey={teamKey} tournaments={tournaments} teamLogos={teamLogos} matchIds={ids} />}

      {tab === "best" && (
        <BestFiveSection teamKey={teamKey} members={data.members} agentPlays={agentPlays} teamLogos={teamLogos} onOpenPlayer={onOpenPlayer} />
      )}

      {editingRoster && (
        <RosterEditModal
          teamName={entry.name}
          organization={entry.organization}
          players={players}
          currentIds={active.map((r) => r.id)}
          onClose={() => setEditingRoster(false)}
          teamNames={orgNames(teamKey, tournaments, entry.organization)}
          onSave={(org, changes) => { onSaveOrganization(org, changes, orgNames(teamKey, tournaments, entry.organization)); setEditingRoster(false); }}
        />
      )}
      {headToHeadOpen && (
        <HeadToHeadModal teamKey={teamKey} tournaments={tournaments} players={players} organizations={organizations}
          teamLogos={teamLogos} onClose={() => setHeadToHeadOpen(false)} />
      )}
    </div>
  );
}

// list views keep their remembered scroll position; detail views always open at the top
const LIST_VIEWS = new Set(["leaderboard", "tournaments", "records", "teams", "agents", "maps"]);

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
function useAppNavigation(scrollPositions) {
  const [view, setViewState] = useState(() => hashToView(window.location.hash) || { name: "leaderboard" });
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
      if (restore !== null) window.scrollTo(0, restore);
      else if (LIST_VIEWS.has(view.name)) window.scrollTo(0, scrollPositions.current[view.name] || 0);
      else window.scrollTo(0, 0);
    });
    return () => cancelAnimationFrame(id);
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
      const next = hashToView(window.location.hash) || { name: "leaderboard" };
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
      n.entries[n.idx] = { scroll: 0, ...n.entries[n.idx], view: next };
      n.mode = "replace";
      setPreviousView(n.entries[n.idx - 1]?.view || null);
      setViewState((current) => (viewToHash(current) === viewToHash(next) ? current : next));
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
  // agents / maps ajoutés depuis l'appli ; la version force le recalcul des stats qui en dépendent
  const [gameSettings, setGameSettings] = useState({ agents: [], maps: [] });
  const [gameSettingsEnabled, setGameSettingsEnabled] = useState(false);
  const [gameDataVersion, setGameDataVersion] = useState(0);
  const [loaded, setLoaded] = useState(false);
  // l'historique (tournois, matchs) arrive après l'essentiel : en attendant, lecture seule
  const [historyLoaded, setHistoryLoaded] = useState(false);
  // échec du chargement : la modification reste bloquée tant qu'un nouvel essai n'a pas réussi
  // (sinon on pourrait réécrire la base à partir de données incomplètes)
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saveError, setSaveError] = useState("");
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const scrollPositions = useRef({ leaderboard: 0, tournaments: 0, records: 0, teams: 0, agents: 0, maps: 0 });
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
  // Une action complète = un seul lot, écrit d'un coup dans Supabase (tout ou rien)
  const persistBatch = (parts, context) => {
    const batch = makeBatch(parts);
    if (isEmptyBatch(batch)) return;
    persist(() => saveBatchDb(batch), context, batchKeys(batch));
  };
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
    if (!isEmptyBatch(batch)) persist(() => saveBatchDb(batch), "la nouvelle tentative de sauvegarde", batchKeys(batch));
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
    const raw = players.find((x) => x.id === p.id);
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
    const t = tournaments.find((x) => x.id === tournamentId);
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
      const tournament = tournaments.find((t) => t.id === tournamentId);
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
    const tournamentBefore = tournaments.find((t) => t.id === tournamentId);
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
    const tournament = tournaments.find((t) => t.id === tournamentId);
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
    const tournament = tournaments.find((t) => t.id === tournamentId);
    const next = tournament && moveMatch(tournament, matchId, dir);
    if (!next) return;
    const before = new Map(tournament.matches.map((m) => [m.id, m]));
    setTournaments((prev) => prev.map((t) => (t.id === tournamentId ? { ...t, matches: next } : t)));
    persistBatch({
      matchUpdates: next.filter((m) => before.get(m.id) !== m).map((m) => ({ tournamentId, matchId: m.id, order: m.order })),
    }, "l'ordre des matchs");
  };

  const finishTournament = (tournamentId, winnerTeamId) => {
    const tournament = tournaments.find((t) => t.id === tournamentId);
    if (!tournament) return;
    const winnerTeam = tournament.teams.find((t) => t.id === winnerTeamId);
    const updatedTournament = { ...tournament, winnerTeamId, finished: true };

    setTournaments((prev) => prev.map((t) => (t.id === tournamentId ? updatedTournament : t)));

    // vainqueur et trophées ensemble
    let changed = [];
    if (winnerTeam) {
      const trophy = { id: uid(), type: tournament.type, detail: tournament.name, tournamentId };
      const nextPlayers = players.map((p) => (
        winnerTeam.playerIds.includes(p.id) ? { ...p, trophies: [...(p.trophies || []), trophy] } : p
      ));
      setPlayers(nextPlayers);
      changed = changedPlayers(players, nextPlayers);
    }
    persistBatch({ tournaments: [updatedTournament], players: changed }, `la clôture du tournoi ${tournament.name}`);
    setModal(null);
  };

  const updateTournamentInfo = (tournamentId, updates) => {
    const tournament = tournaments.find((t) => t.id === tournamentId);
    if (!tournament) return;
    const oldWinnerId = tournament.winnerTeamId;
    const newWinnerId = updates.winnerTeamId !== undefined ? updates.winnerTeamId : oldWinnerId;
    const winnerChanged = tournament.finished && newWinnerId !== oldWinnerId;
    const typeOrNameChanged = updates.type !== tournament.type || updates.name !== tournament.name;
    const updatedTournament = { ...tournament, ...updates };

    setTournaments((prev) => prev.map((t) => (t.id === tournamentId ? updatedTournament : t)));
    let changed = [];

    if (tournament.finished) {
      let nextPlayers = players;
      if (winnerChanged) {
        const oldWinnerTeam = tournament.teams.find((x) => x.id === oldWinnerId);
        const newWinnerTeam = tournament.teams.find((x) => x.id === newWinnerId);
        nextPlayers = players.map((p) => {
          let trophies = p.trophies || [];
          if (oldWinnerTeam?.playerIds.includes(p.id)) trophies = trophies.filter((tr) => tr.tournamentId !== tournamentId);
          if (newWinnerTeam?.playerIds.includes(p.id)) trophies = [...trophies, { id: uid(), type: updates.type || tournament.type, detail: updates.name || tournament.name, tournamentId }];
          return { ...p, trophies };
        });
      } else if (typeOrNameChanged) {
        nextPlayers = players.map((p) => ({
          ...p,
          trophies: (p.trophies || []).map((tr) => (tr.tournamentId === tournamentId ? { ...tr, type: updates.type || tournament.type, detail: updates.name || tournament.name } : tr)),
        }));
      }

      if (nextPlayers !== players) {
        setPlayers(nextPlayers);
        changed = changedPlayers(players, nextPlayers);
      }
    }
    // le tournoi et les trophées des joueurs ensemble
    persistBatch({ tournaments: [updatedTournament], players: changed }, `la modification du tournoi ${tournament.name}`);
    setModal(null);
  };

  const toggleTeamEliminated = (tournamentId, teamId) => {
    const tournament = tournaments.find((t) => t.id === tournamentId);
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

  const filteredLeaderboardPlayers = useMemo(
    () => buildFilteredLeaderboardPlayers(displayPlayers, tournaments, dataFilters),
    [displayPlayers, tournaments, dataFilters]
  );

  const activePlayer = view.name === "player" ? displayPlayers.find((p) => p.id === view.id) : null;
  // the raw (non-overlaid) player — used for anything that can save, so the live MVP/MJ
  // snapshot never gets baked into real storage
  const rawActivePlayer = view.name === "player" ? players.find((p) => p.id === view.id) : null;
  const activePlayerId = view.name === "player" ? view.id : null;
  // sans Supabase configuré, rien ne s'enregistre de toute façon : on ne bloque pas l'interface
  // pendant le chargement de l'historique, rien n'est modifiable (les calculs seraient incomplets)
  const historyPending = !historyLoaded && !loadError;
  // modifier n'est possible qu'avec toutes les données chargées sans erreur
  const canEdit = (!supabase || Boolean(session)) && historyLoaded && !loadError;
  // une ligne par joueur et par map où son agent est connu (profils, rôles, agent habituel)
  const agentPlays = useMemo(() => collectAgentPlays(tournaments), [tournaments, gameDataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const iglStats = useMemo(() => collectIglStats(tournaments), [tournaments]);
  const activeClubStatuses = useMemo(
    () => (activePlayerId ? clubStatusesForPlayer(activePlayerId, tournaments, players, { organizations, playerElo }) : []),
    [activePlayerId, tournaments, players, organizations, playerElo],
  );
  const activeTournament = view.name === "tournament" ? tournaments.find((t) => t.id === view.id) : null;
  // tournoi du match ouvert dans la page Match (pour pouvoir le modifier depuis cette page)
  const matchTournament = view.name === "match" ? findMatch(tournaments, view.id)?.tournament || null : null;
  const fixTournament = fixSession ? tournaments.find((t) => t.id === fixSession.tournamentId) || null : null;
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
    const match = tournaments.find((t) => t.id === tournamentId)?.matches.find((m) => m.id === matchId);
    if (!match) return;
    setFixSession({ tournamentId, visited });
    setEditingMatch(match);
    setModal("addTournamentMatch");
  };
  const closeMatchEditor = () => { setModal(null); setEditingMatch(null); setFixSession(null); };
  // Nom d'une page pour le bouton retour : « Nova Esports · Matchs », « Masters 2024 »…
  const viewTitle = (v) => {
    const lists = { leaderboard: "Classement", tournaments: "Tournois", records: "Records", teams: "Équipes", agents: "Agents", maps: "Maps", quality: "Qualité des données", eloHistory: "Classement historique" };
    let title = lists[v.name] || "";
    if (v.name === "quality" && v.id) title = `Qualité · ${tournaments.find((t) => t.id === v.id)?.name || "tournoi"}`;
    if (v.name === "player") title = players.find((p) => p.id === v.id)?.name || "Joueur";
    if (v.name === "tournament") title = tournaments.find((t) => t.id === v.id)?.name || "Tournoi";
    if (v.name === "agent") title = v.agent;
    if (v.name === "map") title = v.map;
    if (v.name === "team") {
      let name = organizations.find((o) => o.id === v.key)?.name || "";
      if (!name) tournaments.forEach((t) => t.teams.forEach((team) => { if (orgKeyOf(team) === v.key) name = team.name; }));
      title = name || "Équipe";
    }
    if (v.name === "match") {
      const found = findMatch(tournaments, v.id);
      const teamName = (id) => found?.tournament.teams.find((x) => x.id === id)?.name || "?";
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
    <div className="vt-root" style={{ paddingBottom: 60 }}>
      <Styles />
      <ConfirmHost>
      <div style={{ maxWidth: 1450, margin: "0 auto", padding: "28px 20px" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14, marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className="vt-cut-sm" style={{ background: "var(--red)", width: 34, height: 34, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Swords size={18} color="#180508" />
            </div>
            <div>
              <div className="vt-display" style={{ fontSize: 24, fontWeight: 700, letterSpacing: "0.04em", lineHeight: 1 }}>VALTRACK</div>
              <div className="vt-label" style={{ color: "var(--text-dim)" }}>Registre de performances</div>
            </div>
          </div>
          <GlobalSearch players={players} tournaments={tournaments} organizations={organizations} onNavigate={(next) => setView(next)} gameDataVersion={gameDataVersion} />
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {!loaded && <Loader2 className="vt-mono" size={18} style={{ animation: "spin 1s linear infinite", color: "var(--text-dim)" }} />}
            <SaveStatus pending={pendingWrites} failed={failedCount} saved={hasSaved} onRetry={retryFailedWrites} />
            {supabase && (session ? (
              <>
                <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{session.user?.email}</span>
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

        {/* menu principal : défile horizontalement sur petit écran au lieu de déborder */}
        <nav className="vt-nav vt-scroll" style={{ display: "flex", gap: 8, marginBottom: 22, overflowX: "auto", paddingBottom: 2 }}>
          {[
            ["leaderboard", ["leaderboard", "player", "eloHistory"], <Award key="i" size={14} />, "Classement", backToLeaderboard],
            ["tournaments", ["tournaments", "tournament", "match", "quality"], <Trophy key="i" size={14} />, "Tournois", backToTournaments],
            ["records", ["records"], <Flame key="i" size={14} />, "Records", () => setView({ name: "records" })],
            ["teams", ["teams", "team"], <Shield key="i" size={14} />, "Équipes", () => setView({ name: "teams" })],
            ["agents", ["agents", "agent"], <Crosshair key="i" size={14} />, "Agents", () => setView({ name: "agents" })],
            ["maps", ["maps", "map"], <MapIcon key="i" size={14} />, "Maps", () => setView({ name: "maps" })],
          ].map(([id, views, icon, label, onClick]) => {
            const active = views.includes(view.name);
            return (
              <button key={id} className="vt-btn vt-cut-sm" onClick={onClick} aria-current={active ? "page" : undefined}
                style={{ flexShrink: 0, background: active ? "var(--panel-raised)" : "var(--panel)", borderColor: active ? "var(--steel)" : "var(--line)" }}>
                {icon} {label}
              </button>
            );
          })}
        </nav>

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
        {(historyLoaded || view.name === "leaderboard") && (<>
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
      </div>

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
          onSave={(updates) => updateTournamentInfo(activeTournament.id, updates)}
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
          onSave={(winnerTeamId) => finishTournament(activeTournament.id, winnerTeamId)}
        />
      )}
      </ConfirmHost>
    </div>
    </BackContext.Provider>
    </ViewContext.Provider>
    </NavigateContext.Provider>
    </CanEditContext.Provider>
  );
}
