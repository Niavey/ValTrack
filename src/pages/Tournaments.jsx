// Liste des tournois et page d'un tournoi.
import { useState, useMemo } from "react";
import { Crown, Trophy, Crosshair, ListPlus, GitBranch, Users, Flame, Shield, Map as MapIcon, ArrowUp, ArrowDown, Pencil } from "lucide-react";
import { collectMatchRecords } from "../domain/records.js";
import { chronologicalTournaments, orgKeyOf } from "../domain/elo.js";
import { matchCardData } from "../domain/matchCard.js";
import { ROLES, getMaps } from "../domain/valorant.js";
import { computeMapOverview } from "../domain/maps.js";
import { roleLabel, computeAgentOverview } from "../domain/agents.js";
import { isPlayedMap, substitutionSummary } from "../domain/participation.js";
import { moveAbility } from "../domain/matchOrder.js";
import { ModalShell, Field } from "../components/ui.jsx";
import DataTable from "../components/DataTable.jsx";
import { signColor } from "../domain/tableSort.js";
import { computeDataQuality } from "../domain/dataQuality.js";
import { buildBracket, parseStage, stageLabel } from "../domain/bracket.js";
import { PHASE_TEMPLATES, phasesOf, formatFromPhases, hasConfiguredPhases, formatTags, withPhaseIds, attachMatchesToPhases, phaseName } from "../domain/phases.js";
import { buildPhaseViews, legacyCoverage, hasPhasesContent, phaseChoices, pickPhaseChoice, phaseScopes, scopeTournament } from "../domain/phaseViews.js";
import { Collapsible, MatchList, MatchRow } from "../components/MatchList.jsx";
import { GslGroups, Gauntlet } from "../components/PhaseViews.jsx";
import { PhasesEditor } from "../components/PhasesEditor.jsx";
import { Bracket } from "../components/Bracket.jsx";
import { buildGroupStandings } from "../domain/groups.js";
import { GroupStandings } from "../components/GroupStandings.jsx";
import { buildSwissStandings } from "../domain/swiss.js";
import { SwissStandings } from "../components/SwissStandings.jsx";
import { computeTournamentPlayers, tournamentMvp, tournamentAllStar, TOURNAMENT_AWARDS_CONFIG, computeTournamentTeams } from "../domain/tournamentSummary.js";
import { teamNation } from "../domain/teamNation.js";
import { winnerChoices } from "../domain/tournamentTrophies.js";
import { winnersOf, winnerTeams, isTournamentWinner } from "../domain/winners.js";
import { TeamNation } from "../components/TeamNation.jsx";
import { uid, TROPHY_TYPES, TROPHY_COLOR, getLogo, STAT_FIELDS, fmtStat, round, computeDerived, hasStatValue, num, normPct, RECORD_FIELDS } from "../domain/stats.js";
import { useCanEdit, usePageTab, useNavigate, useViewParam, usePageState } from "../components/context.jsx";
import { BackButton, MatchLink, IglBadge, InfoTip, AgentTable, MapNameLink, RecordCard } from "../components/common.jsx";
import { averageCoverage, coverageColor, ratingFmt, signed } from "../components/format.js";

export function CreateTournamentModal({ onClose, onSave }) {
  const [name, setName] = useState("");
  const [type, setType] = useState(TROPHY_TYPES[0]);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [phases, setPhases] = useState(() => PHASE_TEMPLATES[0].phases.map((p) => ({ ...p })));

  return (
    <ModalShell title="Nouveau tournoi" onClose={onClose} wide>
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
      <div className="vt-label" style={{ margin: "14px 0 8px" }}>Phases</div>
      <PhasesEditor phases={phases} onChange={setPhases} />
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 8 }}>
        Tu ajoutes ensuite les matchs toi-même : l'éditeur de match ne propose que ces phases, et les tableaux
        (poules, arbre) sont construits d'après l'étiquette des matchs. La date sert à classer les tournois dans la liste.
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button
          className="vt-btn vt-btn-primary vt-cut-sm"
          onClick={() => { if (name.trim()) onSave({ id: uid(), name: name.trim(), type, date, format: formatFromPhases(phases), teams: [], matches: [], winnerTeamId: null, finished: false }); }}
        >
          Créer
        </button>
      </div>
    </ModalShell>
  );
}
// Choix des vainqueurs : une case par équipe (celles en lice d'abord, puis les éliminées). Plusieurs
// vainqueurs possibles (ex. un gagnant par groupe d'un qualifier) une fois le script
// etape-vainqueurs.sql exécuté ; sinon un seul.
function WinnerPicker({ teams, value, onChange, multiple }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (<>
    <div className="vt-panel vt-cut-sm vt-scroll" style={{ padding: "6px 10px", maxHeight: 220, overflowY: "auto" }}>
      {teams.length === 0 && <div style={{ fontSize: 13, color: "var(--text-dim)" }}>Aucune équipe inscrite.</div>}
      {winnerChoices(teams).map((t) => (
        <label key={t.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", fontSize: 14, cursor: "pointer" }}>
          <input type="checkbox" checked={value.includes(t.id)} onChange={() => toggle(t.id)} />
          <span>{t.name}</span>
          {t.eliminated && <span style={{ fontSize: 12, color: "var(--text-dim)" }}>(éliminée)</span>}
          {value.includes(t.id) && <Crown size={13} color="#E8B95E" />}
        </label>
      ))}
    </div>
    {!multiple && value.length > 1 && (
      <div style={{ fontSize: 12, color: "var(--red)", marginTop: 6 }}>
        Plusieurs vainqueurs : exécute d'abord supabase/etape-vainqueurs.sql dans Supabase (un seul vainqueur en attendant).
      </div>
    )}
  </>);
}
export function EditTournamentModal({ tournament, phaseLinkEnabled = false, multipleWinners = false, onClose, onSave }) {
  const [name, setName] = useState(tournament.name);
  const [type, setType] = useState(tournament.type);
  const [date, setDate] = useState(tournament.date || "");
  // chaque phase a son identifiant dès l'ouverture : la phase n° i du tournoi enregistré garde
  // l'id initialIds[i], même si elle est renommée ou déplacée dans l'éditeur
  const [initialIds] = useState(() => withPhaseIds(phasesOf(tournament)).map((p) => p.id));
  const [phases, setPhases] = useState(() => phasesOf(tournament).map((p, i) => ({ ...p, id: initialIds[i] })));
  const toAttach = useMemo(() => (phaseLinkEnabled ? attachMatchesToPhases(tournament, initialIds) : []), [phaseLinkEnabled, tournament, initialIds]);
  const [attach, setAttach] = useState(true);
  const [winnerIds, setWinnerIds] = useState(() => winnersOf(tournament));
  const tooManyWinners = !multipleWinners && winnerIds.length > 1;

  return (
    <ModalShell title={`Modifier — ${tournament.name}`} onClose={onClose} wide>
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
      <div className="vt-label" style={{ margin: "14px 0 8px" }}>Phases</div>
      <PhasesEditor phases={phases} onChange={setPhases} />
      {!hasConfiguredPhases(tournament) && (
        <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 6 }}>Phases pré-remplies d'après l'ancien format du tournoi : ajuste-les puis enregistre.</div>
      )}
      {toAttach.length > 0 && (
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, marginTop: 10, cursor: "pointer" }}>
          <input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} style={{ marginTop: 3 }} />
          <span>
            Rattacher les matchs aux phases ({toAttach.length} match{toAttach.length > 1 ? "s" : ""})
            <span style={{ display: "block", fontSize: 12, color: "var(--text-dim)" }}>
              Enregistre la phase actuelle de chaque match : ils restent ensuite à leur place même si tu renommes ou déplaces une phase.
            </span>
          </span>
        </label>
      )}
      <div style={{ height: 12 }} />

      {tournament.finished && (
        <Field label={multipleWinners ? "Équipes gagnantes (une ou plusieurs)" : "Équipe gagnante"}>
          <WinnerPicker teams={tournament.teams} value={winnerIds} onChange={setWinnerIds} multiple={multipleWinners} />
          <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4 }}>
            Changer les vainqueurs met à jour automatiquement les trophées des joueurs concernés.
          </div>
        </Field>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button
          className="vt-btn vt-btn-primary vt-cut-sm" disabled={tooManyWinners}
          onClick={() => {
            if (!name.trim() || tooManyWinners) return;
            onSave({ name: name.trim(), type, date, format: formatFromPhases(phases), ...(tournament.finished ? { winnerTeamIds: winnerIds } : {}) },
              attach ? toAttach : []);
          }}
        >
          Enregistrer
        </button>
      </div>
    </ModalShell>
  );
}
export function FinishTournamentModal({ tournament, multipleWinners = false, onClose, onSave }) {
  const [winnerIds, setWinnerIds] = useState([]);
  const valid = winnerIds.length > 0 && (multipleWinners || winnerIds.length === 1);
  return (
    <ModalShell title={`Terminer — ${tournament.name}`} onClose={onClose}>
      <Field label={multipleWinners ? "Équipes gagnantes * (une ou plusieurs)" : "Équipe gagnante *"}>
        <WinnerPicker teams={tournament.teams} value={winnerIds} onChange={setWinnerIds} multiple={multipleWinners} />
      </Field>
      <div style={{ fontSize: 13, color: "var(--text-dim)" }}>
        Chaque joueur {multipleWinners ? "des équipes gagnantes" : "de l'équipe gagnante"} recevra automatiquement un trophée
        « {tournament.type} — {tournament.name} » sur son profil.
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button className="vt-btn vt-btn-primary vt-cut-sm" disabled={!valid} onClick={() => { if (valid) onSave(winnerIds); }}>
          <Crown size={14} /> {winnerIds.length > 1 ? "Valider les vainqueurs" : "Valider le vainqueur"}
        </button>
      </div>
    </ModalShell>
  );
}
export function TournamentsList({ tournaments, onOpen, teamLogos }) {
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
        // plusieurs vainqueurs possibles : logo du premier, noms de tous
        const winners = winnerTeams(t);
        const winner = winners.length ? { ...winners[0], name: winners.map((x) => x.name).join(" · ") } : null;
        const logo = winners.length ? getLogo(teamLogos, winners[0].name) : null;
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
  ["bracket", "Phases", GitBranch],
  ["players", "Joueurs", Users],
  ["teams", "Équipes", Shield],
  ["agents", "Agents", Crosshair],
  ["maps", "Maps", MapIcon],
  ["records", "Records", Flame],
];
export function TournamentDetail({ tournament, tournaments, players, agentPlays = [], teamLogos, onBack, onOpenPlayer, onOpenTeam, onOpenQuality, onAddTeam, onEditTeam, onAddMatch, onEditMatch, onApplyMatch, onFinish, onEditInfo, onToggleEliminated, onMoveMatch }) {
  const canEdit = useCanEdit();
  const [requestedTab, setTab] = usePageTab("tournament");
  // onglet Phases seulement s'il a quelque chose à montrer (simple lecture des étiquettes) ;
  // les arbres, poules et phases ne sont calculés qu'à l'ouverture de l'onglet
  const hasPhasesTab = useMemo(() => hasPhasesContent(tournament), [tournament]);
  // tournoi terminé : un visiteur consulte les matchs dans l'onglet Phases (qui les montre tous,
  // classés ou non) ; un éditeur garde l'onglet Matchs (ordre, ajout aux stats carrière)
  const hideMatches = tournament.finished && hasPhasesTab && !canEdit;
  const tabs = TOURNAMENT_TABS.filter(([id]) => (id !== "bracket" || hasPhasesTab) && (id !== "matches" || !hideMatches));
  const tab = tabs.some(([id]) => id === requestedTab) ? requestedTab : "overview";
  const typeColor = TROPHY_COLOR[tournament.type] || TROPHY_COLOR.Autre;
  // calculs propres à un onglet : seulement quand il est affiché
  const quality = useMemo(() => (tab === "overview" ? computeDataQuality([tournament]) : null), [tab, tournament]);
  const completeness = quality ? averageCoverage(quality) : null;
  const toComplete = quality ? new Set(quality.issues.map((i) => i.matchId)).size : 0;
  const moves = useMemo(() => (tab === "matches" ? moveAbility(tournament) : new Map()), [tab, tournament]);
  // stats par phase : même phase choisie d'un onglet à l'autre, retrouvée en revenant sur la page
  const statsTab = ["players", "teams", "agents", "maps", "records"].includes(tab);
  const scopes = useMemo(() => (statsTab ? phaseScopes(tournament) : []), [statsTab, tournament]);
  const [storedScope, setScopeKey] = usePageState("stats-phase", "all");
  const scopeKey = scopes.some((s) => s.key === storedScope) ? storedScope : "all";
  const scoped = useMemo(() => scopeTournament(tournament, scopes, scopeKey), [tournament, scopes, scopeKey]);
  const openTeam = onOpenTeam ? (teamId) => {
    const team = tournament.teams.find((x) => x.id === teamId);
    if (team) onOpenTeam(orgKeyOf(team));
  } : undefined;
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
              {formatTags(tournament).map((tag) => <span key={tag} className="vt-label">{tag}</span>)}
              {tournament.finished ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--gold)", fontSize: 13 }}>
                  <Crown size={13} /> Terminé — {winnerTeams(tournament).map((t) => t.name).join(" · ")}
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
        {tabs.map(([id, label, Icon]) => (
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
              const isWinner = isTournamentWinner(tournament, team.id);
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
              const card = matchCardData(tournament, m);
              const stage = parseStage(m.label);
              return (
                <div key={m.id} style={{ padding: "12px 16px", borderBottom: i < arr.length - 1 ? "1px solid var(--line)" : "none", display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ flex: "1 1 320px", minWidth: 0, maxWidth: 560 }}>
                    <MatchRow game={card} teamLogos={teamLogos} align="left" onOpenTeam={openTeam}
                      meta={<>
                        <MatchLink id={m.id}>{m.label || "Match"}</MatchLink>
                        {stage.stage !== "group" && (
                          <span className="vt-label" title="Phase reconnue dans l'arbre de la phase finale"
                            style={{ marginLeft: 8, padding: "1px 6px", border: "1px solid var(--line)", color: "var(--steel)", fontSize: 10 }}>{stageLabel(stage)}</span>
                        )}
                        {m.date && m.date !== tournament.date && <span className="vt-mono" style={{ marginLeft: 8 }}>{m.date}</span>}
                      </>} />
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
                          disabled={!moves.get(m.id)?.later} onClick={() => onMoveMatch(m.id, 1)}><ArrowUp size={12} /></button>
                        <button className="vt-btn vt-cut-sm" style={{ padding: "5px 6px" }} title="Plus tôt (descendre)" aria-label={`Placer ${m.label} plus tôt`}
                          disabled={!moves.get(m.id)?.earlier} onClick={() => onMoveMatch(m.id, -1)}><ArrowDown size={12} /></button>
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

      {statsTab && scopes.length > 1 && (
        <PhaseNav label="Stats par phase" choices={scopes.map((c) => ({ ...c, issueCount: 0 }))} value={scopeKey} onChange={setScopeKey}
          allFirst allLabel="Tout le tournoi" allDetail={`${tournament.matches.length} match${tournament.matches.length > 1 ? "s" : ""}`} />
      )}
      {tab === "players" && <TournamentPlayersTab tournament={scoped} players={players} onOpenPlayer={onOpenPlayer} />}
      {tab === "teams" && <TournamentTeamsTab tournament={scoped} tournaments={tournaments} players={players} teamLogos={teamLogos} onOpenTeam={onOpenTeam} phaseOnly={scoped !== tournament} />}
      {tab === "agents" && <TournamentAgentsTab tournament={scoped} players={players} teamLogos={teamLogos} />}
      {tab === "maps" && <TournamentMapsTab tournament={scoped} />}
      {tab === "bracket" && (
        <TournamentPhasesTab tournament={tournament} players={players} teamLogos={teamLogos} onOpenTeam={onOpenTeam ? (teamId) => {
          const team = tournament.teams.find((x) => x.id === teamId);
          if (team) onOpenTeam(orgKeyOf(team));
        } : undefined} />
      )}
      {tab === "records" && <TournamentRecordsTab tournament={scoped} players={players} />}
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
            <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 10 }}>{mvp.teamName} · {mvp.matches} match{mvp.matches > 1 ? "s" : ""}</div>
            {[["Rating", "rating"], ["ACS", "acs"], ["KAST", "kast"]].map(([label, key]) => (
              <div key={key} style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span>{label}</span><strong className="vt-mono">{statText(mvp.stats, key)}</strong></div>
            ))}
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span>K/D</span><strong className="vt-mono">{round(computeDerived(mvp.stats).kd, 2)}</strong></div>
          </>) : (
            <div style={{ color: "var(--text-dim)", fontSize: 13 }}>
              {winnersOf(tournament).length ? "Aucun joueur des vainqueurs n'a de Rating saisi sur assez de matchs." : "Désigné quand le tournoi a un vainqueur : le meilleur Rating de l'équipe qui gagne."}
            </div>
          )}
        </div>
        <div style={{ flex: "999 1 320px" }}>
          <div className="vt-section" style={{ marginBottom: 8 }}>Équipe-type du tournoi</div>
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
    <DataTable label="Joueurs du tournoi" columnsId="tournoi-joueurs" exportName={`${tournament.name} joueurs`} rows={rows} rowKey={(r) => r.id} onRowClick={(r) => onOpenPlayer(r.id)} minWidth={820}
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
        { key: "kill", label: "K / D / A", title: "Kills / deaths / assists (trié par kills)", exportValue: (r) => (r.kill === null ? "" : `${num(r.stats.kill)} / ${num(r.stats.death)} / ${num(r.stats.assist)}`), render: (r) => (r.kill === null ? <span style={{ color: "var(--text-dim)" }}>—</span> : `${num(r.stats.kill)} / ${num(r.stats.death)} / ${num(r.stats.assist)}`) },
        { key: "fkDiff", label: "FK − FD", title: "First kills moins first deaths", format: (v) => signed(v), color: (r) => signColor(r.fkDiff) },
      ]} />
  );
}
// onglet Phases : une section par phase réglée, dans l'ordre ; sinon poules puis arbre d'après les étiquettes
// navigation de l'onglet Phases : une puce par phase (nom, format, matchs, avertissements) + « Toutes »
function PhaseNav({ choices, value, onChange, allLabel = "Toutes", allDetail = "toutes les phases", allFirst = false, label = "Phases du tournoi" }) {
  const chip = (key, label, detail, extra) => {
    const active = value === key;
    return (
      <button key={key} type="button" aria-pressed={active} onClick={() => onChange(key)} className="vt-cut-sm"
        style={{ flex: "0 0 auto", display: "grid", gap: 2, textAlign: "left", padding: "7px 12px", cursor: "pointer", background: active ? "var(--panel-raised)" : "transparent", border: `1px solid ${active ? "var(--red)" : "var(--line)"}`, color: "var(--text)" }}>
        <span className="vt-display" style={{ fontSize: 13, fontWeight: 700, textTransform: "uppercase", whiteSpace: "nowrap" }}>{label}{extra}</span>
        {detail && <span style={{ fontSize: 11, color: "var(--text-dim)", whiteSpace: "nowrap" }}>{detail}</span>}
      </button>
    );
  };
  return (
    <nav aria-label={label} style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4, marginBottom: 16 }}>
      {allFirst && chip("all", allLabel, allDetail)}
      {choices.map((c) => chip(c.key, c.label, `${c.detail} · ${c.matchCount} match${c.matchCount > 1 ? "s" : ""}`,
        c.issueCount > 0 && <span title={`${c.issueCount} point(s) à vérifier`} style={{ marginLeft: 6, color: "var(--gold)" }}>⚠ {c.issueCount}</span>))}
      {!allFirst && chip("all", allLabel, allDetail)}
    </nav>
  );
}
// avertissements d'une phase (contrôle des formats) : les 4 premiers, les autres sur demande
function IssueList({ issues }) {
  const [all, setAll] = useState(false);
  const shown = all ? issues : issues.slice(0, 4);
  return (
    <div role="alert" style={{ fontSize: 12, color: "var(--gold)", margin: "-4px 0 10px", display: "grid", gap: 3 }}>
      {shown.map((text) => <span key={text}>⚠ {text}</span>)}
      {issues.length > 4 && (
        <button type="button" className="vt-link" onClick={() => setAll(!all)} style={{ justifySelf: "start", background: "none", border: "none", padding: 0, fontSize: 12, cursor: "pointer", color: "var(--steel)" }}>
          {all ? "Réduire" : `Voir les ${issues.length - 4} autres`}
        </button>
      )}
    </div>
  );
}
function PhaseHeading({ heading, detail }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", margin: "4px 0 10px" }}>
      <span className="vt-display" style={{ fontWeight: 700, fontSize: 18, textTransform: "uppercase" }}>{heading}</span>
      <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{detail}</span>
    </div>
  );
}
const EMPTY_TEXT = {
  groups: "Aucun match de poule pour l'instant : ajoute un match et choisis cette phase dans le menu « Phase » (« Poule A — J1 »…).",
  gsl: "Aucun match de groupe pour l'instant : ajoute un match et choisis cette phase dans le menu « Phase » (« Groupe A — Ouverture 1 »…).",
  swiss: "Aucun match de phase suisse pour l'instant : ajoute un match et choisis cette phase dans le menu « Phase » (« Suisse — Ronde 1 »…).",
  bracket: "Aucun match d'élimination pour l'instant : l'arbre se construit à mesure que tu ajoutes les matchs de cette phase (« Demi-finale 1 », « Upper Round 1 »…).",
  gauntlet: "Aucun match pour l'instant : ajoute les matchs de l'échelle dans l'ordre (« Match 1 », « Match 2 »…).",
};
function TournamentPhasesTab({ tournament, players, teamLogos, onOpenTeam }) {
  // phases réglées : une vue par phase ; sinon l'ancien affichage (arbre, poules, suisse d'après les étiquettes)
  const phaseViews = useMemo(() => (hasConfiguredPhases(tournament) ? buildPhaseViews(tournament, players) : null), [tournament, players]);
  const legacy = useMemo(() => (phaseViews ? null : {
    bracket: buildBracket(tournament), groups: buildGroupStandings(tournament, players), swiss: buildSwissStandings(tournament, players),
  }), [phaseViews, tournament, players]);
  const { bracket, groups, swiss } = legacy || {};
  const coverage = useMemo(() => phaseViews || legacyCoverage(tournament, legacy), [phaseViews, tournament, legacy]);
  // navigation : une puce par phase (la plus récente d'abord) ; choix gardé au retour d'un match
  const choices = useMemo(() => phaseChoices(phaseViews, legacy), [phaseViews, legacy]);
  const [storedChoice, setChoice] = useViewParam("phase");
  const choice = pickPhaseChoice(choices, storedChoice);
  const showAll = choice === "all";
  const nav = choices.length > 1 && <PhaseNav choices={choices} value={choice} onChange={setChoice} />;
  // matchs affichés par aucune phase (étiquette non reconnue, match en trop d'un groupe) : en haut, signalés
  const unclassified = coverage.unclassified.length > 0 && (
    <section className="vt-panel vt-cut-sm" style={{ padding: "12px 14px", marginBottom: 18, borderColor: "var(--gold)" }}>
      <div role="alert" style={{ fontSize: 13, color: "var(--gold)", marginBottom: 6 }}>
        ⚠ {coverage.unclassified.length} match{coverage.unclassified.length > 1 ? "s" : ""} n'apparai{coverage.unclassified.length > 1 ? "ssent" : "t"} dans aucune phase :
        étiquette non reconnue, rôle déjà pris dans un groupe, ou phase supprimée. Corrige le match depuis sa page (menu « Phase »).
      </div>
      <div className="vt-label" style={{ marginBottom: 2 }}>Matchs non classés ({coverage.unclassified.length})</div>
      <MatchList games={coverage.unclassified} teamLogos={teamLogos} onOpenTeam={onOpenTeam} />
    </section>
  );
  const allMatches = coverage.all.length > 0 && (
    <Collapsible storageKey={`${tournament.id}:all`} title={`Tous les matchs (${coverage.all.length})`}
      style={{ border: "1px solid var(--line)", marginTop: 12 }}>
      <div style={{ padding: "0 12px 10px" }}><MatchList games={coverage.all} teamLogos={teamLogos} onOpenTeam={onOpenTeam} /></div>
    </Collapsible>
  );
  const empty = (text) => <div className="vt-panel vt-cut-sm" style={{ padding: 14, fontSize: 13, color: "var(--text-dim)", marginBottom: 24 }}>{text}</div>;
  const swissView = (data) => <SwissStandings swiss={data} teamLogos={teamLogos} onOpenTeam={onOpenTeam} exportName={tournament.name} />;
  if (!phaseViews) {
    // la phase la plus récente en haut : phase finale, puis poules, puis phase suisse
    const on = (key) => showAll || choice === key;
    return (<>
      {unclassified}
      {nav}
      {bracket.count > 0 && on("bracket") && (<>
        {showAll && (groups.length > 0 || swiss) && <div className="vt-label" style={{ marginBottom: 8 }}>Phase finale</div>}
        <Bracket bracket={bracket} teamLogos={teamLogos} onOpenTeam={onOpenTeam} />
      </>)}
      {groups.length > 0 && on("groups") && <GroupStandings groups={groups} teamLogos={teamLogos} exportName={tournament.name} onOpenTeam={onOpenTeam} storageKey={`${tournament.id}:pools`} />}
      {swiss && on("swiss") && (<>{showAll && <div className="vt-label" style={{ marginBottom: 8 }}>Phase suisse</div>}{swissView(swiss)}</>)}
      {allMatches}
    </>);
  }
  const { phases, orphans } = phaseViews;
  const content = (v) => {
    if (v.kind === "gsl") return v.data.length ? <GslGroups groups={v.data} teamLogos={teamLogos} onOpenTeam={onOpenTeam} /> : empty(EMPTY_TEXT.gsl);
    if (v.kind === "groups") return v.data.length ? <GroupStandings groups={v.data} teamLogos={teamLogos} exportName={`${tournament.name} ${v.heading}`} onOpenTeam={onOpenTeam} heading={null} storageKey={`${tournament.id}:${v.index}`} /> : empty(EMPTY_TEXT.groups);
    if (v.kind === "swiss") return v.data ? swissView(v.data) : empty(EMPTY_TEXT.swiss);
    if (v.kind === "gauntlet") return v.data.steps.length ? <Gauntlet gauntlet={v.data} teamLogos={teamLogos} onOpenTeam={onOpenTeam} /> : empty(EMPTY_TEXT.gauntlet);
    return v.data.count > 0 ? <Bracket bracket={v.data} teamLogos={teamLogos} onOpenTeam={onOpenTeam} /> : empty(EMPTY_TEXT.bracket);
  };
  // matchs dont l'étiquette ne correspond à aucune phase réglée : toujours affichés, à la fin
  const orphanTitle = (text) => <div className="vt-label" style={{ margin: "4px 0 8px", color: "var(--gold)" }}>{text}</div>;
  // la phase la plus récente en haut
  // récapitulatif du contrôle des formats
  const issueTotal = phaseViews.matchIssues.length + phases.reduce((n, v) => n + v.issueCount, 0);
  const checks = issueTotal > 0 && (
    <section className="vt-panel vt-cut-sm" style={{ padding: "12px 14px", marginBottom: 18 }}>
      <div style={{ fontSize: 13, color: "var(--gold)", marginBottom: phaseViews.matchIssues.length ? 6 : 0 }}>
        ⚠ {issueTotal} point{issueTotal > 1 ? "s" : ""} à vérifier dans le format du tournoi
        {phases.some((v) => v.issueCount) && <> : {phases.filter((v) => v.issueCount).map((v) => `${phaseName(v.phase, v.index)} (${v.issueCount})`).join(", ")}</>}.
        <span style={{ color: "var(--text-dim)" }}> Simples avertissements : rien n'est bloqué ni modifié.</span>
      </div>
      {phaseViews.matchIssues.length > 0 && <IssueList issues={phaseViews.matchIssues} />}
    </section>
  );
  return (<>
    {checks}
    {unclassified}
    {nav}
    {[...phases].reverse().filter((v) => showAll || choice === (v.phase.id || `n${v.index}`)).map((v) => (
      <section key={v.index} style={{ marginBottom: 12 }}>
        <PhaseHeading heading={v.heading} detail={v.detail} />
        {v.issues.length > 0 && <IssueList issues={v.issues} />}
        {content(v)}
      </section>
    ))}
    {orphans.swiss && <section style={{ marginBottom: 12 }}>{orphanTitle("Matchs de phase suisse (aucune phase suisse dans les réglages du tournoi)")}{swissView(orphans.swiss)}</section>}
    {orphans.groups.length > 0 && (
      <section style={{ marginBottom: 12 }}>
        {orphanTitle("Matchs de poule (aucune phase de poules dans les réglages du tournoi)")}
        <GroupStandings groups={orphans.groups} teamLogos={teamLogos} exportName={tournament.name} onOpenTeam={onOpenTeam} heading={null} />
      </section>
    )}
    {orphans.bracket.count > 0 && <section style={{ marginBottom: 12 }}>{orphanTitle("Matchs d'élimination (aucune phase d'élimination dans les réglages du tournoi)")}<Bracket bracket={orphans.bracket} teamLogos={teamLogos} onOpenTeam={onOpenTeam} /></section>}
    {allMatches}
  </>);
}
function TournamentTeamsTab({ tournament, tournaments, players = [], teamLogos, onOpenTeam, phaseOnly = false }) {
  // phase seule : seulement les équipes qui y ont joué ; pays d'après l'effectif dans ce tournoi
  const rows = useMemo(() => {
    const playersById = new Map(players.map((p) => [p.id, p]));
    return computeTournamentTeams(tournament, tournaments).filter((r) => !phaseOnly || r.matches > 0).map((r, i) => ({
      ...r, rank: i, maps: r.mapsWon - r.mapsLost,
      nation: teamNation(tournament.teams.find((x) => x.id === r.id), playersById),
    }));
  }, [tournament, tournaments, players, phaseOnly]);
  const hasNation = rows.some((r) => r.nation);
  return (
    <DataTable label="Équipes du tournoi" columnsId="tournoi-equipes" exportName={`${tournament.name} équipes`} rows={rows} rowKey={(r) => r.id} onRowClick={onOpenTeam ? (r) => onOpenTeam(r.orgKey) : undefined} minWidth={680}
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
        ...(hasNation ? [{ key: "nation", label: "Pays / région", align: "left", defaultDir: "asc", value: (r) => r.nation?.label || "", render: (r) => <TeamNation nation={r.nation} /> }] : []),
        { key: "wins", label: "Victoires", strong: true },
        ...(rows.some((r) => r.draws) ? [{ key: "draws", label: "Nuls" }] : []),
        { key: "losses", label: "Défaites" },
        ...(rows.some((r) => r.forfeits) ? [{ key: "forfeits", label: "FF", title: "Matchs gagnés ou perdus par forfait (sans map jouée)", format: (v) => v || "—" }] : []),
        { key: "maps", label: "Maps", title: "Maps gagnées - perdues (trié par différence)", exportValue: (r) => `${r.mapsWon}–${r.mapsLost}`, render: (r) => `${r.mapsWon}-${r.mapsLost}` },
        { key: "roundsFor", label: "Rounds", title: "Rounds gagnés - perdus", exportValue: (r) => `${r.roundsFor}–${r.roundsAgainst}`, render: (r) => `${r.roundsFor}-${r.roundsAgainst}` },
        { key: "roundDiff", label: "Diff.", title: "Différence de rounds", format: (v) => signed(v), color: (r) => signColor(r.roundDiff) },
        { key: "eloChange", label: "Elo", title: "Elo gagné ou perdu pendant le tournoi", value: (r) => (r.matches ? r.eloChange : null), format: (v) => signed(v), color: (r) => signColor(r.eloChange) },
      ]} />
  );
}
function TournamentAgentsTab({ tournament, players, teamLogos }) {
  const navigate = useNavigate();
  const overview = useMemo(() => computeAgentOverview([tournament]), [tournament]);
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
  return <AgentTable overview={overview} teamLogos={teamLogos} nameOf={nameOf} onOpen={(a) => navigate({ name: "agent", agent: a })} exportName={`${tournament.name} agents`}
    footer={`Sur les ${overview.totalMaps} map${overview.totalMaps > 1 ? "s" : ""} du tournoi où les agents ont été saisis.`}
    empty="Aucun agent saisi dans ce tournoi." />;
}
function TournamentMapsTab({ tournament }) {
  const overview = useMemo(() => computeMapOverview([tournament], getMaps()), [tournament]);
  const maps = overview.maps.filter((m) => m.played || m.picks || m.bans);
  return (
    <DataTable label="Maps du tournoi" columnsId="tournoi-maps" exportName={`${tournament.name} maps`} rows={maps} rowKey={(m) => m.map} minWidth={620} initialSort={{ key: "played", dir: "desc" }}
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
      <div className="vt-section" style={{ marginBottom: 8 }}>Records sur un match · {label}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10 }}>
        {RECORD_FIELDS.map((f) => <RecordCard key={f.key} field={f} entries={entries} />)}
      </div>
    </div>
  ));
}
