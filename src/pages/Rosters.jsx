// Classement des rosters : chaque époque (même roster, même IGL) de chaque organisation.
import { useMemo } from "react";
import { Trophy } from "lucide-react";
import { allRosterEras } from "../domain/rosterEras.js";
import { usePageState, useNavigate } from "../components/context.jsx";
import { InfoTip, IglBadge } from "../components/common.jsx";
import DataTable from "../components/DataTable.jsx";
import { pct, signed, winColor, formatPeriod, daysBetween, durationText } from "../components/format.js";

const record = (r) => `${r.wins}-${r.draws ? `${r.draws}-` : ""}${r.losses}`;

export function RostersView({ tournaments, players }) {
  const navigate = useNavigate();
  const [minMatches, setMinMatches] = usePageState("rosters-min", 10);
  const nameOf = useMemo(() => { const m = new Map(players.map((p) => [p.id, p.name])); return (id) => m.get(id) || "?"; }, [players]);
  const all = useMemo(() => allRosterEras(tournaments), [tournaments]);
  const rows = all.filter((e) => e.record.matches >= Math.max(0, Number(minMatches) || 0)).map((e) => ({
    ...e, id: `${e.org}|${e.index}`, matches: e.record.matches, eloChange: e.record.eloChange,
    duration: daysBetween(e.from, e.to), titleCount: e.titles.length, rosterText: e.core.map(nameOf).join(", "), iglName: e.igl ? nameOf(e.igl) : null,
  }));
  return (
    <div>
      <div className="vt-panel vt-cut" style={{ padding: "18px 22px", marginBottom: 16 }}>
        <div className="vt-display" style={{ fontSize: 26, fontWeight: 700 }}>Rosters</div>
        <div style={{ fontSize: 13, color: "var(--text-dim)" }}>Chaque composition de chaque organisation : une organisation peut avoir changé plusieurs fois de roster.</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
        <label style={{ fontSize: 13, color: "var(--text-dim)", display: "inline-flex", alignItems: "center", gap: 8 }}>
          Matchs minimum
          <input type="number" min="0" className="vt-input vt-mono" style={{ width: 80 }} value={minMatches} onChange={(e) => setMinMatches(e.target.value)} />
        </label>
        <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{rows.length} rosters sur {all.length}</span>
      </div>
      <InfoTip label="Comment sont faits les rosters ?" style={{ marginBottom: 10 }}>
        Le roster d'un tournoi réunit les joueurs qui ont joué au moins la moitié des maps de l'équipe ; l'IGL est celui
        qui a mené le plus de maps. Un nouveau roster commence quand la composition ou l'IGL change d'un tournoi au suivant
        (mêmes époques que dans l'onglet Histoire d'une équipe). Elo : gagné ou perdu sur ses matchs ; Elo max : le plus haut atteint.
      </InfoTip>
      <DataTable label="Rosters" columnsId="rosters" exportName="rosters" rows={rows} rowKey={(r) => r.id} minWidth={1300}
        onRowClick={(r) => navigate({ name: "team", key: r.org, tab: "history" })}
        initialSort={{ key: "eloPeak", dir: "desc" }} empty="Aucun roster avec ce minimum de matchs."
        columns={[
          { key: "teamName", label: "Équipe", defaultDir: "asc", render: (r) => (
            <span><span className="vt-display" style={{ fontWeight: 700, fontSize: 15 }}>{r.teamName}</span>
              <span style={{ display: "block", fontSize: 11, color: "var(--text-dim)" }}>Époque {r.index + 1}</span></span>) },
          { key: "rosterText", label: "Roster", align: "left", sortable: false, render: (r) => (
            <span style={{ fontSize: 12, whiteSpace: "normal", display: "inline-flex", flexWrap: "wrap", gap: "2px 8px", maxWidth: 320 }}>
              {r.core.length ? r.core.map((id) => <span key={id} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>{nameOf(id)}{id === r.igl && <IglBadge />}</span>) : <span style={{ color: "var(--text-dim)" }}>Roster inconnu</span>}
            </span>) },
          { key: "from", label: "Période", align: "left", render: (r) => <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{formatPeriod(r.from, r.to, false)}</span> },
          { key: "duration", label: "Durée", format: durationText },
          { key: "matches", label: "Matchs" },
          { key: "record", label: "Bilan", value: (r) => r.record.wins, render: (r) => <span style={{ color: winColor(r.winRate) }}>{record(r.record)}</span>, exportValue: (r) => record(r.record) },
          { key: "winRate", label: "Victoires", format: pct, exportPct: true, color: (r) => winColor(r.winRate) },
          { key: "mapRate", label: "Maps", title: "Part des maps gagnées", format: pct, exportPct: true },
          { key: "rating", label: "Rating", title: "Rating moyen des joueurs", format: (v) => v.toFixed(2) },
          { key: "eloChange", label: "Elo", format: signed, color: (r) => (r.eloChange >= 0 ? "var(--green)" : "var(--red)") },
          { key: "eloPeak", label: "Elo max", strong: true, format: (v) => String(Math.round(v)) },
          { key: "titleCount", label: "Titres", render: (r) => (r.titleCount ? <span style={{ color: "var(--gold)", display: "inline-flex", alignItems: "center", gap: 4 }}><Trophy size={12} />{r.titleCount}</span> : "—") },
        ]} />
    </div>
  );
}
