// Pages Agents et détail d'un agent.
import { useMemo } from "react";
import { X } from "lucide-react";
import { getAgents, ROLES } from "../domain/valorant.js";
import { computeAgentOverview, computeAgentDetail, AGENT_STATS_CONFIG } from "../domain/agents.js";
import { useConfirm } from "../components/uiHelpers.js";
import { getLogo } from "../domain/stats.js";
import { useCanEdit, usePeriod } from "../components/context.jsx";
import { InfoTip, AgentIcon, AgentTable, AddGameItemForm, BackButton, StatCard, RoleBadge } from "../components/common.jsx";
import { pct, fixed } from "../components/format.js";

export function AgentsView({ tournaments, players, teamLogos, onSetLogo, onOpenAgent, gameDataVersion, settingsEnabled, onAddAgent, onRemoveAgent }) {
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
export function AgentDetail({ agent, tournaments, players, teamLogos, onSetLogo, onBack, onOpenPlayer, onOpenTeam, gameDataVersion }) {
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
