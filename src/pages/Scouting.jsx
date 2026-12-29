// Scouting : chercher des profils par rôle et contraintes ; chaque stat est située en
// percentile parmi les joueurs du même rôle.
import { useMemo } from "react";
import { scoutPlayers, ratingsBySeason, SCOUT_METRICS } from "../domain/scouting.js";
import { buildFilteredLeaderboardPlayers, DEFAULT_DATA_FILTERS, FILTER_TYPES } from "../domain/filters.js";
import { ROLES } from "../domain/valorant.js";
import { countryLabel, currentTeam } from "../domain/stats.js";
import { usePageState, useNavigate } from "../components/context.jsx";
import { CountryFlag, RoleBadge, InfoTip } from "../components/common.jsx";
import { Field } from "../components/ui.jsx";
import DataTable from "../components/DataTable.jsx";

const DEFAULT = { role: "all", nationality: "all", minMatches: 10, freeAgentsOnly: false, year: "all", types: { ...DEFAULT_DATA_FILTERS.types } };

// couleur d'un percentile : rouge (bas) → neutre → vert (haut)
const pctColor = (p) => (p === null ? "var(--text-dim)" : p >= 80 ? "var(--green)" : p >= 60 ? "#A7E3B5" : p >= 40 ? "var(--text)" : p >= 20 ? "#F2A3A9" : "var(--red)");
function PctPill({ value }) {
  if (value === null || value === undefined) return null;
  return <span className="vt-mono" title={`Meilleur que ${value} % des joueurs du même rôle`} style={{ fontSize: 10, marginLeft: 6, padding: "1px 4px", borderRadius: 2, border: `1px solid ${pctColor(value)}`, color: pctColor(value) }}>{value}</span>;
}

export function ScoutingView({ tournaments, players, agentPlays = [] }) {
  const navigate = useNavigate();
  const [filters, setFilters] = usePageState("scout-filters", DEFAULT);
  const f = { ...DEFAULT, ...filters };
  const update = (patch) => setFilters({ ...f, ...patch });

  const years = useMemo(() => [...new Set((tournaments || []).map((t) => String(t.date || "").slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))].sort().reverse(), [tournaments]);
  const nationalities = useMemo(() => [...new Set(players.map((p) => p.nationality).filter(Boolean))].sort((a, b) => countryLabel(a).localeCompare(countryLabel(b), "fr")), [players]);
  const typesKey = JSON.stringify(f.types);
  const scoped = useMemo(() => buildFilteredLeaderboardPlayers(players, tournaments, { ...DEFAULT_DATA_FILTERS, types: JSON.parse(typesKey), year: f.year }), [players, tournaments, typesKey, f.year]);
  const progression = useMemo(() => ratingsBySeason(tournaments), [tournaments]);
  const rows = useMemo(() => scoutPlayers(scoped, agentPlays, progression, f)
    .map((r) => ({ ...r, name: r.player.name, team: currentTeam(r.player) || "" })),
  [scoped, agentPlays, progression, f.role, f.nationality, f.minMatches, f.freeAgentsOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  const season = rows.find((r) => r.progression?.current)?.progression;

  const metricColumn = (m) => ({
    key: m.key, label: m.label, title: `${m.label} — pastille : percentile parmi le même rôle`,
    value: (r) => r.values[m.key], exportValue: (r) => (r.values[m.key] === null ? "" : Number(r.values[m.key].toFixed(m.decimals))),
    render: (r) => (r.values[m.key] === null ? "—" : <>{r.values[m.key].toFixed(m.decimals)}{m.suffix || ""}<PctPill value={r.pct[m.key]} /></>),
  });

  return (
    <div>
      <div className="vt-panel vt-cut" style={{ padding: "18px 22px", marginBottom: 16 }}>
        <div className="vt-display" style={{ fontSize: 26, fontWeight: 700 }}>Scouting</div>
        <div style={{ fontSize: 13, color: "var(--text-dim)" }}>Trouver les meilleurs profils selon un rôle et des contraintes. Chaque stat est située par rapport aux joueurs du même rôle.</div>
      </div>

      <div className="vt-panel vt-cut" style={{ padding: 14, marginBottom: 12 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, alignItems: "end" }}>
          <Field label="Rôle">
            <select className="vt-select" style={{ width: "100%" }} value={f.role} onChange={(e) => update({ role: e.target.value })}>
              <option value="all">Tous les rôles</option>
              {Object.entries(ROLES).map(([key, r]) => <option key={key} value={key}>{r.label}</option>)}
            </select>
          </Field>
          <Field label="Nationalité">
            <select className="vt-select" style={{ width: "100%" }} value={f.nationality} onChange={(e) => update({ nationality: e.target.value })}>
              <option value="all">Toutes</option>
              {nationalities.map((n) => <option key={n} value={n}>{countryLabel(n)}</option>)}
            </select>
          </Field>
          <Field label="Année">
            <select className="vt-select" style={{ width: "100%" }} value={f.year} onChange={(e) => update({ year: e.target.value })}>
              <option value="all">Toutes</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </Field>
          <Field label="Matchs minimum">
            <input type="number" min="0" className="vt-input vt-mono" style={{ width: "100%" }} value={f.minMatches} onChange={(e) => update({ minMatches: e.target.value })} />
          </Field>
          <Field label="Type de tournoi">
            <div className="vt-panel vt-cut-sm" style={{ display: "flex", gap: 10, minHeight: 38, alignItems: "center", padding: "7px 10px", flexWrap: "wrap" }}>
              {FILTER_TYPES.map((type) => (
                <label key={type} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap" }}>
                  <input type="checkbox" checked={f.types?.[type] !== false} onChange={() => update({ types: { ...f.types, [type]: f.types?.[type] === false } })} />{type}
                </label>
              ))}
            </div>
          </Field>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer", minHeight: 38 }}>
            <input type="checkbox" checked={f.freeAgentsOnly} onChange={(e) => update({ freeAgentsOnly: e.target.checked })} /> Sans équipe seulement
          </label>
        </div>
      </div>

      <InfoTip label="Comment lire ce tableau ?" style={{ marginBottom: 10 }}>
        La pastille à côté d'une stat est un percentile : 92 veut dire meilleur que 92 % des joueurs du même rôle
        (rôle calculé d'après les agents joués), parmi ceux qui ont le minimum de matchs sur le périmètre choisi.
        Les filtres de nationalité et « sans équipe » ne changent pas ce groupe de référence.
        Le score est la moyenne des percentiles connus. La progression compare le Rating de la saison {season?.current || "en cours"} à
        celui de la saison {season?.previous || "précédente"} (au moins 3 matchs notés sur chacune ; saisons coupées aux Champions).
      </InfoTip>

      <DataTable label="Scouting" columnsId="scouting" exportName="scouting" rows={rows} rowKey={(r) => r.id} onRowClick={(r) => navigate({ name: "player", id: r.id })} minWidth={1200}
        initialSort={{ key: "score", dir: "desc" }} empty="Aucun joueur ne correspond à ces critères."
        columns={[
          { key: "name", label: "Joueur", defaultDir: "asc", render: (r) => (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {r.player.nationality && <CountryFlag code={r.player.nationality} />}
              <span>
                <span className="vt-display" style={{ fontWeight: 700, fontSize: 15 }}>{r.name}</span>
                <span style={{ display: "block", fontSize: 11, color: "var(--text-dim)" }}>{r.team || "Sans équipe"}</span>
              </span>
            </span>) },
          { key: "role", label: "Rôle", align: "left", value: (r) => (r.role ? ROLES[r.role]?.label : null), render: (r) => (r.role ? <RoleBadge role={r.role} /> : "—") },
          { key: "matches", label: "Matchs", value: (r) => r.values.matches },
          { key: "score", label: "Score", title: "Moyenne des percentiles", strong: true, render: (r) => (r.score === null ? "—" : <span style={{ color: pctColor(r.score), fontWeight: 700 }}>{r.score}</span>) },
          ...SCOUT_METRICS.map(metricColumn),
          { key: "progression", label: "Progression", title: "Rating saison en cours − saison précédente",
            value: (r) => r.progression?.delta ?? null, exportValue: (r) => (r.progression?.delta == null ? "" : Number(r.progression.delta.toFixed(2))),
            render: (r) => (r.progression?.delta == null ? "—" : (
              <span title={`${r.progression.previous} : ${r.progression.ratingBefore.toFixed(2)} → ${r.progression.current} : ${r.progression.ratingNow.toFixed(2)}`}
                style={{ color: r.progression.delta >= 0 ? "var(--green)" : "var(--red)" }}>{r.progression.delta > 0 ? "+" : ""}{r.progression.delta.toFixed(2)}</span>
            )) },
        ]} />
    </div>
  );
}
