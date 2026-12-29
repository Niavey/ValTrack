// Page d'un match.
import { useMemo } from "react";
import { Pencil, Crown } from "lucide-react";
import { canonicalAgent } from "../domain/valorant.js";
import { AgentFace } from "../components/ui.jsx";
import { buildMatchPage } from "../domain/matchPage.js";
import { hasStatValue, num, normPct, getLogo } from "../domain/stats.js";
import { useCanEdit } from "../components/context.jsx";
import { BackButton, IglBadge, MapNameLink } from "../components/common.jsx";

// ---------- page Match ----------
// stat d'un match : « — » si elle n'a pas été saisie (jamais un faux 0)
const sv = (v, format = (x) => x) => (hasStatValue(v) ? format(num(v)) : "—");
export function MatchPage({ matchId, tournaments, players, teamLogos, onBack, onEdit, onOpenPlayer, onOpenTeam }) {
  const canEdit = useCanEdit();
  const data = useMemo(() => buildMatchPage(matchId, tournaments), [matchId, tournaments]);
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
  if (!data) {
    return (
      <div>
        <BackButton fallbackLabel="Tournois" onFallback={() => onBack(null)} style={{ marginBottom: 16 }} />
        <div className="vt-panel vt-cut-sm" style={{ padding: 20, color: "var(--text-dim)" }}>Match introuvable.</div>
      </div>
    );
  }
  const { tournament, match, teamA, teamB, winnerId, outcome, mapsA, mapsB, eloA, eloB, maps, veto, rowsA, rowsB, unknownPlayers } = data;
  const quitter = outcome === "walkover" || outcome === "abandon" ? (winnerId === teamA?.id ? teamB : teamA) : null;
  const teamBlock = (team, side) => {
    const logo = team ? getLogo(teamLogos, team.name) : null;
    const won = team && winnerId === team.id;
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexDirection: side === "A" ? "row" : "row-reverse", minWidth: 0, flex: 1, justifyContent: "flex-start" }}>
        {logo ? <img src={logo} className="vt-logo-lg" alt="" /> : null}
        <div style={{ textAlign: side === "A" ? "left" : "right", minWidth: 0 }}>
          <button type="button" className="vt-link vt-display" style={{ fontSize: 24, fontWeight: 700, textDecoration: "none", color: won ? "var(--text)" : "var(--text-dim)" }}
            onClick={() => team && onOpenTeam(team)}>{team?.name || "?"}</button>
          {won && <div className="vt-label" style={{ color: "var(--gold)" }}><Crown size={10} style={{ display: "inline", marginRight: 3 }} />{outcome === "walkover" ? "Vainqueur par forfait" : "Vainqueur"}</div>}
          {team && quitter?.id === team.id && <div className="vt-label" style={{ color: "var(--red)" }}>{outcome === "walkover" ? "Forfait" : "Abandon"}</div>}
        </div>
      </div>
    );
  };
  const eloLine = (e) => (e ? `${Math.round(e.before)} Elo · ${Math.round(e.expected * 100)} % de chances · ${e.delta >= 0 ? "+" : ""}${Math.round(e.delta)}` : "—");
  const lineupCol = (ids, agents, igl) => (ids || []).map((id) => (
    <div key={id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "3px 0" }}>
      {agents[id] ? <AgentFace agent={canonicalAgent(agents[id])} teamLogos={teamLogos} size={24} /> : <span style={{ width: 24 }} />}
      <button type="button" className="vt-link" style={{ textDecoration: "none" }} onClick={() => onOpenPlayer(id)}>{nameOf(id)}</button>
      {igl === id && <IglBadge title="IGL de ce match" />}
    </div>
  ));
  const statsTable = (team, rows) => (
    <div style={{ marginBottom: 18 }}>
      <div className="vt-label" style={{ marginBottom: 6 }}>{team?.name || "?"}</div>
      <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 980 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--line)" }}>
              {["Joueur", "Agents", "Maps", "Rating", "ACS", "K / D / A", "KAST", "FK / FD", "Clutch", "Elo"].map((h, i) => (
                <th key={h} className="vt-th" style={{ padding: "8px 10px", textAlign: i < 2 ? "left" : "right", cursor: "default" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const st = r.stats || {};
              return (
                <tr key={r.id} className="vt-row" style={{ borderBottom: "1px solid var(--line)", cursor: "pointer" }} onClick={() => onOpenPlayer(r.id)}>
                  <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>
                    <span className="vt-display" style={{ fontWeight: 600 }}>{nameOf(r.id)}</span>
                    {r.mvp && <span className="vt-label" style={{ marginLeft: 6, color: "var(--gold)" }}>MVP</span>}
                    {r.mj && <span className="vt-label" style={{ marginLeft: 6, color: "var(--steel)" }}>MJ</span>}
                    {r.igl && <IglBadge title="IGL de ce match" />}
                  </td>
                  <td style={{ padding: "6px 10px" }}><div style={{ display: "flex", gap: 3 }}>{r.agents.map((a) => <AgentFace key={a} agent={a} teamLogos={teamLogos} size={26} />)}</div></td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right" }}>{r.maps}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700 }}>{sv(st.rating, (v) => v.toFixed(2))}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right" }}>{sv(st.acs, Math.round)}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right", whiteSpace: "nowrap" }}>{sv(st.kill)} / {sv(st.death)} / {sv(st.assist)}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right" }}>{hasStatValue(st.kast) ? `${Math.round(normPct(st.kast))}%` : "—"}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right" }}>{sv(st.fk)} / {sv(st.fd)}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right" }}>{sv(st.clutch)}</td>
                  <td className="vt-mono" style={{ padding: "8px 10px", textAlign: "right", whiteSpace: "nowrap" }}>
                    {r.elo ? (
                      <span title={r.elo.participation < 1 ? `participation ×${r.elo.participation.toFixed(2)}` : undefined}>
                        <span style={{ color: "var(--text-dim)" }}>{Math.round(r.elo.before)} → </span>{Math.round(r.elo.after)}
                        <span style={{ marginLeft: 6, fontWeight: 700, color: r.elo.delta >= 0 ? "var(--green)" : "var(--red)" }}>{r.elo.delta >= 0 ? "+" : ""}{Math.round(r.elo.delta)}</span>
                      </span>
                    ) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
  const pickLabel = (p) => (p === "A" ? `Pick ${teamA?.name || "A"}` : p === "B" ? `Pick ${teamB?.name || "B"}` : p === "decider" ? "Decider" : "");

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <BackButton fallbackLabel={tournament.name} onFallback={() => onBack(tournament.id)} />
        {canEdit && <button className="vt-btn vt-cut-sm" onClick={() => onEdit(tournament, match)}><Pencil size={14} /> Modifier le match</button>}
      </div>

      <div className="vt-panel vt-cut" style={{ padding: "20px 22px", marginBottom: 20 }}>
        <div style={{ textAlign: "center", fontSize: 12, color: "var(--text-dim)", marginBottom: 12 }}>
          {match.label} · {tournament.name}{tournament.date ? ` · ${tournament.date}` : ""}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          {teamBlock(teamA, "A")}
          <div style={{ textAlign: "center" }}>
            <div className="vt-mono vt-display" style={{ fontSize: 40, fontWeight: 700, whiteSpace: "nowrap" }}>
              {outcome === "walkover" ? <span style={{ color: "var(--text-dim)" }}>FF</span> : <>
                <span style={{ color: winnerId === teamA?.id ? "var(--text)" : "var(--text-dim)" }}>{mapsA}</span>
                <span style={{ color: "var(--text-dim)", margin: "0 10px" }}>—</span>
                <span style={{ color: winnerId === teamB?.id ? "var(--text)" : "var(--text-dim)" }}>{mapsB}</span>
              </>}
            </div>
            {outcome === "draw" && <div className="vt-label" style={{ color: "var(--steel)" }}>Match nul</div>}
          </div>
          {teamBlock(teamB, "B")}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginTop: 12, fontSize: 12, color: "var(--text-dim)", flexWrap: "wrap" }}>
          {outcome === "walkover" ? <span>Elo avant le match : {eloA ? Math.round(eloA.before) : "—"} · sans effet sur l'Elo</span> : <span>Avant le match : {eloLine(eloA)}</span>}
          {outcome === "walkover" ? <span>{eloB ? Math.round(eloB.before) : "—"}</span> : <span>{eloLine(eloB)}</span>}
        </div>
        {quitter && (
          <div role="note" style={{ marginTop: 12, textAlign: "center", fontSize: 13, color: "var(--text-dim)" }}>
            {outcome === "walkover"
              ? <>{quitter.name} a déclaré forfait : aucune map jouée, le match compte dans les bilans mais pas dans l'Elo.</>
              : <>{quitter.name} a abandonné en cours de match : les maps jouées comptent normalement, la victoire revient à l'autre équipe.</>}
          </div>
        )}
      </div>

      {unknownPlayers.length > 0 && (
        <div className="vt-panel vt-cut-sm" style={{ padding: 12, marginBottom: 16, border: "1px solid var(--red)", color: "var(--red)", fontSize: 13 }}>
          Équipe inconnue : {unknownPlayers.map(nameOf).join(", ")} — stats ignorées dans les calculs.
        </div>
      )}

      <div className="vt-section" style={{ marginBottom: 8 }}>Maps</div>
      {maps.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Aucun score de map saisi.</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 10, marginBottom: 22 }}>
          {maps.map((m) => (
            <div key={m.index} className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 8 }}>
                <span className="vt-display" style={{ fontWeight: 700, fontSize: 16 }}>
                  Map {m.index + 1}{m.name && <> · <MapNameLink name={m.name} /></>}
                </span>
                <span className="vt-mono" style={{ fontWeight: 700 }}>
                  <span style={{ color: m.a > m.b ? "var(--green)" : "var(--text-dim)" }}>{m.a}</span> – <span style={{ color: m.b > m.a ? "var(--green)" : "var(--text-dim)" }}>{m.b}</span>
                </span>
              </div>
              {m.pick && <div className="vt-label" style={{ marginBottom: 8 }}>{pickLabel(m.pick)}</div>}
              {(m.lineupA || m.lineupB) ? (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, fontSize: 13 }}>
                  <div>{lineupCol(m.lineupA, m.agents, data.igl.A)}</div>
                  <div>{lineupCol(m.lineupB, m.agents, data.igl.B)}</div>
                </div>
              ) : <div style={{ fontSize: 12, color: "var(--text-dim)" }}>Compo non saisie.</div>}
            </div>
          ))}
        </div>
      )}

      {(veto.bans.length > 0 || veto.picks.some((p) => p.by === "decider" && !p.played)) && (
        <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 22 }}>
          <span className="vt-label" style={{ marginRight: 8 }}>Veto</span>
          {veto.bans.map((b, i) => <span key={i} style={{ marginRight: 12 }}>Ban {b.side === "A" ? teamA?.name : teamB?.name} : <strong style={{ color: "var(--text)" }}>{b.map}</strong></span>)}
          {veto.picks.filter((p) => p.by === "decider" && !p.played).map((p) => <span key={p.map}>Decider non jouée : <strong style={{ color: "var(--text)" }}>{p.map}</strong></span>)}
        </div>
      )}

      <div className="vt-section" style={{ marginBottom: 8 }}>Statistiques</div>
      {rowsA.length + rowsB.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14 }}>Aucune stat de joueur saisie.</div>
      ) : (
        <>
          {data.mvpUndetermined && (
            <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 8 }}>
              MVP indéterminé : Rating saisi pour {data.mvpUndetermined.rated} joueur{data.mvpUndetermined.rated > 1 ? "s" : ""} sur {data.mvpUndetermined.players} (il en faut au moins 80 %).
            </div>
          )}
          {statsTable(teamA, rowsA)}
          {statsTable(teamB, rowsB)}
        </>
      )}
    </div>
  );
}
