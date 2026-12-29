// Comparateur de deux joueurs, en quatre espaces : Performances, Évolution, Style de jeu,
// Historique commun (onglets sur mobile, empilés sur ordinateur).
import { useMemo, useState } from "react";
import { ArrowLeftRight, Search, X } from "lucide-react";
import { COMPARE_ROWS, COMPARE_GROUPS, rowGap, playerCompareValues, rowWinner, sharedMatches, commonMaps, compareAgents,
  playerMatchSeries, ratingRegularity, recentForm, ratingBySeason, seasonsSideBySide, playstyle } from "../domain/playerCompare.js";
import { eloSnapshotOptions, tournamentSeasonMap } from "../domain/eloHistory.js";
import { ROLES } from "../domain/valorant.js";
import { historyInPeriod } from "../domain/period.js";
import { playerEloSeries } from "../domain/insights.js";
import { ELO_START } from "../domain/elo.js";
import { currentTeam, getLogo } from "../domain/stats.js";
import { usePeriod, useNavigate, usePageState } from "../components/context.jsx";
import { BackButton, CountryFlag, MatchLink, ResultMark, AgentIcon, MapNameLink } from "../components/common.jsx";
import { MultiLineChart } from "../components/charts.jsx";

const COLOR = { A: "var(--red)", B: "var(--steel)" };
const fmt = (v, row) => (v === null || v === undefined ? "—" : `${row.signed && v > 0 ? "+" : ""}${v.toFixed(row.decimals)}${row.suffix || ""}`);
const recordText = (r) => `${r.wins}V${r.draws ? ` ${r.draws}N` : ""} ${r.losses}D`;

// choix d'un joueur par recherche (nom ou équipe)
function PlayerPicker({ players, exclude, onPick, onCancel, autoFocus = true }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const list = players
    .filter((p) => p.id !== exclude && (!q || p.name.toLowerCase().includes(q) || (currentTeam(p) || "").toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" }))
    .slice(0, 8);
  return (
    <div style={{ width: "100%" }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <div style={{ position: "relative", flex: 1 }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-dim)" }} />
          <input className="vt-input" style={{ width: "100%", paddingLeft: 30 }} placeholder="Rechercher un joueur ou une équipe…" value={query}
            onChange={(e) => setQuery(e.target.value)} autoFocus={autoFocus}
            onKeyDown={(e) => { if (e.key === "Enter" && list[0]) onPick(list[0].id); if (e.key === "Escape") onCancel?.(); }} />
        </div>
        {onCancel && <button className="vt-btn vt-cut-sm" onClick={onCancel} title="Annuler"><X size={14} /></button>}
      </div>
      <div className="vt-panel vt-cut-sm" style={{ marginTop: 6, maxHeight: 280, overflowY: "auto" }}>
        {list.length === 0 && <div style={{ padding: 12, fontSize: 13, color: "var(--text-dim)" }}>Aucun joueur trouvé.</div>}
        {list.map((p) => (
          <button key={p.id} type="button" className="vt-row" onClick={() => onPick(p.id)}
            style={{ display: "flex", width: "100%", gap: 8, alignItems: "center", padding: "8px 12px", background: "transparent", border: "none", borderBottom: "1px solid var(--line)", color: "inherit", font: "inherit", cursor: "pointer", textAlign: "left" }}>
            <span className="vt-display" style={{ fontSize: 15, fontWeight: 600 }}>{p.name}</span>
            <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{currentTeam(p) || ""}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function PlayerHead({ player, side, teamLogos, elo, onChange }) {
  const navigate = useNavigate();
  const logo = getLogo(teamLogos, currentTeam(player));
  return (
    <div style={{ flex: "1 1 0", minWidth: 0, display: "flex", flexDirection: "column", alignItems: side === "A" ? "flex-start" : "flex-end", textAlign: side === "A" ? "left" : "right", gap: 4 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexDirection: side === "A" ? "row" : "row-reverse" }}>
        {logo && <img src={logo} className="vt-logo-lg" alt="" />}
        <div style={{ minWidth: 0 }}>
          <button type="button" className="vt-link vt-display" onClick={() => navigate({ name: "player", id: player.id })}
            style={{ fontSize: "clamp(18px, 5vw, 28px)", fontWeight: 700, textTransform: "uppercase", color: COLOR[side], overflowWrap: "anywhere" }}>{player.name}</button>
          <div style={{ fontSize: 13, color: "var(--text-dim)", display: "flex", gap: 6, alignItems: "center", justifyContent: side === "A" ? "flex-start" : "flex-end" }}>
            {player.nationality && <CountryFlag code={player.nationality} />}{currentTeam(player) || "Sans équipe"}
          </div>
          {elo != null && <div className="vt-mono" style={{ fontSize: 13, color: COLOR[side], marginTop: 2 }}>{Math.round(elo)} Elo</div>}
        </div>
      </div>
      <button className="vt-btn vt-cut-sm" style={{ fontSize: 12, padding: "4px 10px" }} onClick={onChange}>Changer</button>
    </div>
  );
}

// une ligne de stat : valeur A · libellé (+ écart) · valeur B, puis deux barres rapportées à la
// meilleure des deux valeurs (la plus courte montre l'écart)
function StatRow({ row, a, b, last }) {
  const winner = rowWinner(row, a, b);
  const gap = rowGap(row, a, b);
  const max = Math.max(Math.abs(a ?? 0), Math.abs(b ?? 0));
  const share = (v) => (max > 0 && v !== null ? (Math.abs(v) / max) * 100 : 0);
  const value = (v, side) => (
    <span className="vt-mono" style={{ fontSize: 17, fontWeight: winner === side ? 700 : 500, textAlign: side === "A" ? "left" : "right",
      color: winner === side ? COLOR[side] : winner ? "var(--text-dim)" : "var(--text)" }}>{fmt(v, row)}</span>
  );
  const bar = (v, side) => (
    <div style={{ height: 4, background: "rgba(255,255,255,0.05)", display: "flex", justifyContent: side === "A" ? "flex-end" : "flex-start" }}>
      <div style={{ width: `${share(v)}%`, background: COLOR[side], opacity: winner && winner !== side ? 0.3 : 0.85 }} />
    </div>
  );
  return (
    <div style={{ padding: "8px 0", borderBottom: last ? "none" : "1px solid var(--line)" }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: 8 }}>
        {value(a, "A")}
        <div style={{ textAlign: "center", lineHeight: 1.2 }}>
          <div className="vt-label" style={{ fontSize: 10 }}>{row.label}</div>
          {gap && <div className="vt-mono" style={{ fontSize: 11, color: COLOR[gap.side] }}>{gap.side === "A" ? "◂ " : ""}{gap.text}{gap.side === "B" ? " ▸" : ""}</div>}
        </div>
        {value(b, "B")}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, marginTop: 5 }}>
        {bar(a, "A")}
        {bar(b, "B")}
      </div>
    </div>
  );
}

function Panel({ title, children, style }) {
  return (
    <div style={{ marginBottom: 22, ...style }}>
      <div className="vt-section" style={{ marginBottom: 8 }}>{title}</div>
      {children}
    </div>
  );
}
const SPACES = [
  { key: "perf", label: "Performances" },
  { key: "evolution", label: "Évolution" },
  { key: "style", label: "Style de jeu" },
  { key: "shared", label: "Historique commun" },
];
function Space({ id, tab, title, children }) {
  return (
    <section className={"vt-cmp-space" + (tab === id ? " active" : "")} style={{ marginBottom: 30 }}>
      <h2 className="vt-display vt-cmp-title" style={{ fontSize: 22, fontWeight: 700, margin: "0 0 12px", paddingBottom: 6, borderBottom: "1px solid var(--line)" }}>{title}</h2>
      {children}
    </section>
  );
}
const ratingText = (v) => (v === null || v === undefined ? "—" : v.toFixed(2));
const sideName = (side, a, b) => (side === "A" ? a.name : b.name);

// carte de régularité d'un joueur
function RegularityCard({ side, player, reg }) {
  const line = (label, x) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
      <span style={{ color: "var(--text-dim)" }}>{label}</span>
      {x ? (
        <span style={{ textAlign: "right", minWidth: 0 }}>
          <b className="vt-mono">{ratingText(x.rating)}</b>{" "}
          <MatchLink id={x.matchId}>vs {x.opponent}</MatchLink>
          <div style={{ fontSize: 11, color: "var(--text-dim)" }}>{x.tournamentName} · {x.date}</div>
        </span>
      ) : <span>—</span>}
    </div>
  );
  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: "8px 12px", borderTop: `2px solid ${COLOR[side]}` }}>
      <div className="vt-display" style={{ fontWeight: 700, marginBottom: 4, color: COLOR[side] }}>{player.name}</div>
      {reg.count === 0 ? <div style={{ fontSize: 13, color: "var(--text-dim)", padding: "6px 0" }}>Aucun Rating saisi.</div> : (<>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
          <span style={{ color: "var(--text-dim)" }}>Matchs notés</span><b className="vt-mono">{reg.count}</b>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--line)", fontSize: 13 }} title="Écart-type du Rating match par match : plus il est bas, plus le joueur est régulier">
          <span style={{ color: "var(--text-dim)" }}>Écart d'un match à l'autre</span><b className="vt-mono">{reg.stdDev === null ? "—" : `± ${reg.stdDev.toFixed(2)}`}</b>
        </div>
        {line("Meilleur match", reg.best)}
        {line("Pire match", reg.worst)}
      </>)}
    </div>
  );
}

// forme récente : pastilles des 10 derniers matchs, Rating en dessous
function FormCard({ side, player, form }) {
  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: "8px 12px", borderTop: `2px solid ${COLOR[side]}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 8 }}>
        <span className="vt-display" style={{ fontWeight: 700, color: COLOR[side] }}>{player.name}</span>
        <span className="vt-mono" style={{ fontSize: 12, color: "var(--text-dim)" }}>{form.wins}V {form.losses}D · Rating {ratingText(form.rating)}</span>
      </div>
      {form.matches.length === 0 ? <div style={{ fontSize: 13, color: "var(--text-dim)" }}>Aucun match.</div> : (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {form.matches.map((x) => (
            <MatchLink key={x.matchId} id={x.matchId} title={`${x.tournamentName} · ${x.label} · vs ${x.opponent}`} style={{ textDecoration: "none" }}>
              <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                <ResultMark result={x.result} />
                <span className="vt-mono" style={{ fontSize: 10, color: "var(--text-dim)" }}>{ratingText(x.rating)}</span>
              </span>
            </MatchLink>
          ))}
        </div>
      )}
    </div>
  );
}

// polyvalence : agents et rôles différents, barre de répartition des rôles
function StyleCard({ side, player, style: st }) {
  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: "8px 12px", borderTop: `2px solid ${COLOR[side]}` }}>
      <div className="vt-display" style={{ fontWeight: 700, marginBottom: 6, color: COLOR[side] }}>{player.name}</div>
      {st.maps === 0 ? <div style={{ fontSize: 13, color: "var(--text-dim)", padding: "6px 0" }}>Aucun agent saisi.</div> : (<>
        <div style={{ display: "flex", gap: 18, marginBottom: 10 }}>
          <div><div className="vt-mono" style={{ fontSize: 22, fontWeight: 700 }}>{st.agentCount}</div><div className="vt-label">agent{st.agentCount > 1 ? "s" : ""}</div></div>
          <div><div className="vt-mono" style={{ fontSize: 22, fontWeight: 700 }}>{st.roleCount}</div><div className="vt-label">rôle{st.roleCount > 1 ? "s" : ""}</div></div>
          <div><div className="vt-mono" style={{ fontSize: 22, fontWeight: 700 }}>{st.maps}</div><div className="vt-label">maps saisies</div></div>
        </div>
        <div style={{ display: "flex", height: 8, overflow: "hidden", borderRadius: 2, marginBottom: 6 }}>
          {st.roles.map((r) => <div key={r.role} style={{ width: `${r.share * 100}%`, background: ROLES[r.role]?.color }} title={`${ROLES[r.role]?.label} : ${Math.round(r.share * 100)} %`} />)}
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12 }}>
          {st.roles.map((r) => (
            <span key={r.role} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: ROLES[r.role]?.color }} />{ROLES[r.role]?.label} <span className="vt-mono" style={{ color: "var(--text-dim)" }}>{Math.round(r.share * 100)} %</span>
            </span>
          ))}
        </div>
      </>)}
    </div>
  );
}

const empty = (text) => <div className="vt-panel vt-cut-sm" style={{ padding: 14, fontSize: 13, color: "var(--text-dim)" }}>{text}</div>;

export function PlayerCompare({ view, players, tournaments, agentPlays = [], playerElo, teamLogos = {}, onBack }) {
  const navigate = useNavigate();
  const [choosing, setPicking] = useState(null);
  const [tab, setTab] = usePageState("compare-tab", "perf");
  const playerA = players.find((p) => p.id === view.a) || null;
  const playerB = players.find((p) => p.id === view.b) || null;
  // sans second joueur (ou joueur introuvable) : choix du second joueur
  const picking = choosing || (playerB ? null : "B");
  // périodes construites sur les matchs des DEUX joueurs (avant : ceux du premier seulement)
  const bothIds = useMemo(() => [view.a, view.b].filter(Boolean), [view.a, view.b]);
  const period = usePeriod(tournaments, { playerId: bothIds });
  const go = (a, b) => { setPicking(null); navigate({ name: "compare", a, ...(b ? { b } : {}), ...(view.period ? { period: view.period } : {}) }); };

  const ids = period.ids;
  const data = useMemo(() => {
    if (!playerA || !playerB) return null;
    return {
      A: playerCompareValues(playerA, tournaments, { matchIds: ids }),
      B: playerCompareValues(playerB, tournaments, { matchIds: ids }),
      shared: sharedMatches(playerA.id, playerB.id, tournaments, { matchIds: ids }),
      maps: commonMaps(playerA.id, playerB.id, tournaments, { matchIds: ids }),
      agents: compareAgents(playerA.id, playerB.id, agentPlays, { matchIds: ids }),
      series: { A: playerMatchSeries(playerA.id, tournaments, { matchIds: ids }), B: playerMatchSeries(playerB.id, tournaments, { matchIds: ids }) },
      style: { A: playstyle(playerA.id, agentPlays, { matchIds: ids }), B: playstyle(playerB.id, agentPlays, { matchIds: ids }) },
      elo: [playerA, playerB].map((p, i) => ({
        name: p.name, color: i ? COLOR.B : COLOR.A,
        points: playerEloSeries(historyInPeriod(playerElo?.get(p.id)?.history || [], ids)),
      })),
    };
  }, [playerA, playerB, tournaments, ids, agentPlays, playerElo]);
  // saisons (coupées aux Champions) : toujours sur tout l'historique
  const seasons = useMemo(() => ({ of: tournamentSeasonMap(tournaments), order: eloSnapshotOptions(tournaments).seasons.map((x) => x.year) }), [tournaments]);

  // ouvert depuis le menu : choix du premier joueur
  if (!view.a) {
    return (
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <div className="vt-panel vt-cut" style={{ padding: "18px 22px", marginBottom: 16 }}>
          <div className="vt-label" style={{ marginBottom: 10 }}>Comparateur de joueurs</div>
          <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 6 }}>Choisis le premier joueur…</div>
          <PlayerPicker players={players} exclude={null} onPick={(id) => go(id)} onCancel={null} />
        </div>
      </div>
    );
  }
  if (!playerA) {
    return (
      <div>
        <BackButton fallbackLabel="Classement" onFallback={onBack} style={{ marginBottom: 16 }} />
        {empty("Ce joueur n'existe plus.")}
      </div>
    );
  }

  const header = (
    <div className="vt-panel vt-cut" style={{ padding: "18px 22px", marginBottom: 16 }}>
      <div className="vt-label" style={{ marginBottom: 10 }}>Comparateur de joueurs</div>
      {picking ? (
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div style={{ flex: "1 1 260px" }}>
            <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 6 }}>
              {picking === "B" ? <>Comparer <b style={{ color: COLOR.A }}>{playerA.name}</b> avec…</> : <>Remplacer <b style={{ color: COLOR.A }}>{playerA.name}</b> par…</>}
            </div>
            <PlayerPicker players={players} exclude={picking === "B" ? playerA.id : playerB?.id}
              onPick={(id) => (picking === "B" ? go(playerA.id, id) : go(id, playerB?.id))}
              onCancel={playerB ? () => setPicking(null) : null} />
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <PlayerHead player={playerA} side="A" teamLogos={teamLogos} elo={data?.A.values.elo} onChange={() => setPicking("A")} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flex: "0 0 auto" }}>
            <span className="vt-display" style={{ fontSize: 22, fontWeight: 700, color: "var(--text-dim)" }}>VS</span>
            <button className="vt-btn vt-cut-sm" title="Échanger les deux joueurs" onClick={() => go(playerB.id, playerA.id)}><ArrowLeftRight size={14} /></button>
          </div>
          <PlayerHead player={playerB} side="B" teamLogos={teamLogos} elo={data?.B.values.elo} onChange={() => setPicking("B")} />
        </div>
      )}
    </div>
  );

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto" }}>
      <BackButton fallbackLabel={playerA.name} onFallback={() => navigate({ name: "player", id: playerA.id })} style={{ marginBottom: 16 }} />
      {header}
      {data && (<>
        {period.bar("Carrière : stats du profil. Période : stats recalculées sur les matchs de la période. L'Elo reste l'Elo actuel.")}

        {/* onglets des quatre espaces (petit écran seulement) */}
        <div className="vt-cmp-tabs vt-scroll" role="tablist" style={{ gap: 6, overflowX: "auto", marginBottom: 14 }}>
          {SPACES.map((sp) => (
            <button key={sp.key} type="button" role="tab" aria-selected={tab === sp.key} className="vt-btn vt-cut-sm" onClick={() => setTab(sp.key)}
              style={{ flexShrink: 0, background: tab === sp.key ? "var(--panel-raised)" : "var(--panel)", borderColor: tab === sp.key ? "var(--steel)" : "var(--line)" }}>{sp.label}</button>
          ))}
        </div>

        <Space id="perf" tab={tab} title="Performances">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 16, alignItems: "start", marginBottom: 22 }}>
          {COMPARE_GROUPS.map((group) => {
            const rows = group.rows.map((k) => COMPARE_ROWS.find((r) => r.key === k));
            return (
              <div key={group.key} className="vt-panel vt-cut-sm" style={{ padding: "10px 14px 6px" }}>
                <div className="vt-label" style={{ marginBottom: 2 }}>{group.title}</div>
                {rows.map((row, i) => <StatRow key={row.key} row={row} a={data.A.values[row.key]} b={data.B.values[row.key]} last={i === rows.length - 1 && group.key !== "general"} />)}
                {group.key === "general" && (
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--text-dim)", padding: "8px 0 4px", gap: 10 }}>
                    <span>Bilan <b className="vt-mono" style={{ color: "var(--text)" }}>{recordText(data.A.record)}</b></span>
                    <span><b className="vt-mono" style={{ color: "var(--text)" }}>{recordText(data.B.record)}</b> Bilan</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <Panel title="Régularité">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: 16, alignItems: "start" }}>
          {["A", "B"].map((side) => <RegularityCard key={side} side={side} player={side === "A" ? playerA : playerB} reg={ratingRegularity(data.series[side])} />)}
        </div>
        </Panel>
        </Space>

        <Space id="evolution" tab={tab} title="Évolution">
        <Panel title="Évolution de l'Elo">
          <MultiLineChart series={data.elo} format={(v) => String(Math.round(v))} reference={ELO_START} />
        </Panel>
        <Panel title="Forme récente (10 derniers matchs)">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: 16, alignItems: "start" }}>
          {["A", "B"].map((side) => <FormCard key={side} side={side} player={side === "A" ? playerA : playerB} form={recentForm(data.series[side], 10)} />)}
        </div>
        </Panel>
        <Panel title="Rating par saison">
          {(() => {
            const rows = seasonsSideBySide(ratingBySeason(data.series.A, seasons.of), ratingBySeason(data.series.B, seasons.of), seasons.order);
            if (!rows.length) return empty("Aucun match" + (ids ? " sur cette période." : "."));
            return (
              <div className="vt-panel vt-cut-sm vt-scroll" style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 360 }}>
                  <thead><tr style={{ borderBottom: "1px solid var(--line)" }}>
                    <th className="vt-th" style={{ padding: "8px 10px", textAlign: "left" }} title="Une saison se termine à chaque Champions">Saison</th>
                    {["A", "B"].map((side) => <th key={side} className="vt-th" style={{ padding: "8px 10px", textAlign: "right", color: COLOR[side] }}>{sideName(side, playerA, playerB)}</th>)}
                  </tr></thead>
                  <tbody>
                    {rows.map((r) => {
                      const ra = r.A?.rating ?? null, rb = r.B?.rating ?? null;
                      const best = ra !== null && rb !== null && ra.toFixed(2) !== rb.toFixed(2) ? (ra > rb ? "A" : "B") : null;
                      return (
                        <tr key={r.season} style={{ borderBottom: "1px solid var(--line)" }}>
                          <td className="vt-mono" style={{ padding: "7px 10px" }}>{r.season}</td>
                          {["A", "B"].map((side) => (
                            <td key={side} className="vt-mono" style={{ padding: "7px 10px", textAlign: "right", fontWeight: best === side ? 700 : 400, color: best === side ? COLOR[side] : undefined }}>
                              {r[side] ? <>{ratingText(r[side].rating)} <span style={{ fontSize: 11, color: "var(--text-dim)", fontWeight: 400 }}>({r[side].matches} m.)</span></> : "—"}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </Panel>
        </Space>

        <Space id="style" tab={tab} title="Style de jeu">
        <Panel title="Polyvalence">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: 16, alignItems: "start" }}>
          {["A", "B"].map((side) => <StyleCard key={side} side={side} player={side === "A" ? playerA : playerB} style={data.style[side]} />)}
        </div>
        </Panel>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 480px), 1fr))", gap: 16, alignItems: "start" }}>
        <Panel title="Agents les plus joués">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12 }}>
            {["A", "B"].map((side) => {
              const list = data.agents[side];
              const p = side === "A" ? playerA : playerB;
              return (
                <div key={side} className="vt-panel vt-cut-sm" style={{ padding: "8px 12px", borderTop: `2px solid ${COLOR[side]}` }}>
                  <div className="vt-display" style={{ fontWeight: 700, marginBottom: 6, color: COLOR[side] }}>{p.name}</div>
                  {list.length === 0 ? <div style={{ fontSize: 13, color: "var(--text-dim)", padding: "6px 0" }}>Aucun agent saisi.</div> : list.map((a) => (
                    <div key={a.agent} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0", borderBottom: "1px solid var(--line)" }}>
                      <AgentIcon agent={a.agent} teamLogos={teamLogos} size={28} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14 }}>{a.agent}</div>
                        <div className="vt-mono" style={{ fontSize: 11, color: "var(--text-dim)" }}>{a.maps} map{a.maps > 1 ? "s" : ""} · {Math.round(a.share * 100)} %</div>
                      </div>
                      <span className="vt-mono" style={{ fontSize: 12, textAlign: "right", whiteSpace: "nowrap" }} title="Maps gagnées">{Math.round(a.winRate * 100)} % V</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel title="Maps jouées par les deux">
          {data.maps.length === 0 ? empty("Aucune map jouée par les deux" + (ids ? " sur cette période." : ".")) : (
            <div className="vt-panel vt-cut-sm vt-scroll" style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 520, fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--line)" }}>
                    <th className="vt-th" style={{ padding: "8px 10px", textAlign: "left" }}>Map</th>
                    {["A", "B"].map((s) => (
                      <th key={s} className="vt-th" colSpan={3} style={{ padding: "8px 10px", textAlign: "center", color: COLOR[s] }}>{s === "A" ? playerA.name : playerB.name}</th>
                    ))}
                  </tr>
                  <tr style={{ borderBottom: "1px solid var(--line)", fontSize: 11, color: "var(--text-dim)" }}>
                    <th />
                    {["A", "B"].flatMap((s) => [<th key={s + "m"} style={{ padding: "4px 8px", textAlign: "right", fontWeight: 400 }}>Maps</th>, <th key={s + "w"} style={{ padding: "4px 8px", textAlign: "right", fontWeight: 400 }}>Victoires</th>, <th key={s + "r"} style={{ padding: "4px 8px", textAlign: "right", fontWeight: 400 }}>Rating</th>])}
                  </tr>
                </thead>
                <tbody>
                  {data.maps.map((m) => {
                    const better = (key) => (m.A[key] !== null && m.B[key] !== null && m.A[key] !== m.B[key] ? (m.A[key] > m.B[key] ? "A" : "B") : null);
                    const bw = better("winRate"), br = better("rating");
                    const td = (key, v, bold) => <td key={key} className="vt-mono" style={{ padding: "7px 8px", textAlign: "right", fontWeight: bold ? 700 : 400, color: bold ? "var(--text)" : undefined }}>{v}</td>;
                    return (
                      <tr key={m.map} style={{ borderBottom: "1px solid var(--line)" }}>
                        <td style={{ padding: "7px 10px" }}><MapNameLink name={m.map} /></td>
                        {["A", "B"].flatMap((s) => [
                          <td key={s + "m"} className="vt-mono" style={{ padding: "7px 8px", textAlign: "right", color: "var(--text-dim)" }}>{m[s].maps}</td>,
                          td(s + "w", m[s].winRate === null ? "—" : `${Math.round(m[s].winRate)} %`, bw === s),
                          td(s + "r", m[s].rating === null ? "—" : m[s].rating.toFixed(2), br === s),
                        ])}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        </div>
        </Space>

        <Space id="shared" tab={tab} title="Historique commun">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))", gap: 16 }}>
          <Panel title={`L'un contre l'autre — ${data.shared.againstRecord.matches} match${data.shared.againstRecord.matches > 1 ? "s" : ""}`}>
            {data.shared.against.length === 0 ? empty("Ils ne se sont jamais affrontés" + (ids ? " sur cette période." : ".")) : (
              <div className="vt-panel vt-cut-sm" style={{ padding: "4px 12px" }}>
                <div style={{ display: "flex", justifyContent: "center", alignItems: "baseline", gap: 14, padding: "8px 0 10px", borderBottom: "1px solid var(--line)" }}>
                  <span className="vt-display" style={{ color: COLOR.A, fontWeight: 700 }}>{playerA.name}</span>
                  <span className="vt-mono" style={{ fontSize: 22, fontWeight: 700 }}>{data.shared.againstRecord.winsA} – {data.shared.againstRecord.winsB}</span>
                  <span className="vt-display" style={{ color: COLOR.B, fontWeight: 700 }}>{playerB.name}</span>
                </div>
                {data.shared.againstRecord.draws > 0 && <div style={{ fontSize: 12, color: "var(--text-dim)", textAlign: "center", paddingTop: 4 }}>{data.shared.againstRecord.draws} nul{data.shared.againstRecord.draws > 1 ? "s" : ""}</div>}
                {data.shared.against.slice(0, 10).map((m) => (
                  <div key={m.matchId} style={{ display: "flex", gap: 10, alignItems: "center", padding: "7px 0", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 4, flexShrink: 0, background: m.winner ? COLOR[m.winner] : "var(--text-dim)" }} title={m.winner ? `Victoire de ${m.winner === "A" ? playerA.name : playerB.name}` : "Nul"} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <MatchLink id={m.matchId}>{m.teamA} vs {m.teamB}</MatchLink>
                      <div style={{ fontSize: 11, color: "var(--text-dim)" }}>{m.tournamentName} · {m.label} · {m.date}</div>
                    </div>
                    <span className="vt-mono" style={{ fontSize: 12, whiteSpace: "nowrap" }} title="Rating de chacun sur ce match">
                      <span style={{ color: COLOR.A }}>{m.ratingA?.toFixed(2) ?? "—"}</span> / <span style={{ color: COLOR.B }}>{m.ratingB?.toFixed(2) ?? "—"}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title={`Coéquipiers — ${data.shared.togetherRecord.matches} match${data.shared.togetherRecord.matches > 1 ? "s" : ""} ensemble`}>
            {data.shared.together.length === 0 ? empty("Ils n'ont jamais joué ensemble" + (ids ? " sur cette période." : ".")) : (
              <div className="vt-panel vt-cut-sm" style={{ padding: "4px 12px" }}>
                <div style={{ textAlign: "center", padding: "8px 0 10px", borderBottom: "1px solid var(--line)" }}>
                  <span className="vt-mono" style={{ fontSize: 20, fontWeight: 700 }}>{recordText(data.shared.togetherRecord)}</span>
                </div>
                {data.shared.together.slice(0, 10).map((m) => (
                  <div key={m.matchId} style={{ display: "flex", gap: 10, alignItems: "center", padding: "7px 0", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
                    <ResultMark result={m.result} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <MatchLink id={m.matchId}>{m.teamName} vs {m.opponentName}</MatchLink>
                      <div style={{ fontSize: 11, color: "var(--text-dim)" }}>{m.tournamentName} · {m.label} · {m.date}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>

        </Space>
      </>)}
    </div>
  );
}
