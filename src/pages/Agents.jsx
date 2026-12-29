// Pages Agents et détail d'un agent.
import { useMemo } from "react";
import { X, ChevronDown, ChevronUp } from "lucide-react";
import { getAgents, ROLES } from "../domain/valorant.js";
import { computeAgentOverview, computeAgentDetail, AGENT_STATS_CONFIG, collectAgentMaps } from "../domain/agents.js";
import { agentMapHeatmap } from "../domain/meta.js";
import { FILTER_TYPES } from "../domain/filters.js";
import { useConfirm } from "../components/uiHelpers.js";
import { getLogo } from "../domain/stats.js";
import { useCanEdit, usePeriod, usePageState } from "../components/context.jsx";
import { InfoTip, AgentIcon, AgentTable, AddGameItemForm, BackButton, RoleBadge } from "../components/common.jsx";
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
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 auto" }}>{bar()}</div>
        {canEdit && <AddGameItemForm kind="agent" enabled={settingsEnabled} onAdd={onAddAgent} compact />}
      </div>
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
      <MetaHeatmap tournaments={scoped} teamLogos={teamLogos} onOpenAgent={onOpenAgent} gameDataVersion={gameDataVersion} />
    </div>
  );
}

// Heatmap des pick rates agents × maps, filtrable par type de tournoi (la période vient de la barre)
function MetaHeatmap({ tournaments, teamLogos, onOpenAgent, gameDataVersion }) {
  const [types, setTypes] = usePageState("meta-types", Object.fromEntries(FILTER_TYPES.map((t) => [t, true])));
  const typesKey = JSON.stringify(types);
  const heat = useMemo(() => {
    const on = JSON.parse(typesKey);
    // un type hors de la liste (ex. « Autre ») reste toujours compté
    const kept = tournaments.filter((t) => !FILTER_TYPES.includes(t.type) || on[t.type] !== false);
    return agentMapHeatmap(collectAgentMaps(kept));
  }, [tournaments, typesKey, gameDataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const cell = (rate) => {
    if (rate === null) return { background: "transparent", color: "var(--text-dim)" };
    const a = Math.min(1, rate);
    return { background: `rgba(255,70,85,${(0.08 + a * 0.82).toFixed(3)})`, color: a > 0.45 ? "#fff" : a > 0 ? "var(--text)" : "var(--text-dim)" };
  };
  return (
    <div style={{ marginTop: 26 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div className="vt-section">Pick rate par map</div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {FILTER_TYPES.map((type) => (
            <label key={type} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
              <input type="checkbox" checked={types[type] !== false} onChange={() => setTypes({ ...types, [type]: types[type] === false })} />{type}
            </label>
          ))}
        </div>
      </div>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 8 }}>
        Part des compositions (une par équipe et par map) qui contiennent l'agent, sur les {heat.totalComps} compositions saisies. La période choisie en haut s'applique aussi.
      </div>
      {heat.maps.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 13 }}>Aucune map avec des agents saisis sur ce périmètre.</div>
      ) : (
        <div className="vt-panel vt-cut-sm vt-scroll" style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "separate", borderSpacing: 2, fontSize: 12 }}>
            <thead>
              <tr>
                <th className="vt-th" style={{ padding: "6px 10px", textAlign: "left", position: "sticky", left: 0, background: "var(--panel)", zIndex: 1 }}>Map</th>
                {heat.agents.map((a) => (
                  <th key={a.agent} title={`${a.agent} · ${Math.round(a.rate * 100)} % des compositions`} style={{ padding: "4px 2px", verticalAlign: "bottom", cursor: "pointer" }} onClick={() => onOpenAgent?.(a.agent)}>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                      <AgentIcon agent={a.agent} teamLogos={teamLogos} size={24} />
                      <span style={{ writingMode: "vertical-rl", transform: "rotate(180deg)", fontSize: 11, color: ROLES[a.role]?.color || "var(--text-dim)", fontWeight: 500, whiteSpace: "nowrap" }}>{a.agent}</span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {heat.maps.map((m) => (
                <tr key={m.map}>
                  <td style={{ padding: "6px 10px", whiteSpace: "nowrap", position: "sticky", left: 0, background: "var(--panel)", zIndex: 1 }}>
                    <span className="vt-display" style={{ fontWeight: 700, fontSize: 14 }}>{m.map}</span>
                    <span className="vt-mono" style={{ fontSize: 10, color: "var(--text-dim)", marginLeft: 6 }}>{m.comps}</span>
                  </td>
                  {heat.agents.map((a) => {
                    const rate = heat.rate(m.map, a.agent);
                    return (
                      <td key={a.agent} className="vt-mono" title={`${a.agent} sur ${m.map} : ${rate === null ? "—" : Math.round(rate * 100) + " %"}`}
                        style={{ ...cell(rate), width: 38, minWidth: 38, height: 28, textAlign: "center", borderRadius: 2, fontSize: 11 }}>
                        {rate ? Math.round(rate * 100) : "·"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", fontSize: 11, color: "var(--text-dim)" }}>
            Rare <span style={{ width: 120, height: 8, borderRadius: 2, background: "linear-gradient(90deg, rgba(255,70,85,0.08), rgba(255,70,85,0.9))" }} /> Fréquent · en %
          </div>
        </div>
      )}
    </div>
  );
}
// nombre de meilleurs joueurs affichés avant « Voir tout »
const TOP_PLAYERS = 10;

export function AgentDetail({ agent, tournaments, players, teamLogos, onSetLogo, onBack, onOpenPlayer, onOpenTeam, gameDataVersion }) {
  const data = useMemo(() => computeAgentDetail(agent, tournaments), [agent, tournaments, gameDataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showAll, setShowAll] = usePageState(`agent-all:${agent}`, false);
  const playerName = (id) => players.find((p) => p.id === id)?.name || "?";
  const ranked = data.players.filter((p) => p.ranked);
  const others = data.players.filter((p) => !p.ranked);
  // replié : les 10 premiers classés ; déplié : tous, puis ceux qui ont trop peu de maps (grisés)
  const folded = (ranked.length ? ranked : others).slice(0, TOP_PLAYERS);
  const shown = showAll ? [...ranked, ...others] : folded;
  const canExpand = data.players.length > folded.length;
  const roleColor = ROLES[data.role]?.color || "var(--red)";
  const playerRow = (p, i) => (
    <tr key={p.playerId} className="vt-row" style={{ borderBottom: "1px solid var(--line)", cursor: "pointer", opacity: p.ranked ? 1 : 0.55 }} onClick={() => onOpenPlayer(p.playerId)}>
      <td className="vt-mono" style={{ padding: "8px 0 8px 14px", color: "var(--text-dim)", fontSize: 12, width: 28 }}>{p.ranked ? i + 1 : ""}</td>
      <td style={{ padding: "8px 10px" }}>
        <div className="vt-display" style={{ fontWeight: 600 }}>{playerName(p.playerId)}</div>
        {p.teams.length > 0 && <div style={{ fontSize: 11, color: "var(--text-dim)" }}>{p.teams.join(", ")}</div>}
      </td>
      <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700 }}>{fixed(p.rating)}</td>
      <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right" }}>{p.acs === null ? "—" : Math.round(p.acs)}</td>
      <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right" }}>{p.maps}</td>
      <td className="vt-mono" style={{ padding: "8px 14px 8px 10px", textAlign: "right" }}>{pct(p.winRate)}</td>
    </tr>
  );
  const stat = (label, value, color) => (
    <div style={{ minWidth: 90 }}>
      <div className="vt-label" style={{ fontSize: 10 }}>{label}</div>
      <div className="vt-mono vt-display" style={{ fontSize: 26, fontWeight: 600, color: color || "var(--text)", lineHeight: 1.1 }}>{value}</div>
    </div>
  );
  return (
    <div>
      <BackButton fallbackLabel="Agents" onFallback={onBack} style={{ marginBottom: 16 }} />
      {/* en-tête : agent, rôle et chiffres clés dans un seul bandeau, à la couleur du rôle */}
      <div className="vt-panel vt-cut" style={{ padding: "18px 22px", marginBottom: 20, borderLeft: `3px solid ${roleColor}`,
        background: `linear-gradient(90deg, color-mix(in srgb, ${roleColor} 10%, transparent), transparent 60%), var(--panel)`,
        display: "flex", alignItems: "center", gap: "16px 28px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, flex: "1 1 220px" }}>
          <AgentIcon agent={data.agent} teamLogos={teamLogos} onSetLogo={onSetLogo} size={64} />
          <div>
            <h1 className="vt-display" style={{ fontSize: 30, fontWeight: 700, textTransform: "uppercase", lineHeight: 1.1 }}>{data.agent}</h1>
            <RoleBadge role={data.role} />
          </div>
        </div>
        <div style={{ display: "flex", gap: "12px 28px", flexWrap: "wrap" }}>
          {stat("Pick rate", pct(data.pickRate), roleColor)}
          {stat("Maps jouées", data.maps)}
          {stat("Victoires", data.maps ? pct(data.winRate) : "—", "var(--green)")}
          {stat("Rating moyen", fixed(data.rating))}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 440px), 1fr))", gap: "0 20px", alignItems: "start" }}>
        <div>
          <div className="vt-section" style={{ marginBottom: 8 }}>Pick rate par map</div>
          {data.byMap.length === 0 ? (
            <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Aucune map avec agents saisis.</div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: 8, marginBottom: 22 }}>
              {data.byMap.map((r) => (
                <div key={r.mapName} className="vt-panel vt-cut-sm" style={{ padding: "10px 12px" }} title={`${r.picked} / ${r.played} map${r.played > 1 ? "s" : ""}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 6 }}>
                    <span className="vt-display" style={{ fontWeight: 600, fontSize: 14 }}>{r.mapName}</span>
                    <span className="vt-mono" style={{ fontWeight: 700 }}>{pct(r.pickRate)}</span>
                  </div>
                  <div style={{ height: 4, background: "var(--panel-raised)", margin: "6px 0 4px" }}><div style={{ height: "100%", width: `${Math.round(r.pickRate * 100)}%`, background: roleColor }} /></div>
                  <div style={{ fontSize: 11, color: "var(--text-dim)" }}>{r.picked} / {r.played} map{r.played > 1 ? "s" : ""}</div>
                </div>
              ))}
            </div>
          )}

        </div>

        <div>
          <div className="vt-section" style={{ marginBottom: 4 }}>Meilleurs joueurs</div>
          <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 8 }}>
            Classés par Rating, à partir de {AGENT_STATS_CONFIG.minMapsForBestPlayers} maps sur l'agent{showAll && others.length ? " ; les autres sont en grisé" : ""}.
          </div>
          {data.players.length === 0 ? (
            <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Personne n'a encore joué cet agent.</div>
          ) : (
            <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto", marginBottom: 22 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 420 }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--line)" }}>
                    <th className="vt-th" style={{ padding: "9px 0 9px 14px", cursor: "default" }} />
                    {["Joueur", "Rating", "ACS", "Maps", "Victoires"].map((h, i) => <th key={h} className="vt-th" style={{ padding: i === 4 ? "9px 14px 9px 10px" : "9px 10px", textAlign: i ? "right" : "left", cursor: "default" }}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>{shown.map(playerRow)}</tbody>
              </table>
              {canExpand && (
                <button className="vt-btn" onClick={() => setShowAll(!showAll)}
                  style={{ width: "100%", border: "none", borderTop: "1px solid var(--line)", display: "flex", justifyContent: "center", alignItems: "center", gap: 6, padding: "9px 0" }}>
                  {showAll ? <><ChevronUp size={14} /> Réduire</> : <><ChevronDown size={14} /> Voir tout ({data.players.length})</>}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="vt-section" style={{ marginBottom: 8 }}>Équipes qui le jouent le plus</div>
      {data.teams.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>—</div>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 22 }}>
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
