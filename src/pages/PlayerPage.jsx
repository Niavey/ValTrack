// Page d'un joueur (profil, performances, matchs, records, comparaison).
import { useState, useMemo } from "react";
import { Plus, X, Trophy, Trash2, Swords, Pencil, UserCog, ListPlus, Crown, Flame, GitCompare, Activity } from "lucide-react";
import { validRecordEntries, pickBest, pickWorst, collectMatchRecords } from "../domain/records.js";
import { ELO_START } from "../domain/elo.js";
import { LEGEND_LEVELS } from "../domain/legends.js";
import { agentLogoKey } from "../domain/valorant.js";
import { isIgl, iglShare } from "../domain/igl.js";
import { roleLabel } from "../domain/agents.js";
import { useConfirm } from "../components/uiHelpers.js";
import { historyInPeriod } from "../domain/period.js";
import { playerMatchHistory } from "../domain/matchHistory.js";
import { recentForm, playerEloSeries, computePlayerSplits } from "../domain/insights.js";
import { playerDuos } from "../domain/meta.js";
import { CAREER_METRICS, playerStatSeries, rollingAverage, playerSeasonSplits, bestSeason, playerIglPeriods } from "../domain/playerCareer.js";
import { tournamentSeasonMap, eloSnapshotOptions } from "../domain/eloHistory.js";
import { computeEloState } from "../domain/elo.js";
import { uid, TROPHY_TYPES, TROPHY_RANK, TROPHY_COLOR, num, STAT_FIELDS, HEADLINE_KEYS, fmtStat, currentTeam, isFreeAgent, teamPeriodLabel, getLogo, getRank, countryLabel, round } from "../domain/stats.js";
import { useCanEdit, usePageTab, usePeriod, useNavigate, usePageState } from "../components/context.jsx";
import { AgentIcon, RoleBadge, MatchLink, ResultMark, BackButton, CountryFlag, RankBadge, StatCard, FreeAgentIcon, IglBadge, FreeAgentBadge, MatchHistoryTab, RecordsSection, InfoTip, FormStrip } from "../components/common.jsx";
import { signed, winColor, thStyle, tdStyle, formatPeriod } from "../components/format.js";
import { LineChart } from "../components/charts.jsx";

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
      <div className="vt-section" style={{ marginBottom: 8 }}>Trophées</div>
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
        <div style={{ display: "flex", gap: "6px 22px", flexWrap: "wrap", fontSize: 12, marginTop: 10 }}>
          <span><span style={{ color: "var(--text-dim)" }}>Rôle principal </span><RoleBadge role={role.role} /></span>
          <span title="Selon le rôle officiel de chaque agent (Viper = Smoker), les maps récentes comptant davantage">
            <span style={{ color: "var(--text-dim)" }}>Rôles officiels des agents : </span>
            {Object.entries(role.officialShares || role.shares).sort((x, y) => y[1] - x[1]).map(([r, share]) => `${roleLabel(r)} ${Math.round(share * 100)} %`).join(" · ")}
          </span>
          {role.secondary?.length > 0 && (
            <span><span style={{ color: "var(--text-dim)" }}>Polyvalence : </span>{role.secondary.map((r) => `${roleLabel(r)} situationnel${r === "sentinel" ? "le" : ""}`).join(", ")}</span>
          )}
        </div>
      )}
      {role.role && (
        <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 4 }}>
          Rôle déduit de ses agents, les maps récentes comptant davantage. Viper compte comme Sentinelle ou Smoker selon ses autres agents
          (Smoker s'il ne joue presque qu'elle).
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
export function PlayerDetail({ player, players, tournaments, teamLogos, onSetLogo, agentProfile, iglCount = null, eloHistory = [], clubStatuses = [], onOpenTeam, onAddMatch, onEditProfile, onCorrectStats, onDeletePlayer, onUpdate, onBack }) {
  const canEdit = useCanEdit();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [tab, setTab] = usePageTab("player");
  const period = usePeriod(tournaments, { playerId: player.id, allowLast: true });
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
            <button className="vt-btn vt-cut-sm" onClick={() => navigate({ name: "compare", a: player.id })}><GitCompare size={14} /> Comparer</button>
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
        <PlayerMatchesTab playerId={player.id} tournaments={tournaments} teamLogos={teamLogos} matchIds={period.ids} exportName={`${player.name} matchs`} />
      ) : tab === "performance" ? (
        <PlayerPerformance player={player} players={players} tournaments={tournaments} eloHistory={eloHistory} matchIds={period.ids} onOpenTeam={onOpenTeam} />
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

          <div className="vt-section" style={{ marginBottom: 8 }}>Autres stats</div>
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

          <div className="vt-section" style={{ marginBottom: 8 }}>Historique d'équipes</div>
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

    </div>
  );
}
function PlayerMatchesTab({ playerId, tournaments, teamLogos, matchIds = null, exportName }) {
  const rows = useMemo(() => playerMatchHistory(playerId, tournaments).filter((r) => !matchIds || matchIds.has(r.matchId)), [playerId, tournaments, matchIds]);
  return <MatchHistoryTab rows={rows} mode="player" teamLogos={teamLogos} exportName={exportName} />;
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
// Onglet « Performances » du profil joueur : meilleure saison, forme, courbe au choix, saisons,
// splits par équipe, périodes d'IGL, splits par type
function PlayerPerformance({ player, players = [], tournaments, eloHistory, matchIds = null, onOpenTeam }) {
  const navigate = useNavigate();
  const duos = useMemo(() => playerDuos(player.id, tournaments, { matchIds, minMatches: 3 }), [player.id, tournaments, matchIds]);
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "Joueur supprimé";
  // période : stats sur ses matchs ; l'Elo reste celui de tout l'historique, seule la courbe est réduite
  const splits = useMemo(() => computePlayerSplits(player.id, tournaments, { matchIds }), [player.id, tournaments, matchIds]);
  const history = useMemo(() => historyInPeriod(eloHistory, matchIds), [eloHistory, matchIds]);
  const eloSeries = useMemo(() => playerEloSeries(history), [history]);
  const form = useMemo(() => recentForm(history, 10), [history]);
  const [metric, setMetric] = usePageState("player-metric", "elo");
  const [smooth, setSmooth] = usePageState("player-smooth", false);
  const metricDef = CAREER_METRICS.find((m) => m.key === metric) || null;
  const statSeries = useMemo(() => (metricDef ? playerStatSeries(player.id, tournaments, metricDef.key, { matchIds }) : []), [player.id, tournaments, metricDef, matchIds]);
  const shown = metricDef ? (smooth ? rollingAverage(statSeries, 5) : statSeries) : eloSeries;
  // saisons (coupées aux Champions, sur tout l'historique) et gains Elo par match
  const seasons = useMemo(() => {
    const eloDelta = new Map();
    (computeEloState(tournaments).players.get(player.id)?.history || []).forEach((h) => { if (h.type === "match") eloDelta.set(h.matchId, num(h.delta)); });
    return playerSeasonSplits(player.id, tournaments, tournamentSeasonMap(tournaments), eloSnapshotOptions(tournaments).seasons.map((x) => x.year), { matchIds, eloDelta });
  }, [player.id, tournaments, matchIds]);
  const best = useMemo(() => bestSeason(seasons), [seasons]);
  const iglPeriods = useMemo(() => playerIglPeriods(player.id, tournaments, { matchIds }), [player.id, tournaments, matchIds]);
  return (
    <div>
      {best && (
        <div className="vt-panel vt-cut-sm" style={{ padding: "12px 16px", marginBottom: 22, display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap", borderLeft: "3px solid var(--gold)" }}>
          <div>
            <div className="vt-label">Meilleure saison</div>
            <div className="vt-display" style={{ fontSize: 26, fontWeight: 700, color: "var(--gold)", lineHeight: 1.1 }}>{best.label}</div>
          </div>
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
            {[["Rating", fmtStat(best.stats.rating, { decimals: 2 })], ["ACS", fmtStat(best.stats.acs, { decimals: 0 })], ["K/D", fmtStat(best.stats.kd, { decimals: 2 })], ["Bilan", `${best.wins}-${best.draws ? `${best.draws}-` : ""}${best.losses}`], ["Matchs", best.matches]].map(([k, v]) => (
              <div key={k}><div className="vt-label">{k}</div><div className="vt-mono" style={{ fontSize: 17, fontWeight: 600 }}>{v}</div></div>
            ))}
          </div>
          <span style={{ fontSize: 12, color: "var(--text-dim)", marginLeft: "auto" }}>Meilleur Rating sur une saison (au moins 5 matchs notés)</span>
        </div>
      )}

      <div className="vt-section" style={{ marginBottom: 8 }}>Forme récente</div>
      <div style={{ marginBottom: 22 }}><FormStrip form={form} /></div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div className="vt-section">Évolution · {metricDef ? metricDef.label : "Elo"}{metricDef && smooth ? " (moyenne sur 5 matchs)" : ""}</div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {[{ key: "elo", label: "Elo" }, ...CAREER_METRICS].map((m) => (
            <button key={m.key} type="button" className="vt-btn vt-cut-sm" aria-pressed={metric === m.key} onClick={() => setMetric(m.key)}
              style={{ padding: "5px 10px", fontSize: 11, background: metric === m.key ? "var(--panel-raised)" : "transparent", borderColor: metric === m.key ? "var(--steel)" : "var(--line)" }}>{m.label}</button>
          ))}
          {metricDef && (
            <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--text-dim)", cursor: "pointer", marginLeft: 4 }}>
              <input type="checkbox" checked={smooth} onChange={(e) => setSmooth(e.target.checked)} /> Lisser (5 matchs)
            </label>
          )}
        </div>
      </div>
      <div style={{ marginBottom: 22 }}>
        {metricDef ? (
          <LineChart key={metric + smooth} points={shown} format={(v) => `${v.toFixed(metricDef.decimals)}${metricDef.suffix || ""}`} color="var(--steel)"
            reference={metricDef.reference} referenceLabel={metricDef.reference != null ? String(metricDef.reference).replace(".", ",") : ""} emptyText={`Pas encore assez de matchs avec cette stat saisie (${metricDef.label}).`} />
        ) : (
          <LineChart key="elo" points={eloSeries} format={(v) => String(Math.round(v))} color="var(--red)" reference={ELO_START} referenceLabel={`départ ${ELO_START}`} />
        )}
      </div>

      <div className="vt-section" style={{ marginBottom: 4 }}>Par saison</div>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 8 }}>Une saison se termine à chaque Champions, comme dans le classement historique.</div>
      <SplitsTable rows={seasons} firstLabel="Saison" showPeriod />

      <div className="vt-section" style={{ marginBottom: 4 }}>Par équipe</div>
      <InfoTip label="D'où viennent ces chiffres ?" style={{ marginBottom: 8 }}>
        Calculés sur les matchs des tournois (tous les matchs enregistrés, appliqués au classement ou non).
        Les stats ajoutées à la main sur le profil n'y figurent pas. La colonne Elo additionne les gains et pertes de ces matchs.
      </InfoTip>
      <SplitsTable rows={splits.byTeam} firstLabel="Équipe" showPeriod onOpen={onOpenTeam} />

      <div className="vt-section" style={{ marginBottom: 4 }}>Duos</div>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 8 }}>Ses coéquipiers les plus fréquents (au moins 3 matchs ensemble) : bilan ensemble, et son Rating avec et sans eux.</div>
      {duos.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 13, marginBottom: 22 }}>Pas assez de matchs avec un même coéquipier (compositions non saisies ?).</div>
      ) : (
        <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto", marginBottom: 22 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
            <thead><tr style={{ borderBottom: "1px solid var(--line)" }}>
              <th className="vt-th" style={thStyle("left")}>Coéquipier</th>
              <th className="vt-th" style={thStyle()}>Matchs</th>
              <th className="vt-th" style={thStyle()}>Bilan</th>
              <th className="vt-th" style={thStyle()} title="Son Rating sur les matchs avec ce coéquipier">Rating avec</th>
              <th className="vt-th" style={thStyle()} title="Son Rating sur ses autres matchs">Rating sans</th>
              <th className="vt-th" style={thStyle()}>Écart</th>
            </tr></thead>
            <tbody>
              {duos.slice(0, 12).map((d) => {
                const gap = d.ratingWith !== null && d.ratingWithout !== null ? d.ratingWith - d.ratingWithout : null;
                return (
                  <tr key={d.id} className="vt-row" style={{ borderBottom: "1px solid var(--line)", cursor: "pointer" }} onClick={() => navigate({ name: "player", id: d.id })}>
                    <td style={tdStyle("left")}><span className="vt-display" style={{ fontWeight: 600, fontSize: 15 }}>{nameOf(d.id)}</span></td>
                    <td className="vt-mono" style={tdStyle()}>{d.matches}</td>
                    <td className="vt-mono" style={tdStyle()}><span style={{ color: winColor(d.winRate) }}>{d.wins}-{d.draws ? `${d.draws}-` : ""}{d.losses}</span></td>
                    <td className="vt-mono" style={{ ...tdStyle(), fontWeight: 700 }}>{d.ratingWith === null ? "—" : d.ratingWith.toFixed(2)}</td>
                    <td className="vt-mono" style={tdStyle()}>{d.ratingWithout === null ? "—" : d.ratingWithout.toFixed(2)}</td>
                    <td className="vt-mono" style={{ ...tdStyle(), color: gap === null ? "var(--text-dim)" : gap >= 0 ? "var(--green)" : "var(--red)" }}>{gap === null ? "—" : `${gap > 0 ? "+" : ""}${gap.toFixed(2)}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {iglPeriods.length > 0 && (<>
        <div className="vt-section" style={{ marginBottom: 4 }}>Périodes en tant qu'IGL</div>
        <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 8 }}>Matchs consécutifs où il était l'IGL de son équipe (coché dans le match, sinon IGL du tournoi).</div>
        <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto", marginBottom: 22 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 520 }}>
            <thead><tr style={{ borderBottom: "1px solid var(--line)" }}>
              <th className="vt-th" style={thStyle("left")}>Équipe</th>
              <th className="vt-th" style={thStyle("left")}>Période</th>
              <th className="vt-th" style={thStyle()}>Matchs</th>
              <th className="vt-th" style={thStyle()}>Bilan</th>
              <th className="vt-th" style={thStyle()}>Rating</th>
            </tr></thead>
            <tbody>
              {iglPeriods.map((p, i) => (
                <tr key={i} className="vt-row" style={{ borderBottom: "1px solid var(--line)", cursor: "pointer" }} onClick={() => onOpenTeam?.(p.org)}>
                  <td style={tdStyle("left")}><span className="vt-display" style={{ fontWeight: 600, fontSize: 15 }}>{p.teamName}</span></td>
                  <td style={{ ...tdStyle("left"), fontSize: 12, color: "var(--text-dim)" }}>{formatPeriod(p.first, p.last, false)}</td>
                  <td className="vt-mono" style={tdStyle()}>{p.matches}</td>
                  <td className="vt-mono" style={tdStyle()}><span style={{ color: winColor(p.wins + p.losses ? p.wins / (p.wins + p.losses) : null) }}>{p.wins}-{p.draws ? `${p.draws}-` : ""}{p.losses}</span></td>
                  <td className="vt-mono" style={{ ...tdStyle(), fontWeight: 700 }}>{p.rating === null ? "—" : p.rating.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>)}

      <div className="vt-section" style={{ marginBottom: 8 }}>Par type de tournoi</div>
      <SplitsTable rows={splits.byType} firstLabel="Type" />
    </div>
  );
}
