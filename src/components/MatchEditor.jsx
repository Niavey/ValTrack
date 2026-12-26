import { useState, useEffect } from "react";
import { Plus, Trash2, X, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { ModalShell, Field, AgentFace } from "./ui.jsx";
import { focusNextInput, useConfirm } from "./uiHelpers.js";
import { uid, num, STAT_LABELS, MATCH_INPUT_FIELDS } from "../domain/stats.js";
import { ROLES, canonicalAgent, agentRole, agentLogoKey, getAgents, getMaps } from "../domain/valorant.js";
import { isPlayedMap, compactLineups, substitutionSummary, unknownSidePlayers } from "../domain/participation.js";
import { getMatchIgl, effectiveMatchIgl, IGL_UNKNOWN } from "../domain/igl.js";
import { draftKey, readDraft, writeDraft, clearDraft } from "../domain/matchDraft.js";
import { deriveMatchForm, matchFormProgress, buildMatchPayload } from "../domain/matchForm.js";
import { parseStage, stageLabel } from "../domain/bracket.js";
import { matchPhaseMenu, resolveMatchPhase, matchLabelFor, poolChoices, bestOfFor, mapsToWin, phaseIdAt, phasesOf, matchPhaseOf } from "../domain/phases.js";

// stats entered per player, excluding maps/round which are now derived once from the map scores
const TOURNAMENT_PLAYER_FIELDS = MATCH_INPUT_FIELDS.filter((k) => k !== "maps" && k !== "round");

const STEPS = [
  { id: "match", label: "Match" },
  { id: "maps", label: "Maps" },
  { id: "lineups", label: "Compos & agents" },
  { id: "stats", label: "Stats" },
  { id: "recap", label: "Récap" },
];

// nom de la map : liste des maps connues + saisie libre ("Autre…")
function MapNameInput({ value, onChange }) {
  const known = !value || getMaps().includes(value);
  const [custom, setCustom] = useState(!known);
  if (custom) {
    return (
      <input className="vt-input" style={{ width: 110, padding: "7px 8px" }} placeholder="Nom de la map" value={value}
        onChange={(e) => onChange(e.target.value)} onBlur={() => { if (!value) setCustom(false); }} autoFocus={!value} />
    );
  }
  return (
    <select className="vt-select" style={{ width: 110, padding: "7px 8px", color: value ? undefined : "var(--text-dim)" }} value={value}
      onChange={(e) => { if (e.target.value === "__other") { setCustom(true); onChange(""); } else onChange(e.target.value); }}>
      <option value="">Map ?</option>
      {getMaps().map((name) => <option key={name} value={name}>{name}</option>)}
      <option value="__other">Autre…</option>
    </select>
  );
}

function RosterPicker({ team, players, selected, onToggle, hint }) {
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 6 }}>
        {hint ?? <>Effectif de {team.playerIds.length} joueurs — sélectionne les 5 qui commencent le match.
        Les remplacements se règlent ensuite map par map (étape « Compos & agents »).</>}
      </div>
      <div className="vt-panel vt-cut-sm" style={{ display: "flex", flexWrap: "wrap", gap: 4, padding: 8 }}>
        {team.playerIds.map((id) => {
          const p = players.find((x) => x.id === id);
          if (!p) return null;
          const on = selected.includes(id);
          return (
            <button
              type="button" key={id} onClick={() => onToggle(id)} className="vt-cut-sm" aria-pressed={on}
              style={{
                padding: "5px 10px", fontSize: 12, cursor: "pointer",
                border: "1px solid " + (on ? "var(--red)" : "var(--line)"),
                background: on ? "var(--red-dim)" : "var(--panel-raised)",
                color: on ? "var(--text)" : "var(--text-dim)",
              }}
            >
              {p.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Pastilles d'étapes : numéro, nom, avancement ; toutes cliquables
function Stepper({ step, onStep, progress }) {
  const status = {
    match: progress.match.done ? "ok" : "",
    maps: progress.maps.count ? `${progress.maps.count} map${progress.maps.count > 1 ? "s" : ""}` : "",
    lineups: progress.lineups.total ? `${progress.lineups.filled}/${progress.lineups.total}` : "",
    stats: progress.stats.total ? `${progress.stats.filled}/${progress.stats.total}` : "",
    recap: "",
  };
  return (
    <div className="vt-scroll" style={{ display: "flex", gap: 4, padding: "10px 16px", overflowX: "auto" }}>
      {STEPS.map((s, i) => {
        const active = s.id === step;
        const done = s.id !== "recap" && progress[s.id]?.done;
        return (
          <button key={s.id} type="button" onClick={() => onStep(s.id)} aria-current={active ? "step" : undefined}
            className="vt-cut-sm"
            style={{
              flexShrink: 0, display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", cursor: "pointer",
              background: active ? "var(--panel-raised)" : "transparent",
              border: "1px solid " + (active ? "var(--steel)" : "transparent"),
              color: active ? "var(--text)" : "var(--text-dim)",
            }}>
            <span className="vt-mono" style={{
              width: 20, height: 20, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700,
              background: done ? "var(--green)" : active ? "var(--red)" : "var(--panel-raised)", color: done || active ? "#0A0E13" : "var(--text-dim)",
            }}>
              {done ? <Check size={12} /> : i + 1}
            </span>
            <span className="vt-display" style={{ fontWeight: 600, fontSize: 13, letterSpacing: "0.04em", textTransform: "uppercase", whiteSpace: "nowrap" }}>{s.label}</span>
            {status[s.id] && status[s.id] !== "ok" && <span className="vt-mono" style={{ fontSize: 11, color: done ? "var(--green)" : "var(--text-dim)" }}>{status[s.id]}</span>}
          </button>
        );
      })}
    </div>
  );
}

const Note = ({ children, color = "var(--text-dim)", style }) => <div style={{ fontSize: 12, color, marginTop: 6, lineHeight: 1.5, ...style }}>{children}</div>;
const Alert = ({ children }) => (
  <div className="vt-panel vt-cut-sm" style={{ padding: 12, marginTop: 12, border: "1px solid var(--red)", color: "var(--red)", fontSize: 12, lineHeight: 1.5 }}>{children}</div>
);

function RecapRow({ label: rowLabel, children, onEdit }) {
  return (
    <div style={{ display: "flex", gap: 12, padding: "9px 0", borderBottom: "1px solid var(--line)", alignItems: "baseline" }}>
      <span className="vt-label" style={{ width: 130, flexShrink: 0 }}>{rowLabel}</span>
      <span style={{ flex: 1, fontSize: 13, minWidth: 0 }}>{children}</span>
      {onEdit && <button type="button" className="vt-link" style={{ fontSize: 12 }} onClick={onEdit}>Modifier</button>}
    </div>
  );
}

// Saisie d'un match de tournoi, en 5 étapes : Match → Maps → Compos & agents → Stats → Récap.
// On peut passer d'une étape à l'autre librement et enregistrer depuis n'importe laquelle.
export default function MatchEditor({ tournament, players, existingMatch, usualAgents = new Map(), teamLogos = {}, defaultIgl = () => null, matchOrderEnabled = false, outcomeEnabled = false, phaseLinkEnabled = false, fixQueue = null, onClose, onSave }) {
  const confirm = useConfirm();
  const isEdit = !!existingMatch;
  const wasApplied = existingMatch?.appliedToStats || false;
  const alreadyApplied = isEdit && wasApplied;
  const [step, setStep] = useState("match");

  const [label, setLabel] = useState(existingMatch?.label || "");
  const [date, setDate] = useState(existingMatch?.date || "");
  const [teamAId, setTeamAId] = useState(existingMatch?.teamAId || tournament.teams[0]?.id || "");
  const [teamBId, setTeamBId] = useState(existingMatch?.teamBId || tournament.teams[1]?.id || "");
  const [winnerTeamId, setWinnerTeamId] = useState(existingMatch?.winnerTeamId || "");
  // "" normal · "draw" match nul · "forfeit" forfait ou abandon (winnerTeamId = l'équipe qui reste)
  const [outcome, setOutcome] = useState(existingMatch?.outcome || "");
  // identifiant de la phase du match (colonne matches.phase_id) : choisi avec le menu « Phase »
  const [phaseId, setPhaseId] = useState(existingMatch?.phaseId || null);
  const [applyToStats, setApplyToStats] = useState(isEdit ? wasApplied : true);
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);

  const teamA = tournament.teams.find((t) => t.id === teamAId);
  const teamB = tournament.teams.find((t) => t.id === teamBId);
  const bothTeams = Boolean(teamA && teamB);

  // Composition de départ : les 5 qui commencent. Les maps suivantes la reprennent, sauf
  // remplacement saisi sur une map (qui vaut alors aussi pour les maps d'après).
  const defaultStarters = (team) => ((team?.playerIds.length || 0) <= 5 ? (team?.playerIds || []) : []);
  const initialStarters = (team, side) => {
    if (!existingMatch) return defaultStarters(team);
    const first = (existingMatch.mapScores || []).find((m) => Array.isArray(m[`lineup${side}`]));
    if (first) return first[`lineup${side}`];
    // ancien match : les joueurs ayant des stats
    return Object.keys(existingMatch.stats || {}).filter((id) => team?.playerIds.includes(id));
  };
  const [startersA, setStartersA] = useState(() => initialStarters(teamA, "A"));
  const [startersB, setStartersB] = useState(() => initialStarters(teamB, "B"));
  const [mapScores, setMapScores] = useState(() => (existingMatch?.mapScores?.length
    ? compactLineups(existingMatch.mapScores, initialStarters(teamA, "A"), initialStarters(teamB, "B"))
    : [{ a: "", b: "" }]));
  // veto : bans des deux équipes (rangés sur la 1re map à l'enregistrement) + pick de chaque map
  const [bans, setBans] = useState(() => existingMatch?.mapScores?.[0]?.veto?.bans || []);
  // decider connue mais pas jouée (ex. 2-0 en BO3)
  const [unplayedDecider, setUnplayedDecider] = useState(() => existingMatch?.mapScores?.[0]?.veto?.decider || "");
  // IGL de chaque équipe sur ce match (un nouveau match reprend le dernier IGL connu de l'équipe)
  const [igl, setIgl] = useState(() => (existingMatch
    ? getMatchIgl(existingMatch)
    : { A: defaultIgl(tournament.teams.find((t) => t.id === teamAId)), B: defaultIgl(tournament.teams.find((t) => t.id === teamBId)) }));
  const [rows, setRows] = useState(() => {
    if (!existingMatch) return {};
    const out = {};
    Object.entries(existingMatch.stats).forEach(([pid, vals]) => {
      out[pid] = Object.fromEntries(TOURNAMENT_PLAYER_FIELDS.map((k) => [k, vals[k] ?? ""]));
    });
    return out;
  });

  // ---------- brouillon local ----------
  const snapshot = { label, phaseId, date, teamAId, teamBId, winnerTeamId, outcome, applyToStats, startersA, startersB, mapScores, bans, unplayedDecider, igl, rows };
  const serialized = JSON.stringify(snapshot);
  const [initialSerialized] = useState(serialized);
  const dirty = serialized !== initialSerialized;
  const storageKey = draftKey(tournament.id, existingMatch?.id);
  // identifiant du match, fixé dès l'ouverture et gardé dans le brouillon : un nouveau match dont
  // la sauvegarde a échoué, repris depuis son brouillon, garde le même identifiant (pas de doublon)
  const [matchId, setMatchId] = useState(() => existingMatch?.id || uid());
  // brouillon d'une saisie précédente, proposé à la reprise s'il diffère du match enregistré
  const [pendingDraft, setPendingDraft] = useState(() => {
    const d = readDraft(storageKey);
    if (!d) return null;
    const { matchId: _id, ...content } = d.data; // eslint-disable-line no-unused-vars
    return JSON.stringify(content) !== serialized ? d : null;
  });
  useEffect(() => { if (dirty) writeDraft(storageKey, { ...JSON.parse(serialized), matchId }); }, [dirty, serialized, storageKey, matchId]);
  const restoreDraft = () => {
    const d = pendingDraft.data;
    if (!existingMatch && d.matchId) setMatchId(d.matchId);
    setLabel(d.label ?? ""); setPhaseId(d.phaseId ?? existingMatch?.phaseId ?? null); setDate(d.date ?? ""); setTeamAId(d.teamAId ?? ""); setTeamBId(d.teamBId ?? "");
    setWinnerTeamId(d.winnerTeamId ?? ""); setOutcome(d.outcome ?? ""); setApplyToStats(d.applyToStats ?? true);
    setStartersA(d.startersA || []); setStartersB(d.startersB || []); setMapScores(d.mapScores?.length ? d.mapScores : [{ a: "", b: "" }]);
    setBans(d.bans || []); setUnplayedDecider(d.unplayedDecider || ""); setIgl(d.igl || { A: null, B: null }); setRows(d.rows || {});
    setPendingDraft(null);
  };
  const discardDraft = () => { clearDraft(storageKey); setPendingDraft(null); };
  // fermeture : confirmation s'il y a une saisie non enregistrée (le brouillon reste gardé)
  const requestClose = async () => {
    if (!dirty) { onClose(); return; }
    const ok = await confirm({
      title: "Fermer sans enregistrer ?",
      message: "Tes modifications ne sont pas enregistrées. Elles restent gardées en brouillon sur cet appareil et te seront proposées à la prochaine ouverture de ce match.",
      confirmLabel: "Fermer",
      cancelLabel: "Continuer la saisie",
    });
    if (ok) onClose();
  };

  const form = {
    id: existingMatch?.id || "", label, phaseId: phaseLinkEnabled ? phaseId : existingMatch?.phaseId || null, date, order: existingMatch?.order ?? null, teamA, teamB, winnerTeamId, outcome, startersA, startersB, mapScores,
    bans, unplayedDecider, igl, rows, applyToStats, alreadyApplied,
  };
  const derived = deriveMatchForm(form);
  const { resolvedMaps, rosterIds, participation, totalMaps, totalRounds } = derived;
  const progress = matchFormProgress(form, derived);
  // IGL réellement retenu : celui choisi ici, sinon l'IGL du tournoi de l'équipe
  const effIgl = effectiveMatchIgl({ mapScores: resolvedMaps.map((m, i) => (i === 0 ? { ...m, igl } : m)) }, teamA, teamB);
  const tournamentIgl = (team) => (team?.iglId && team.playerIds.includes(team.iglId) ? team.iglId : null);
  const preview = step === "recap" ? buildMatchPayload(form, derived) : null;
  const roster = rosterIds.map((id) => players.find((p) => p.id === id)).filter(Boolean);
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
  const unknownPlayers = isEdit && bothTeams ? unknownSidePlayers(existingMatch, teamA, teamB) : [];

  const toggleId = (ids, id) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

  // changer d'équipe remet à zéro la compo de ce camp (départ + remplacements par map)
  const changeTeam = (side, id) => {
    const team = tournament.teams.find((t) => t.id === id);
    if (side === "A") { setTeamAId(id); setStartersA(defaultStarters(team)); }
    else { setTeamBId(id); setStartersB(defaultStarters(team)); }
    setIgl((v) => ({ ...v, [side]: defaultIgl(team) }));
    setMapScores((list) => list.map(({ [`lineup${side}`]: _drop, ...rest }) => rest));
  };

  const updateMap = (idx, patch) => setMapScores((list) => list.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  const setMapScore = (idx, field, value) => updateMap(idx, { [field]: value });
  const toggleMapLineup = (idx, side, id) => updateMap(idx, { [`lineup${side}`]: toggleId(resolvedMaps[idx][`lineup${side}`], id) });
  const resetMapLineup = (idx) => setMapScores((list) => list.map((r, i) => {
    if (i !== idx) return r;
    const { lineupA: _a, lineupB: _b, ...rest } = r;
    return rest;
  }));
  // Agents préremplis (copie de la map précédente ou agents habituels) : marqués « à vérifier »
  // dans map._prefilled jusqu'à ce qu'ils soient modifiés ou validés. Jamais enregistré.
  const withoutPrefilled = (r, ids) => {
    if (!r._prefilled) return r;
    const rest = Object.fromEntries(Object.entries(r._prefilled).filter(([pid]) => !ids.includes(pid)));
    return { ...r, _prefilled: Object.keys(rest).length ? rest : undefined };
  };
  const setMapAgent = (idx, playerId, value, edited = true) => setMapScores((list) => list.map((r, i) => {
    if (i !== idx) return r;
    const next = { ...r, agents: { ...(r.agents || {}), [playerId]: value } };
    return edited ? withoutPrefilled(next, [playerId]) : next;
  }));
  const validatePrefilled = (idx) => setMapScores((list) => list.map((r, i) => (i === idx ? withoutPrefilled(r, Object.keys(r._prefilled || {})) : r)));
  const fillMapAgents = (idx, pick) => setMapScores((list) => list.map((r, i) => {
    if (i !== idx) return r;
    const ids = [...resolvedMaps[idx].lineupA, ...resolvedMaps[idx].lineupB];
    const agents = { ...(r.agents || {}) };
    const prefilled = { ...(r._prefilled || {}) };
    ids.forEach((id) => { if (!agents[id]) { const a = pick(id); if (a) { agents[id] = a; prefilled[id] = true; } } });
    return { ...r, agents, _prefilled: Object.keys(prefilled).length ? prefilled : undefined };
  }));
  const copyPreviousAgents = (idx) => fillMapAgents(idx, (id) => mapScores[idx - 1]?.agents?.[id] || "");
  const addMapRow = () => setMapScores((list) => [...list, { a: "", b: "" }]);
  const removeMapRow = (idx) => setMapScores((list) => list.filter((_, i) => i !== idx));
  const setBan = (idx, field, value) => setBans((list) => list.map((b, i) => (i === idx ? { ...b, [field]: value } : b)));
  const setCell = (playerId, field) => (e) => {
    setRows((r) => ({ ...r, [playerId]: { ...(r[playerId] || {}), [field]: e.target.value } }));
  };

  const goTo = (id) => {
    // en arrivant sur les compos : une map jouée sans agents reprend ceux de la map précédente
    if (id === "lineups") {
      setMapScores((list) => {
        let changed = false;
        const next = list.map((r) => ({ ...r }));
        next.forEach((r, i) => {
          if (i === 0 || !isPlayedMap(r) || Object.values(r.agents || {}).some(Boolean)) return;
          const prev = next[i - 1].agents || {};
          if (!Object.values(prev).some(Boolean)) return;
          const ids = [...resolvedMaps[i].lineupA, ...resolvedMaps[i].lineupB];
          const agents = Object.fromEntries(ids.filter((pid) => prev[pid]).map((pid) => [pid, prev[pid]]));
          if (Object.keys(agents).length) {
            r.agents = agents;
            r._prefilled = Object.fromEntries(Object.keys(agents).map((pid) => [pid, true]));
            changed = true;
          }
        });
        return changed ? next : list;
      });
    }
    setSaveError("");
    setStep(id);
  };
  const stepIndex = STEPS.findIndex((s) => s.id === step);

  // next : enregistrer puis ouvrir le match suivant à reprendre (centre de correction)
  const save = async ({ next = false } = {}) => {
    const result = buildMatchPayload({ ...form, id: matchId }, derived);
    if (result.errors.length) { setSaveError(result.errors.join(" ")); return; }
    if (result.warnings.length) {
      setSaving(true);
      const ok = await confirm({
        title: "Enregistrer quand même ?",
        message: "Ce match a des points inhabituels. Vérifie-les avant d'enregistrer :",
        items: result.warnings,
        confirmLabel: "Enregistrer",
        cancelLabel: "Revenir au match",
      });
      setSaving(false);
      if (!ok) return;
    }
    // le brouillon est gardé jusqu'à la confirmation de Supabase (effacé par l'appli à la réussite)
    writeDraft(storageKey, { ...snapshot, matchId });
    onSave(result.match, wasApplied, { next });
  };

  // Résultat du match, en une seule liste : vainqueur, nul, forfait / abandon d'une équipe
  const sideOf = (id) => (id && id === teamA?.id ? "A" : id && id === teamB?.id ? "B" : "");
  const resultValue = outcome === "draw" ? "draw"
    : outcome === "forfeit" && sideOf(winnerTeamId) ? `ff:${sideOf(winnerTeamId) === "A" ? "B" : "A"}`
    : sideOf(winnerTeamId) ? `win:${sideOf(winnerTeamId)}` : "";
  const setResult = (value) => {
    const [kind, side] = value.split(":");
    const idOf = (sd) => (sd === "A" ? teamA?.id : teamB?.id) || "";
    if (kind === "draw") { setOutcome("draw"); setWinnerTeamId(""); }
    else if (kind === "ff") { setOutcome("forfeit"); setWinnerTeamId(idOf(side === "A" ? "B" : "A")); }
    else { setOutcome(""); setWinnerTeamId(kind === "win" ? idOf(side) : ""); }
  };
  const forfeitSide = resultValue.startsWith("ff:") ? resultValue.slice(3) : "";
  const forfeitTeam = forfeitSide === "A" ? teamA : forfeitSide === "B" ? teamB : null;
  const forfeitNote = forfeitTeam && (
    <Note style={{ marginTop: 6 }}>
      Forfait avant le match : laisse les maps vides (aucun effet sur l'Elo ni sur les stats).
      Abandon en cours de match : saisis les maps jouées avant que {forfeitTeam.name} abandonne, elles comptent normalement.
    </Note>
  );

  const teamSelect = (side, value) => (
    <select className="vt-select" style={{ width: "100%" }} value={value} onChange={(e) => changeTeam(side, e.target.value)}>
      <option value="">—</option>
      {tournament.teams.filter((t) => !t.eliminated || t.id === value).map((t) => <option key={t.id} value={t.id}>{t.name}{t.eliminated ? " (éliminée)" : ""}</option>)}
    </select>
  );

  // phase du match (menu) : déduite de l'étiquette, parmi les phases du tournoi
  const phaseMenu = matchPhaseMenu(tournament);
  const phaseOptionList = phaseMenu.flatMap((g) => g.options);
  const linkedId = phaseLinkEnabled ? phaseId : existingMatch?.phaseId || null;
  const phase = resolveMatchPhase(tournament, label, linkedId);
  const pools = poolChoices(tournament, phase.index);
  // choix dans le menu : étiquette de l'étape (sans nom de phase si l'identifiant est enregistré)
  const writeLabel = (index, id, n, pool) => {
    const pid = phaseLinkEnabled ? phaseIdAt(tournament, index) : null;
    if (phaseLinkEnabled) setPhaseId(pid);
    applyLabel(matchLabelFor(tournament, index, id, n, pool, !!pid), pid);
  };
  const pooled = phase.id === "group" || String(phase.id || "").startsWith("gsl-");
  const bestOf = bestOfFor(tournament, label, linkedId);
  // nouveau match encore vide : autant de lignes de map que de maps gagnantes du format (2 pour un Bo3)
  const applyLabel = (next, pid = linkedId) => {
    setLabel(next);
    const bo = bestOfFor(tournament, next, pid);
    if (!isEdit && bo && mapScores.every((m) => m.a === "" && m.b === "" && !m.map)) {
      setMapScores(Array.from({ length: mapsToWin(bo) }, () => ({ a: "", b: "" })));
    }
  };
  // étiquette écrite à la main : un nom de phase en tête (« Phase 1 — Finale ») choisit cette phase
  const typeLabel = (next) => {
    let pid = linkedId;
    if (phaseLinkEnabled) {
      const byName = matchPhaseOf(phasesOf(tournament), next);
      if (byName.prefixed) { pid = phaseIdAt(tournament, byName.index); setPhaseId(pid); }
    }
    applyLabel(next, pid);
  };
  const phaseOption = phaseOptionList.find((o) => o.value === phase.value);
  const phaseGroup = phaseMenu.find((g) => g.index === phase.index && g.label);
  const recognized = phaseGroup ? `${phaseGroup.label} · ${phaseOption ? phaseOption.title : "étape non reconnue"}` : stageLabel(parseStage(label));
  // ---------- étape 1 : match ----------
  const matchStep = (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
        <div style={{ gridColumn: "1 / -1" }}><Field label="Phase">
          <div style={{ display: "flex", gap: 6, maxWidth: 480 }}>
            <select className="vt-select" style={{ flex: 1, minWidth: 0 }} aria-label="Phase du match" value={phase.value || ""}
              onChange={(e) => {
                const o = phaseOptionList.find((x) => x.value === e.target.value);
                if (!o) return;
                const index = phaseMenu.find((g) => g.options.includes(o)).index;
                const keep = o.id === phase.id && index === phase.index;
                const keepPool = index === phase.index || !phase.pool ? phase.pool : "";
                writeLabel(index, o.id, keep ? phase.n : null, keepPool);
              }}>
              <option value="">{label.trim() ? "Autre (étiquette libre)" : "Choisir…"}</option>
              {phaseMenu.map((g) => (g.label
                ? <optgroup key={g.index} label={g.label}>{g.options.map((o) => <option key={o.value} value={o.value}>{o.title}</option>)}</optgroup>
                : g.options.map((o) => <option key={o.value} value={o.value}>{o.title}</option>)))}
            </select>
            {pooled && (pools.length > 0 || phase.pool) && (
              <select className="vt-select" style={{ width: 112 }} aria-label="Poule" value={phase.pool || ""} onChange={(e) => writeLabel(phase.index, phase.id, phase.n, e.target.value)}>
                <option value="">{phase.id === "group" ? "Sans poule" : "Sans groupe"}</option>
                {[...new Set([...pools, ...(phase.pool ? [phase.pool] : [])])].map((l) => <option key={l} value={l}>{phase.id === "group" ? "Poule" : "Groupe"} {l}</option>)}
              </select>
            )}
            {phaseOption?.numbered && (
              <input className="vt-input" type="number" min="1" style={{ width: 64 }} aria-label={phaseOption.numbered === "round" ? "Numéro du tour" : "Numéro du match"}
                title={phaseOption.numbered === "round" ? "Numéro du tour" : "Numéro du match (facultatif)"} placeholder={phaseOption.numbered === "round" ? "Tour" : "N°"}
                value={phase.n ?? ""} onChange={(e) => writeLabel(phase.index, phase.id, e.target.value, phase.pool)} />
            )}
          </div>
          <Note style={{ marginTop: 4 }}>Remplit l'étiquette ; tu peux aussi l'écrire à la main.</Note>
        </Field></div>
        <Field label="Étiquette *">
          <input className="vt-input" style={{ width: "100%" }} placeholder='ex : "Poule A - J1", "Demi-finale"' value={label} onChange={(e) => typeLabel(e.target.value)} autoFocus={!isEdit} />
          {label.trim() && <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 4 }}>Phase reconnue : <span style={{ color: "var(--text)" }}>{recognized}</span>{bestOf ? <> · format <span style={{ color: "var(--text)" }}>Bo{bestOf}</span></> : null}</div>}
        </Field>
        {matchOrderEnabled && (
          <Field label="Date du match">
            <input type="date" className="vt-input" style={{ width: "100%", color: date ? undefined : "var(--text-dim)" }} value={date} onChange={(e) => setDate(e.target.value)} />
            {!date && <Note style={{ marginTop: 4 }}>{tournament.date ? `Vide = date du tournoi (${tournament.date})` : "Facultative"}</Note>}
          </Field>
        )}
        <Field label="Équipe A">{teamSelect("A", teamAId)}</Field>
        <Field label="Équipe B">{teamSelect("B", teamBId)}</Field>
      </div>
      {bothTeams && (
        <>
          {teamA.playerIds.length > 5 && <RosterPicker team={teamA} players={players} selected={startersA} onToggle={(id) => setStartersA((ids) => toggleId(ids, id))} />}
          {teamB.playerIds.length > 5 && <RosterPicker team={teamB} players={players} selected={startersB} onToggle={(id) => setStartersB((ids) => toggleId(ids, id))} />}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginTop: 12 }}>
            {[["A", teamA], ["B", teamB]].map(([side, team]) => (
              <Field key={side} label={`IGL de ${team.name}`}>
                <select className="vt-select" style={{ width: "100%", color: igl[side] && igl[side] !== IGL_UNKNOWN ? undefined : "var(--text-dim)" }} value={igl[side] || ""}
                  onChange={(e) => setIgl((v) => ({ ...v, [side]: e.target.value || null }))}>
                  <option value="">{tournamentIgl(team) ? `IGL du tournoi : ${nameOf(tournamentIgl(team))}` : "— Non renseigné —"}</option>
                  {team.playerIds.map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}
                  <option value={IGL_UNKNOWN}>IGL inconnu pour ce match</option>
                </select>
                {tournamentIgl(team) && !igl[side] && effIgl.source[side] !== "tournament" && progress.maps.count > 0 && (
                  <Note color="var(--gold)">{nameOf(tournamentIgl(team))} n'a joué aucune map de ce match : choisis l'IGL de ce match.</Note>
                )}
                {igl[side] === IGL_UNKNOWN && (
                  <Note>{tournamentIgl(team) ? `L'IGL du tournoi (${nameOf(tournamentIgl(team))}) ne compte pas pour ce match.` : "Ce match ne comptera pas dans les % d'IGL de cette équipe."}</Note>
                )}
                {tournamentIgl(team) && igl[side] && igl[side] !== IGL_UNKNOWN && igl[side] !== tournamentIgl(team) && (
                  <Note>Remplace l'IGL du tournoi ({nameOf(tournamentIgl(team))}) pour ce match seulement.</Note>
                )}
              </Field>
            ))}
          </div>
          <Field label="Résultat du match">
            <select className="vt-select" aria-label="Résultat du match" style={{ width: "100%" }} value={resultValue} onChange={(e) => setResult(e.target.value)}>
              <option value="">D'après le score des maps</option>
              <option value="win:A">Victoire de {teamA.name}</option>
              <option value="win:B">Victoire de {teamB.name}</option>
              <option value="draw" disabled={!outcomeEnabled && outcome !== "draw"}>Match nul</option>
              <option value="ff:A" disabled={!outcomeEnabled && forfeitSide !== "A"}>Forfait / abandon de {teamA.name}</option>
              <option value="ff:B" disabled={!outcomeEnabled && forfeitSide !== "B"}>Forfait / abandon de {teamB.name}</option>
            </select>
            {!outcomeEnabled && <Note style={{ marginTop: 4 }}>Match nul et forfait : exécute d'abord supabase/etape-nul-forfait.sql dans Supabase.</Note>}
            {outcome === "draw" && <Note style={{ marginTop: 6 }}>Match nul : le score des maps doit être à égalité (ex. 1-1), ou vide.</Note>}
            {forfeitNote}
          </Field>
        </>
      )}
    </>
  );

  // ---------- étape 2 : maps et veto ----------
  const mapsStep = (
    <>
      {forfeitNote && <div style={{ marginBottom: 10 }}>{forfeitNote}</div>}
      <div className="vt-label" style={{ marginBottom: 8 }}>Score par map{bestOf ? <span style={{ color: "var(--text-dim)", marginLeft: 8, textTransform: "none", letterSpacing: 0 }}>Bo{bestOf} · {mapsToWin(bestOf)} map{mapsToWin(bestOf) > 1 ? "s" : ""} gagnante{mapsToWin(bestOf) > 1 ? "s" : ""}</span> : null}</div>
      {bestOf && mapScores.filter(isPlayedMap).length > bestOf && (
        <div style={{ fontSize: 12, color: "var(--gold)", marginBottom: 8 }}>Plus de maps saisies que le format Bo{bestOf} prévu pour cette phase.</div>
      )}
      <div className="vt-input-flow" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {mapScores.map((m, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, color: "var(--text-dim)", width: 46 }}>Map {i + 1}</span>
            <MapNameInput value={m.map || ""} onChange={(v) => setMapScore(i, "map", v)} />
            <select className="vt-select" title="Qui a choisi cette map (veto)" style={{ width: 130, padding: "7px 8px", color: m.pick ? undefined : "var(--text-dim)" }}
              value={m.pick || ""} onChange={(e) => setMapScore(i, "pick", e.target.value)}>
              <option value="">Pick ?</option>
              <option value="A">Pick {teamA?.name || "A"}</option>
              <option value="B">Pick {teamB?.name || "B"}</option>
              <option value="decider">Decider</option>
            </select>
            <input type="number" className="vt-input vt-mono" style={{ width: 70 }} aria-label={`Score ${teamA?.name || "A"} map ${i + 1}`}
              placeholder={teamA?.name || "A"} value={m.a} onChange={(e) => setMapScore(i, "a", e.target.value)} onKeyDown={focusNextInput} />
            <span style={{ color: "var(--text-dim)" }}>—</span>
            <input type="number" className="vt-input vt-mono" style={{ width: 70 }} aria-label={`Score ${teamB?.name || "B"} map ${i + 1}`}
              placeholder={teamB?.name || "B"} value={m.b} onChange={(e) => setMapScore(i, "b", e.target.value)} onKeyDown={focusNextInput} />
            {mapScores.length > 1 && (
              <button className="vt-btn vt-cut-sm" style={{ padding: "4px 8px" }} onClick={() => removeMapRow(i)} title="Supprimer cette map"><Trash2 size={12} /></button>
            )}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8 }}>
        <button className="vt-btn vt-cut-sm" onClick={addMapRow}><Plus size={14} /> Ajouter une map</button>
        <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
          {totalMaps} map{totalMaps > 1 ? "s" : ""} · {totalRounds} round{totalRounds > 1 ? "s" : ""} au total
        </span>
      </div>

      <div className="vt-label" style={{ margin: "18px 0 6px" }}>Bans (facultatif)</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {bans.map((b, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 13, color: "var(--text-dim)", width: 46 }}>Ban {i + 1}</span>
            <select className="vt-select" style={{ width: 150, padding: "7px 8px" }} value={b.side} onChange={(e) => setBan(i, "side", e.target.value)}>
              <option value="A">{teamA?.name || "Équipe A"}</option>
              <option value="B">{teamB?.name || "Équipe B"}</option>
            </select>
            <MapNameInput value={b.map || ""} onChange={(v) => setBan(i, "map", v)} />
            <button className="vt-btn vt-cut-sm" style={{ padding: "4px 8px" }} onClick={() => setBans((list) => list.filter((_, j) => j !== i))} title="Supprimer ce ban"><Trash2 size={12} /></button>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 6, flexWrap: "wrap" }}>
        <button className="vt-btn vt-cut-sm" onClick={() => setBans((list) => [...list, { side: list.length % 2 === 0 ? "A" : "B", map: "" }])}>
          <Plus size={14} /> Ajouter un ban
        </button>
        <span style={{ fontSize: 12, color: "var(--text-dim)" }}>Avec le pick de chaque map, ça alimente les % de pick et de ban de l'onglet Maps.</span>
      </div>
      {mapScores.some((m) => isPlayedMap(m) && m.pick === "decider") ? null : (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: "var(--text-dim)" }}>Decider non jouée</span>
          <MapNameInput value={unplayedDecider} onChange={setUnplayedDecider} />
          {unplayedDecider && <button className="vt-btn vt-cut-sm" style={{ padding: "4px 8px" }} onClick={() => setUnplayedDecider("")} title="Effacer"><X size={12} /></button>}
          <span style={{ fontSize: 12, color: "var(--text-dim)" }}>Si le match s'est fini avant la decider (ex. 2-0 en BO3) : elle compte dans le % de decider, pas comme map jouée.</span>
        </div>
      )}
    </>
  );

  // ---------- étape 3 : compos et agents, map par map ----------
  const lineupsStep = !bothTeams ? <Note>Choisis d'abord les deux équipes (étape Match).</Note> : (
    <>
      <Note style={{ marginTop: 0, marginBottom: 12 }}>
        Qui a joué chaque map et avec quel agent. Un changement de compo s'applique aussi aux maps suivantes, sauf si elles ont leur propre compo.
        Une map sans agents reprend ceux de la map précédente (modifiables).
      </Note>
      <div className="vt-input-flow" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {mapScores.map((m, i) => {
          const resolved = resolvedMaps[i];
          const played = isPlayedMap(m);
          const prev = i === 0 ? { lineupA: startersA, lineupB: startersB } : resolvedMaps[i - 1];
          const changes = [
            substitutionSummary(prev.lineupA, resolved.lineupA, nameOf),
            substitutionSummary(prev.lineupB, resolved.lineupB, nameOf),
          ].filter(Boolean).join(" · ");
          const sizeWarning = played && (resolved.lineupA.length !== 5 || resolved.lineupB.length !== 5) ? `${resolved.lineupA.length} v ${resolved.lineupB.length} joueurs` : "";
          const hasOverride = Array.isArray(m.lineupA) || Array.isArray(m.lineupB);
          const ids = [...resolved.lineupA, ...resolved.lineupB];
          const filled = ids.filter((id) => canonicalAgent(m.agents?.[id])).length;
          const toCheck = ids.filter((id) => m._prefilled?.[id] && m.agents?.[id]).length;
          return (
            <div key={i} className="vt-panel vt-cut-sm" style={{ padding: "12px 14px", opacity: played ? 1 : 0.6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span className="vt-display" style={{ fontWeight: 700, fontSize: 16 }}>Map {i + 1}{m.map ? ` · ${m.map}` : ""}</span>
                {played ? <span className="vt-mono" style={{ fontSize: 13 }}>{m.a} - {m.b}</span> : <span style={{ fontSize: 12, color: "var(--text-dim)" }}>pas de score : saisis-le à l'étape Maps</span>}
                {played && <span style={{ fontSize: 11, color: filled === ids.length && ids.length ? "var(--green)" : "var(--text-dim)" }}>agents {filled}/{ids.length}</span>}
                {changes && <span style={{ fontSize: 11, color: "var(--gold)" }}>↺ {changes}</span>}
                {sizeWarning && <span style={{ fontSize: 11, color: "var(--red)" }}>{sizeWarning}</span>}
                {toCheck > 0 && (
                  <span style={{ fontSize: 11, color: "var(--gold)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {toCheck} prérempli{toCheck > 1 ? "s" : ""} — à vérifier
                    <button type="button" className="vt-link" style={{ fontSize: 11 }} onClick={() => validatePrefilled(i)} title="Les agents préremplis de cette map sont corrects">Valider</button>
                  </span>
                )}
                <span style={{ flex: 1 }} />
                {i > 0 && <button type="button" className="vt-btn vt-cut-sm" style={{ padding: "3px 7px", fontSize: 10 }} onClick={() => copyPreviousAgents(i)}>Copier la map {i}</button>}
                <button type="button" className="vt-btn vt-cut-sm" style={{ padding: "3px 7px", fontSize: 10 }} onClick={() => fillMapAgents(i, (id) => usualAgents.get(id) || "")} title="Remplit les cases vides avec l'agent le plus joué de chaque joueur">Agents habituels</button>
                {hasOverride && <button type="button" className="vt-btn vt-cut-sm" style={{ padding: "3px 7px", fontSize: 10 }} onClick={() => resetMapLineup(i)}>Reprendre la compo précédente</button>}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "4px 16px" }}>
                {[["A", teamA, resolved.lineupA], ["B", teamB, resolved.lineupB]].map(([side, team, lineup]) => (
                  <div key={side} style={{ minWidth: 0 }}>
                    <RosterPicker team={team} players={players} selected={lineup} onToggle={(id) => toggleMapLineup(i, side, id)} hint={team.name} />
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8 }}>
                      {lineup.map((id) => {
                        const value = m.agents?.[id] || "";
                        const role = agentRole(value);
                        const isPrefilled = Boolean(m._prefilled?.[id] && value);
                        return (
                          <label key={id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, minWidth: 0 }}>
                            <span title={nameOf(id)} style={{ width: 84, flexShrink: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nameOf(id)}</span>
                            <input
                              className="vt-input" list="vt-agent-list" placeholder={usualAgents.get(id) || "Agent"} aria-label={`Agent de ${nameOf(id)} sur la map ${i + 1}`}
                              title={isPrefilled ? "Prérempli — à vérifier" : undefined}
                              data-prefilled={isPrefilled || undefined}
                              style={{ flex: "1 1 0", width: 0, minWidth: 0, padding: "4px 8px", fontSize: 12, ...(isPrefilled ? { borderStyle: "dashed", borderColor: "var(--gold)", color: "var(--gold)" } : {}) }}
                              value={value}
                              onChange={(e) => setMapAgent(i, id, e.target.value)}
                              onBlur={(e) => setMapAgent(i, id, canonicalAgent(e.target.value), false)}
                              onKeyDown={focusNextInput}
                            />
                            <span style={{ width: 26, height: 26, flexShrink: 0, display: "inline-flex" }}>
                              {role && teamLogos[agentLogoKey(value)] && <AgentFace agent={canonicalAgent(value)} teamLogos={teamLogos} size={26} />}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <datalist id="vt-agent-list">{getAgents().map((a) => <option key={a.name} value={a.name}>{ROLES[a.role].label}</option>)}</datalist>
    </>
  );

  // ---------- étape 4 : stats ----------
  const missing = roster.filter((p) => !Object.values(rows[p.id] || {}).some((v) => v !== "" && v !== undefined));
  const statsStep = (
    <>
      {unknownPlayers.length > 0 && (
        <Alert>
          Équipe inconnue : {unknownPlayers.map(nameOf).join(", ")} {unknownPlayers.length > 1 ? "ont" : "a"} des
          stats sur ce match sans faire partie de {teamA.name} ni de {teamB.name}. Ces stats ne comptent nulle part
          (Elo, rôles, agents, MVP) : ajoute le joueur à l'effectif de son équipe dans le tournoi, sinon elles seront
          retirées à l'enregistrement.
        </Alert>
      )}
      {bothTeams && roster.length === 0 && (
        <Alert>Aucun joueur sélectionné pour l'instant : choisis les joueurs à l'étape Match (compo de départ) ou Compos & agents.</Alert>
      )}
      {roster.length > 0 && (
        <>
          {alreadyApplied && <Note style={{ marginTop: 0, marginBottom: 8 }}>Ce match est déjà appliqué au classement. Tu peux modifier les stats ici : le classement du joueur sera corrigé automatiquement à l'enregistrement.</Note>}
          <div className="vt-panel vt-cut-sm vt-scroll" style={{ overflowX: "auto" }}>
            <table className="vt-input-flow" style={{ borderCollapse: "collapse", minWidth: 820 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--line)" }}>
                  <th className="vt-th" style={{ padding: "8px 10px", textAlign: "left" }}>Joueur</th>
                  <th className="vt-th" style={{ padding: "8px 6px", textAlign: "left" }}>Agent</th>
                  <th className="vt-th" style={{ padding: "8px 10px", textAlign: "right" }} title="Calculé depuis la compo de chaque map">Maps</th>
                  <th className="vt-th" style={{ padding: "8px 10px", textAlign: "right" }} title="Calculé depuis la compo de chaque map">Rounds</th>
                  {TOURNAMENT_PLAYER_FIELDS.map((k) => <th key={k} className="vt-th" style={{ padding: "8px 10px", textAlign: "right" }}>{STAT_LABELS[k]}</th>)}
                </tr>
              </thead>
              <tbody>
                {[["A", teamA], ["B", teamB]].map(([side, team]) => {
                  const list = roster.filter((p) => participation.get(p.id)?.side === side || (!participation.get(p.id) && team?.playerIds.includes(p.id)));
                  return list.length ? [
                    <tr key={side + "-head"}><td colSpan={TOURNAMENT_PLAYER_FIELDS.length + 4} className="vt-label" style={{ padding: "10px 10px 4px" }}>{team?.name}</td></tr>,
                    ...list.map((p) => (
                      <tr key={p.id} style={{ borderBottom: "1px solid var(--line)" }}>
                        <td style={{ padding: "6px 10px", fontSize: 13, whiteSpace: "nowrap" }}>{p.name}</td>
                        <td style={{ padding: "4px 6px" }}>
                          <div style={{ display: "flex", gap: 3 }}>
                            {[...new Set(mapScores.filter(isPlayedMap).map((mm) => canonicalAgent(mm.agents?.[p.id])).filter(Boolean))].map((a) => (
                              <AgentFace key={a} agent={a} teamLogos={teamLogos} size={30} />
                            ))}
                          </div>
                        </td>
                        <td className="vt-mono" style={{ padding: "6px 10px", fontSize: 12, textAlign: "right", color: "var(--text-dim)" }}>{participation.get(p.id)?.maps ?? 0}</td>
                        <td className="vt-mono" style={{ padding: "6px 10px", fontSize: 12, textAlign: "right", color: "var(--text-dim)" }}>{participation.get(p.id)?.rounds ?? 0}</td>
                        {TOURNAMENT_PLAYER_FIELDS.map((k) => (
                          <td key={k} style={{ padding: "4px 6px" }}>
                            <input type="number" step="any" className="vt-input vt-mono" aria-label={`${STAT_LABELS[k]} de ${p.name}`}
                              style={{ width: 62, padding: "5px 6px", fontSize: 12 }}
                              value={rows[p.id]?.[k] || ""} onChange={setCell(p.id, k)} onKeyDown={focusNextInput} />
                          </td>
                        ))}
                      </tr>
                    )),
                  ] : null;
                })}
              </tbody>
            </table>
          </div>
          <Note>Maps et rounds sont calculés pour chaque joueur à partir de la compo de chaque map : un remplaçant ne reçoit que les maps qu'il a jouées. Saisis ses stats sur ses maps à lui. Entrée passe à la case suivante.</Note>
          {missing.length > 0 && (
            <Alert>
              Aucune stat saisie pour {missing.length} joueur{missing.length > 1 ? "s" : ""} — {missing.length > 1 ? "ils" : "il"} ne
              {missing.length > 1 ? " seront" : " sera"} pas comptabilisé{missing.length > 1 ? "s" : ""} pour ce match : {missing.map((p) => p.name).join(", ")}.
            </Alert>
          )}
        </>
      )}
    </>
  );

  // ---------- étape 5 : récap ----------
  const playedList = resolvedMaps.map((m, i) => ({ m, i })).filter(({ m }) => isPlayedMap(m));
  const winsA = playedList.filter(({ m }) => num(m.a) > num(m.b)).length;
  const winsB = playedList.length - winsA;
  const pickLabel = (p) => (p === "A" ? `pick ${teamA?.name}` : p === "B" ? `pick ${teamB?.name}` : p === "decider" ? "decider" : "");
  const recapStep = (
    <>
      {preview?.errors.length > 0 && (
        <Alert>
          <strong>À corriger avant d'enregistrer :</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{preview.errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </Alert>
      )}
      {preview?.warnings.length > 0 && (
        <div className="vt-panel vt-cut-sm" style={{ padding: 12, marginTop: 12, border: "1px solid var(--gold)", color: "var(--gold)", fontSize: 12, lineHeight: 1.5 }}>
          <strong>À vérifier :</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{preview.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}
      <div style={{ marginTop: 8 }}>
        <RecapRow label="Match" onEdit={() => goTo("match")}>
          <strong>{label.trim() || "Sans étiquette"}</strong> — {teamA?.name || "?"} <span className="vt-mono">{winsA}-{winsB}</span> {teamB?.name || "?"}
          {outcome === "draw" && <span style={{ color: "var(--text-dim)" }}> · match nul</span>}
          {forfeitTeam && <span style={{ color: "var(--text-dim)" }}> · {playedList.length ? "abandon" : "forfait"} de {forfeitTeam.name}{playedList.length ? "" : " (aucune map jouée, sans effet sur l'Elo)"}</span>}
          {!outcome && winnerTeamId && <span style={{ color: "var(--text-dim)" }}> · vainqueur : {winnerTeamId === teamA?.id ? teamA.name : teamB?.name}</span>}
          {(date || tournament.date) && <span style={{ color: "var(--text-dim)" }}> · {date || `${tournament.date} (date du tournoi)`}</span>}
        </RecapRow>
        <RecapRow label="IGL" onEdit={() => goTo("match")}>
          {[["A", teamA], ["B", teamB]].map(([side, team], k) => (
            <span key={side}>
              {k > 0 && " · "}{team?.name} : {effIgl[side]
                ? <>{nameOf(effIgl[side])}{effIgl.source[side] === "tournament" && <span style={{ color: "var(--text-dim)" }}> (IGL du tournoi)</span>}</>
                : <span style={{ color: "var(--text-dim)" }}>{effIgl.source[side] === "unknown" ? "inconnu" : "non renseigné"}</span>}
            </span>
          ))}
        </RecapRow>
        <RecapRow label="Maps" onEdit={() => goTo("maps")}>
          {playedList.length === 0 ? <span style={{ color: "var(--text-dim)" }}>Aucun score saisi</span> : playedList.map(({ m, i }) => (
            <div key={i}>
              Map {i + 1} · {m.map || <span style={{ color: "var(--gold)" }}>sans nom</span>} <span className="vt-mono">{m.a}-{m.b}</span>
              {m.pick && <span style={{ color: "var(--text-dim)" }}> · {pickLabel(m.pick)}</span>}
            </div>
          ))}
        </RecapRow>
        <RecapRow label="Veto" onEdit={() => goTo("maps")}>
          {bans.filter((b) => b.map).length === 0 && !unplayedDecider ? <span style={{ color: "var(--text-dim)" }}>Non renseigné</span> : (
            <>
              {bans.filter((b) => b.map).map((b, i) => <span key={i}>{i ? " · " : ""}ban {b.side === "B" ? teamB?.name : teamA?.name} : {b.map}</span>)}
              {unplayedDecider && <span>{bans.some((b) => b.map) ? " · " : ""}decider non jouée : {unplayedDecider}</span>}
            </>
          )}
        </RecapRow>
        <RecapRow label="Compos & agents" onEdit={() => goTo("lineups")}>
          <span style={{ color: progress.lineups.done ? "var(--green)" : "var(--text)" }}>{progress.lineups.filled}/{progress.lineups.total} agents renseignés</span>
          {progress.lineups.prefilled > 0 && <span style={{ color: "var(--gold)" }}> · {progress.lineups.prefilled} prérempli{progress.lineups.prefilled > 1 ? "s" : ""} à vérifier</span>}
        </RecapRow>
        <RecapRow label="Stats" onEdit={() => goTo("stats")}>
          <span style={{ color: progress.stats.done ? "var(--green)" : "var(--text)" }}>{progress.stats.filled}/{progress.stats.total} joueurs avec des stats</span>
        </RecapRow>
      </div>

      {!alreadyApplied && (
        <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 16, cursor: "pointer" }}>
          <input type="checkbox" checked={applyToStats} onChange={(e) => setApplyToStats(e.target.checked)} />
          <span style={{ fontSize: 13 }}>Ajouter aux statistiques carrière</span>
        </label>
      )}
      <Note>
        {alreadyApplied
          ? "Ce match compte dans les statistiques carrière. Toute modification des stats y sera répercutée automatiquement."
          : "Décoche pour enregistrer un match passé (backfill) sans modifier les statistiques carrière — tu pourras l'y ajouter plus tard depuis la liste des matchs."}
        {" "}Dans tous les cas, le match est utilisé pour l'Elo, les records et les statistiques historiques.
      </Note>
    </>
  );

  const content = { match: matchStep, maps: mapsStep, lineups: lineupsStep, stats: statsStep, recap: recapStep }[step];
  const footer = (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
      <span role="status" style={{ color: "var(--red)", fontSize: 12, flex: saveError ? "1 1 100%" : "1 1 0", minWidth: 0 }}>{saveError}</span>
      <button className="vt-btn vt-cut-sm vt-hide-sm" onClick={requestClose}>Annuler</button>
      {stepIndex > 0 && <button className="vt-btn vt-cut-sm" title="Étape précédente" onClick={() => goTo(STEPS[stepIndex - 1].id)}><ChevronLeft size={14} /><span className="vt-hide-sm"> Précédent</span></button>}
      {stepIndex < STEPS.length - 1 && <button className="vt-btn vt-cut-sm" title="Étape suivante" onClick={() => goTo(STEPS[stepIndex + 1].id)}><span className="vt-hide-sm">Suivant </span><ChevronRight size={14} /></button>}
      <button className={`vt-btn ${fixQueue?.nextId ? "" : "vt-btn-primary "}vt-cut-sm`} disabled={saving} onClick={() => save()}>
        {fixQueue?.nextId ? "Enregistrer et fermer" : isEdit ? "Enregistrer les modifications" : "Enregistrer"}
      </button>
      {fixQueue?.nextId && (
        <button className="vt-btn vt-btn-primary vt-cut-sm" disabled={saving} onClick={() => save({ next: true })}>
          Enregistrer et passer au suivant <ChevronRight size={14} />
        </button>
      )}
    </div>
  );

  return (
    <ModalShell
      title={`${isEdit ? "Modifier le match" : "Ajouter un match"} — ${tournament.name}`}
      onClose={requestClose} wide maxWidth={920}
      subheader={<>
        {fixQueue && (
          <div style={{ padding: "8px 20px", borderBottom: "1px solid var(--line)", fontSize: 12, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <span className="vt-label" style={{ marginRight: 4 }}>Correction · match {fixQueue.position} / {fixQueue.total}</span>
            {fixQueue.problems.length === 0
              ? <span style={{ color: "var(--green)" }}>Plus aucun problème détecté sur ce match.</span>
              : fixQueue.problems.map((pb, k) => (
                <span key={k} title={pb.label} style={{ padding: "1px 6px", border: `1px solid ${pb.coherence ? "var(--red)" : "var(--gold)"}`, color: pb.coherence ? "var(--red)" : "var(--gold)" }}>
                  {pb.detail ? pb.detail.charAt(0).toUpperCase() + pb.detail.slice(1) : pb.label}
                </span>
              ))}
          </div>
        )}
        <Stepper step={step} onStep={goTo} progress={progress} />
      </>}
      footer={footer}
    >
      {pendingDraft && (
        <div className="vt-panel vt-cut-sm" role="status" style={{ padding: "10px 14px", marginBottom: 14, border: "1px solid var(--gold)", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
          <span style={{ color: "var(--gold)", flex: "1 1 240px" }}>
            Brouillon non enregistré du {new Date(pendingDraft.savedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}{pendingDraft.data.label ? ` (« ${pendingDraft.data.label} »)` : ""}.
          </span>
          <button type="button" className="vt-btn vt-btn-primary vt-cut-sm" style={{ padding: "5px 10px", fontSize: 12 }} onClick={restoreDraft}>Reprendre le brouillon</button>
          <button type="button" className="vt-btn vt-cut-sm" style={{ padding: "5px 10px", fontSize: 12 }} onClick={discardDraft}>Supprimer</button>
        </div>
      )}
      {content}
    </ModalShell>
  );
}
