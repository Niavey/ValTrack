// Pages Maps et détail d'une map.
import { useMemo } from "react";
import { X } from "lucide-react";
import { getMaps, isCustomMap } from "../domain/valorant.js";
import { computeMapOverview, computeMapDetail } from "../domain/maps.js";
import { useConfirm } from "../components/uiHelpers.js";
import DataTable from "../components/DataTable.jsx";
import { getLogo } from "../domain/stats.js";
import { useCanEdit, usePeriod } from "../components/context.jsx";
import { InfoTip, AddGameItemForm, BackButton, StatCard, AgentIcon } from "../components/common.jsx";
import { pct } from "../components/format.js";

// ---------- onglet Maps ----------
export function MapsView({ tournaments, gameDataVersion, settingsEnabled, onAddMap, onRemoveMap, onOpenMap }) {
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
      <DataTable label="Maps" columnsId="maps" exportName="maps" rows={overview.maps} rowKey={(m) => m.map} onRowClick={(m) => onOpenMap(m.map)} minWidth={860}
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
export function MapDetail({ mapName, tournaments, teamLogos, onBack, onOpenTeam, onOpenAgent }) {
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

      <div className="vt-section" style={{ marginBottom: 8 }}>Bilan des équipes sur {mapName}</div>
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

      <div className="vt-section" style={{ marginBottom: 8 }}>Agents les plus joués sur {mapName}</div>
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
