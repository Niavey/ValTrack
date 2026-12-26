// Comparateur de deux joueurs : stats face à face, bilan commun, Elo, agents, maps.
import { useMemo, useState } from "react";
import { ArrowLeftRight, Search, X } from "lucide-react";
import { COMPARE_ROWS, playerCompareValues, rowWinner, sharedMatches, commonMaps, compareAgents } from "../domain/playerCompare.js";
import { historyInPeriod } from "../domain/period.js";
import { playerEloSeries } from "../domain/insights.js";
import { ELO_START } from "../domain/elo.js";
import { currentTeam, getLogo } from "../domain/stats.js";
import { usePeriod, useNavigate } from "../components/context.jsx";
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

function PlayerHead({ player, side, teamLogos, onChange }) {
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
        </div>
      </div>
      <button className="vt-btn vt-cut-sm" style={{ fontSize: 12, padding: "4px 10px" }} onClick={onChange}>Changer</button>
    </div>
  );
}

// une ligne de stat : valeur A | barre | libellé | barre | valeur B
function StatRow({ row, a, b }) {
  const winner = rowWinner(row, a, b);
  const total = Math.abs(a ?? 0) + Math.abs(b ?? 0);
  const share = (v) => (total > 0 && v !== null ? (Math.abs(v) / total) * 100 : 0);
  const cell = (v, side) => (
    <span className="vt-mono" style={{ width: 64, flexShrink: 0, textAlign: side === "A" ? "right" : "left", fontWeight: winner === side ? 700 : 400,
      color: winner === side ? "var(--text)" : winner ? "var(--text-dim)" : "var(--text)" }}>{fmt(v, row)}</span>
  );
  const bar = (v, side) => (
    <div style={{ flex: 1, height: 8, background: "rgba(255,255,255,0.05)", display: "flex", justifyContent: side === "A" ? "flex-end" : "flex-start" }}>
      <div style={{ width: `${share(v)}%`, background: COLOR[side], opacity: winner && winner !== side ? 0.35 : 0.9 }} />
    </div>
  );
  return (
    <div style={{ padding: "6px 0 8px", borderBottom: "1px solid var(--line)" }}>
      <div className="vt-label" style={{ textAlign: "center", fontSize: 10, marginBottom: 2 }}>{row.label}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {cell(a, "A")}
        {bar(a, "A")}
        <span style={{ width: 2, height: 14, background: "var(--line)", flexShrink: 0 }} />
        {bar(b, "B")}
        {cell(b, "B")}
      </div>
    </div>
  );
}

function Panel({ title, children, style }) {
  return (
    <div style={{ marginBottom: 22, ...style }}>
      <div className="vt-label" style={{ marginBottom: 8 }}>{title}</div>
      {children}
    </div>
  );
}
const empty = (text) => <div className="vt-panel vt-cut-sm" style={{ padding: 14, fontSize: 13, color: "var(--text-dim)" }}>{text}</div>;

export function PlayerCompare({ view, players, tournaments, agentPlays = [], playerElo, teamLogos = {}, onBack }) {
  const navigate = useNavigate();
  const [choosing, setPicking] = useState(null);
  const playerA = players.find((p) => p.id === view.a) || null;
  const playerB = players.find((p) => p.id === view.b) || null;
  // sans second joueur (ou joueur introuvable) : choix du second joueur
  const picking = choosing || (playerB ? null : "B");
  const period = usePeriod(tournaments, { playerId: view.a });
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
      elo: [playerA, playerB].map((p, i) => ({
        name: p.name, color: i ? COLOR.B : COLOR.A,
        points: playerEloSeries(historyInPeriod(playerElo?.get(p.id)?.history || [], ids)),
      })),
    };
  }, [playerA, playerB, tournaments, ids, agentPlays, playerElo]);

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
          <PlayerHead player={playerA} side="A" teamLogos={teamLogos} onChange={() => setPicking("A")} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flex: "0 0 auto" }}>
            <span className="vt-display" style={{ fontSize: 22, fontWeight: 700, color: "var(--text-dim)" }}>VS</span>
            <button className="vt-btn vt-cut-sm" title="Échanger les deux joueurs" onClick={() => go(playerB.id, playerA.id)}><ArrowLeftRight size={14} /></button>
          </div>
          <PlayerHead player={playerB} side="B" teamLogos={teamLogos} onChange={() => setPicking("B")} />
        </div>
      )}
    </div>
  );

  return (
    <div>
      <BackButton fallbackLabel={playerA.name} onFallback={() => navigate({ name: "player", id: playerA.id })} style={{ marginBottom: 16 }} />
      {header}
      {data && (<>
        {period.bar("Carrière : stats du profil. Période : stats recalculées sur les matchs de la période. L'Elo reste l'Elo actuel.")}

        <Panel title="Face à face">
          <div className="vt-panel vt-cut-sm" style={{ padding: "4px 14px" }}>
            {COMPARE_ROWS.map((row) => <StatRow key={row.key} row={row} a={data.A.values[row.key]} b={data.B.values[row.key]} />)}
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--text-dim)", padding: "8px 0 6px", gap: 10, flexWrap: "wrap" }}>
              <span>Bilan : <b style={{ color: "var(--text)" }}>{recordText(data.A.record)}</b></span>
              <span>Bilan : <b style={{ color: "var(--text)" }}>{recordText(data.B.record)}</b></span>
            </div>
          </div>
        </Panel>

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

        <Panel title="Évolution de l'Elo">
          <MultiLineChart series={data.elo} format={(v) => String(Math.round(v))} reference={ELO_START} />
        </Panel>

        <Panel title="Agents les plus joués">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 16 }}>
            {["A", "B"].map((side) => {
              const list = data.agents[side];
              const p = side === "A" ? playerA : playerB;
              return (
                <div key={side} className="vt-panel vt-cut-sm" style={{ padding: "8px 12px", borderTop: `2px solid ${COLOR[side]}` }}>
                  <div className="vt-display" style={{ fontWeight: 700, marginBottom: 6, color: COLOR[side] }}>{p.name}</div>
                  {list.length === 0 ? <div style={{ fontSize: 13, color: "var(--text-dim)", padding: "6px 0" }}>Aucun agent saisi.</div> : list.map((a) => (
                    <div key={a.agent} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0", borderBottom: "1px solid var(--line)" }}>
                      <AgentIcon agent={a.agent} teamLogos={teamLogos} size={28} />
                      <span style={{ flex: 1, fontSize: 14 }}>{a.agent}</span>
                      <span className="vt-mono" style={{ fontSize: 12, color: "var(--text-dim)" }}>{a.maps} map{a.maps > 1 ? "s" : ""} · {Math.round(a.share * 100)} %</span>
                      <span className="vt-mono" style={{ fontSize: 12, width: 52, textAlign: "right" }} title="Maps gagnées">{Math.round(a.winRate * 100)} % V</span>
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
      </>)}
    </div>
  );
}
