// Petits composants réutilisés par plusieurs pages (liens, badges, cartes, tableaux d'historique…).
import { useContext, useState, useEffect, useRef, useMemo } from "react";
import { ChevronLeft, Award, UserX, Image as ImageIcon, Flame, Plus, X, SlidersHorizontal } from "lucide-react";
import { validRecordEntries, pickBest, pickWorst } from "../domain/records.js";
import { RESULT_LETTER, RESULT_WORD, winRateOf } from "../domain/elo.js";
import { agentLogoKey, ROLES } from "../domain/valorant.js";
import { Field, AgentFace } from "./ui.jsx";
import DataTable from "./DataTable.jsx";
import { signColor } from "../domain/tableSort.js";
import { filterMatchHistory, matchHistoryOptions } from "../domain/matchHistory.js";
import { filterOptions, FILTER_TYPES, DEFAULT_DATA_FILTERS } from "../domain/filters.js";
import { flagClass, getLogo, round, num, RECORD_FIELDS } from "../domain/stats.js";
import { BackContext, useNavigate, usePageState } from "./context.jsx";
import { ratingFmt, pct, fixed, RESULT_COLOR, recordText, resultSortValue, signed } from "./format.js";

// Bouton retour : revient à la page d'où l'on vient (même onglet, même période, même défilement) ;
// sans page précédente connue, va à la page parente (fallbackLabel / onFallback).
export function BackButton({ fallbackLabel, onFallback, style }) {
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
export function MatchLink({ id, children, title = "Voir le match", style }) {
  const navigate = useNavigate();
  if (!id) return <>{children}</>;
  return (
    <button type="button" className="vt-link" title={title} style={style}
      onClick={(e) => { e.stopPropagation(); navigate({ name: "match", id }); }}>
      {children}
    </button>
  );
}
export function CountryFlag({ code, style = {} }) {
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
// ---------- small UI atoms ----------
// Explication repliée : « ⓘ Comment … ? » ouvre une bulle (clic ailleurs ou Échap pour fermer)
export function InfoTip({ label = "Comment c'est calculé ?", children, style }) {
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
export function RankBadge({ rank }) {
  if (!rank || rank > 3) return null;
  const cls = rank === 1 ? "vt-medal-1" : rank === 2 ? "vt-medal-2" : "vt-medal-3";
  return (
    <span className={cls + " vt-display"} style={{ display: "inline-flex", alignItems: "center", gap: 2, fontSize: 11, fontWeight: 700, marginLeft: 6 }}>
      <Award size={11} /> #{rank}
    </span>
  );
}
export function StatCard({ label, value, accent, rank }) {
  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: "14px 16px", minWidth: 110 }}>
      <div className="vt-label" style={{ display: "flex", alignItems: "center" }}>{label}<RankBadge rank={rank} /></div>
      <div className="vt-mono vt-display" style={{ fontSize: 26, fontWeight: 600, color: accent || "var(--text)" }}>
        {value}
      </div>
    </div>
  );
}
// Statut "agent libre" : volontairement différent d'un logo (pointillés, icône barrée)
export function FreeAgentIcon({ size = 20 }) {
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
export function IglBadge({ title = "IGL (in-game leader)" }) {
  return (
    <span className="vt-label" title={title} style={{ color: "var(--text)", background: "var(--panel-raised)", border: "1px solid var(--line)", padding: "1px 6px", whiteSpace: "nowrap", marginLeft: 6 }}>
      IGL
    </span>
  );
}
export function FreeAgentBadge() {
  return (
    <span className="vt-label" style={{ color: "var(--gold)", border: "1px dashed var(--gold)", padding: "1px 6px", display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
      <UserX size={10} /> Agent libre
    </span>
  );
}
export function DataFiltersPanel({ filters, onChange, tournaments, organizations = [] }) {
  const { years, tournamentOptions, teams } = useMemo(() => filterOptions(tournaments, filters, organizations), [tournaments, filters, organizations]);
  const selectedTournament = filters.tournamentId !== "all" && !tournamentOptions.some((t) => t.id === filters.tournamentId)
    ? (tournaments || []).find((t) => t.id === filters.tournamentId) : null;

  const update = (patch) => onChange({ ...filters, ...patch });
  const toggleType = (type) => update({ types: { ...filters.types, [type]: !filters.types?.[type] } });
  const [open, setOpen] = useState(false);

  // critères actifs, chacun retirable d'un clic
  const chips = [
    num(filters.minRounds) > 0 && { key: "rounds", label: `≥ ${num(filters.minRounds)} rounds`, clear: () => update({ minRounds: "" }) },
    ...FILTER_TYPES.filter((type) => filters.types?.[type] === false).map((type) => ({ key: `type-${type}`, label: `Sans ${type}`, clear: () => toggleType(type) })),
    filters.year !== "all" && { key: "year", label: filters.year, clear: () => update({ year: "all" }) },
    filters.tournamentId !== "all" && { key: "tournament", label: (tournaments || []).find((t) => t.id === filters.tournamentId)?.name || "Tournoi", clear: () => update({ tournamentId: "all" }) },
    filters.team !== "all" && { key: "team", label: teams.find((t) => t.key === filters.team)?.name || "Équipe", clear: () => update({ team: "all" }) },
  ].filter(Boolean);

  return (
    <div className="vt-sticky-filters" style={{ marginBottom: 16 }}>
    <div className="vt-panel vt-cut" style={{ padding: open ? 14 : "8px 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: open ? 12 : 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="vt-btn vt-cut-sm" style={{ padding: "5px 10px", fontSize: 11 }} aria-expanded={open} onClick={() => setOpen(!open)}>
            <SlidersHorizontal size={13} /> Filtres {open ? "▴" : "▾"}
          </button>
          {chips.length === 0 && <span style={{ fontSize: 12, color: "var(--text-dim)" }}>Aucun filtre : toutes les données</span>}
          {chips.map((c) => (
            <span key={c.key} className="vt-chip">{c.label}<button type="button" title="Retirer ce filtre" onClick={c.clear}><X size={12} /></button></span>
          ))}
        </div>
        {chips.length > 0 && (
          <button className="vt-btn vt-cut-sm" style={{ padding: "5px 9px", fontSize: 11 }} onClick={() => onChange({ ...DEFAULT_DATA_FILTERS, types: { ...DEFAULT_DATA_FILTERS.types } })}>
            Réinitialiser
          </button>
        )}
      </div>

      {open && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, alignItems: "end" }}>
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
      </div>}
    </div>
    </div>
  );
}
// Image d'un agent : téléversée par toi (même stockage que les logos), sinon case vide en
// pointillés à la couleur du rôle. Cliquer dessus permet d'ajouter / changer l'image.
export function AgentIcon({ agent, teamLogos, onSetLogo, size = 36 }) {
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
export function RoleBadge({ role }) {
  if (!role) return null;
  const info = ROLES[role];
  return (
    <span className="vt-label" style={{ color: info.color, whiteSpace: "nowrap" }}>{info.label}</span>
  );
}
// Tableau des agents (page Agents et onglet Agents d'un tournoi)
export function AgentTable({ overview, rows = overview.agents, teamLogos, nameOf, onOpen, footer, empty, nameExtra, rowStyle, face, exportName = "agents" }) {
  return (
    <DataTable label="Agents" columnsId="agents" exportName={exportName} rows={rows} rowKey={(a) => a.agent} onRowClick={(a) => onOpen(a.agent)} minWidth={760}
      initialSort={{ key: "pickRate", dir: "desc" }} footer={footer} empty={empty} rowStyle={rowStyle}
      columns={[
        { key: "agent", label: "Agent", defaultDir: "asc", render: (a) => (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            {face ? face(a) : <AgentFace agent={a.agent} teamLogos={teamLogos} size={26} />}
            {/* rôle sous le nom (plus de colonne à part) */}
            <span style={{ display: "inline-flex", flexDirection: "column", lineHeight: 1.15 }}>
              <span className="vt-display" style={{ fontWeight: 700, fontSize: 15 }}>{a.agent}</span>
              <span style={{ fontSize: 10 }}><RoleBadge role={a.role} /></span>
            </span>
            {nameExtra && nameExtra(a)}
          </span>
        ), exportValue: (a) => a.agent },
        { key: "pickRate", label: "Pick rate", strong: true, title: "Part des maps où au moins une équipe a pris l'agent", format: pct },
        { key: "maps", label: "Maps" },
        { key: "winRate", label: "Victoires", value: (a) => (a.maps ? a.winRate : null), format: pct },
        { key: "rating", label: "Rating", format: ratingFmt },
        { key: "best", label: "Meilleur joueur", align: "left", sortable: false, exportValue: (a) => (a.bestPlayer?.ranked ? `${nameOf(a.bestPlayer.playerId)} (${fixed(a.bestPlayer.rating).replace(".", ",")})` : ""), render: (a) => (a.bestPlayer?.ranked
          ? <span style={{ fontSize: 13 }}>{nameOf(a.bestPlayer.playerId)} <span className="vt-mono" style={{ color: "var(--text-dim)" }}>{fixed(a.bestPlayer.rating)}</span></span>
          : <span style={{ color: "var(--text-dim)" }}>—</span>) },
      ]} />
  );
}
// forfeit : "walkover" (forfait avant le match) ou "abandon" (en cours de match) ; true = l'un des deux
export function ResultMark({ result, forfeit = null, style }) {
  return (
    <span className="vt-mono" title={result ? `${RESULT_WORD[result]}${forfeit ? (forfeit === "abandon" ? " (abandon)" : " (forfait)") : ""}` : "Résultat inconnu"}
      style={{ fontWeight: 700, color: RESULT_COLOR[result] || "var(--text-dim)", whiteSpace: "nowrap", ...style }}>
      {RESULT_LETTER[result] || "—"}
      {forfeit && <span style={{ marginLeft: 4, fontSize: 10, fontWeight: 600, padding: "0 3px", border: "1px solid currentColor", verticalAlign: 1 }}>{forfeit === "abandon" ? "AB" : "FF"}</span>}
    </span>
  );
}
// résultat lisible dans un tableur (« Victoire 2–1 », « Défaite (forfait) »)
const resultText = (r) => `${RESULT_WORD[r.result] || ""}${r.forfeit === "walkover" ? " (forfait)" : ` ${r.mapsWon}–${r.mapsLost}`}${r.forfeit === "abandon" ? " (abandon)" : ""}`.trim();
const NO_FILTERS = { tournamentId: "", agent: "", opponentKey: "", result: "" };
export function MatchHistoryTab({ rows, mode, teamLogos, exportName = null }) {
  const navigate = useNavigate();
  // filtres retrouvés en revenant sur la page (après avoir ouvert un match, par exemple)
  const [filters, setFilters] = usePageState(`history-${mode}`, NO_FILTERS);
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
    { key: "seq", label: "Date", title: "Ordre réel des matchs", exportValue: (r) => r.date, render: (r) => <span className="vt-mono" style={{ fontSize: 12 }}>{r.date || "—"}</span> },
    { key: "tournamentName", label: "Tournoi", align: "left", defaultDir: "asc", exportValue: (r) => `${r.tournamentName} · ${r.label}`, render: (r) => <span style={{ fontSize: 13 }}>{r.tournamentName} <span style={{ color: "var(--text-dim)" }}>· {r.label}</span></span> },
  ];
  const columns = mode === "player" ? [
    ...common,
    { key: "teamName", label: "Équipe", align: "left", defaultDir: "asc", render: (r) => <span style={{ fontSize: 13, color: "var(--text-dim)" }}>{r.teamName}</span> },
    { key: "opponentName", label: "Adversaire", align: "left", defaultDir: "asc", render: opponentCell },
    { key: "result", label: "Résultat", align: "left", value: resultSortValue, exportValue: resultText, render: resultCell },
    { key: "agents", label: "Agents", align: "left", sortable: false, render: (r) => (r.agents.length
      ? <span style={{ display: "inline-flex", gap: 3 }}>{r.agents.map((a) => <AgentFace key={a} agent={a} teamLogos={teamLogos} size={22} />)}</span>
      : <span style={{ color: "var(--text-dim)" }}>—</span>) },
    { key: "rating", label: "Rating", strong: true, format: (v) => v.toFixed(2) },
    { key: "acs", label: "ACS", format: Math.round },
    { key: "kill", label: "K / D / A", title: "Trié par kills", exportValue: (r) => (r.kill === null ? "" : `${r.kill} / ${r.death ?? "—"} / ${r.assist ?? "—"}`), render: (r) => (r.kill === null ? <span style={{ color: "var(--text-dim)" }}>—</span> : `${r.kill} / ${r.death ?? "—"} / ${r.assist ?? "—"}`) },
    { key: "kast", label: "KAST", format: (v) => `${Math.round(v)}%` },
    { key: "eloDelta", label: "Elo", title: "Elo gagné ou perdu sur ce match", format: (v) => signed(v), color: (r) => signColor(r.eloDelta) },
  ] : [
    ...common,
    { key: "opponentName", label: "Adversaire", align: "left", defaultDir: "asc", render: opponentCell },
    { key: "result", label: "Résultat", align: "left", value: resultSortValue, exportValue: resultText, render: resultCell },
    { key: "mapNames", label: "Maps", align: "left", sortable: false, exportValue: (r) => r.mapNames, render: (r) => <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{r.mapNames.join(", ") || "—"}</span> },
    { key: "roundDiff", label: "Rounds", title: "Rounds gagnés - perdus (trié par différence)", value: (r) => (r.forfeit === "walkover" ? null : r.roundDiff), exportValue: (r) => (r.forfeit === "walkover" ? "" : `${r.roundsFor}–${r.roundsAgainst}`), render: (r) => (r.forfeit === "walkover" ? <span style={{ color: "var(--text-dim)" }}>—</span> : <span style={{ color: signColor(r.roundDiff) }}>{r.roundsFor}-{r.roundsAgainst}</span>) },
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
      <DataTable label="Historique des matchs" columnsId={`historique-${mode}`} exportName={exportName || "historique-matchs"} rows={shown} rowKey={(r) => r.matchId} initialSort={{ key: "seq", dir: "desc" }}
        onRowClick={(r) => navigate({ name: "match", id: r.matchId })} minWidth={mode === "player" ? 1100 : 900}
        empty="Aucun match ne correspond à ces filtres." columns={columns} />
    </div>
  );
}
export function RecordCard({ field, entries }) {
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
export function RecordsSection({ title, entries, Card = RecordCard, emptyText = "Aucun match de ce format enregistré pour l'instant." }) {
  return (
    <div style={{ marginBottom: 28 }}>
      <div className="vt-section" style={{ marginBottom: 10 }}>{title}</div>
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
export function MapNameLink({ name }) {
  const navigate = useNavigate();
  return <button type="button" className="vt-link" onClick={() => navigate({ name: "map", map: name })}>{name}</button>;
}
// ---------- ajout d'agents / de maps ----------
// compact : un petit bouton « + Agent » qui ouvre le formulaire
export function AddGameItemForm({ kind, enabled, onAdd, compact = false }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("duelist");
  const [open, setOpen] = useState(!compact);
  if (compact && !open) {
    return (
      <button className="vt-btn vt-cut-sm" onClick={() => setOpen(true)} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <Plus size={14} /> {kind === "agent" ? "Agent" : "Map"}
      </button>
    );
  }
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
      {compact && <button className="vt-btn vt-cut-sm" title="Fermer" onClick={() => setOpen(false)}><X size={14} /></button>}
    </div>
  );
}
// Forme récente : une case par match (le plus récent à droite), cliquable
export function FormStrip({ form }) {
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
