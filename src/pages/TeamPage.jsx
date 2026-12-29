// Page d'une équipe (aperçu, joueurs, performances, matchs, histoire, meilleurs 5, face-à-face).
import { useMemo, useState } from "react";
import { MatchList } from "../components/MatchList.jsx";
import { Crown, Trophy, Swords, Users, Shield, Map as MapIcon, UserCog, GitCompare } from "lucide-react";
import { buildHeadToHead, opponentsOf, winChance } from "../domain/headToHead.js";
import { computeTeamElo, ELO_START, orgNames, winRateOf } from "../domain/elo.js";
import { teamMemberStatsInPeriod, buildTeamPage } from "../domain/teamPage.js";
import { LEGEND_LEVELS } from "../domain/legends.js";
import { agentLogoKey, ROLES } from "../domain/valorant.js";
import { IGL_CONFIG } from "../domain/igl.js";
import { rosterEras } from "../domain/rosterEras.js";
import { nationOfPlayers } from "../domain/teamNation.js";
import { TeamNation } from "../components/TeamNation.jsx";
import { roleLabel, topAgents as topAgentsOf } from "../domain/agents.js";
import { computeBestFive, BEST_FIVE_CONFIG } from "../domain/bestFive.js";
import { ModalShell, AgentFace, Field } from "../components/ui.jsx";
import DataTable from "../components/DataTable.jsx";
import { historyInPeriod, rosterSinceDate } from "../domain/period.js";
import { teamMatchHistory } from "../domain/matchHistory.js";
import { computeTeamMapPool, computeTeamAgents, recentForm, teamEloSeries, teamRecordByType } from "../domain/insights.js";
import { getLogo, TROPHY_COLOR, hasStatValue, num, fmtStat, currentTeam, isFreeAgent, TROPHY_RANK, emptyStats } from "../domain/stats.js";
import { useNavigate, useCanEdit, usePageTab, usePeriod, usePageState } from "../components/context.jsx";
import { MatchHistoryTab, ResultMark, MapNameLink, InfoTip, IglBadge, BackButton, MatchLink, StatCard, FormStrip } from "../components/common.jsx";
import { winColor, signed, thStyle, tdStyle, formatPeriod, eloBarPercent } from "../components/format.js";
import { LineChart } from "../components/charts.jsx";

function TeamMatchesTab({ teamKey, tournaments, teamLogos, matchIds = null, exportName }) {
  const rows = useMemo(() => teamMatchHistory(teamKey, tournaments).filter((r) => !matchIds || matchIds.has(r.matchId)), [teamKey, tournaments, matchIds]);
  return <MatchHistoryTab rows={rows} mode="team" teamLogos={teamLogos} exportName={exportName} />;
}
// ---------- rosters et IGL, époque par époque ----------
const ratingText = (v) => (v === null || v === undefined ? "—" : v.toFixed(2));
function EraCompare({ label, before, after, format, digits = 0.005 }) {
  const diff = before === null || after === null ? null : after - before;
  const color = diff === null || Math.abs(diff) < digits ? "var(--text-dim)" : diff > 0 ? "var(--green)" : "var(--red)";
  return (
    <span style={{ fontSize: 12, whiteSpace: "nowrap" }}>
      <span style={{ color: "var(--text-dim)" }}>{label} </span>
      <span className="vt-mono">{format(before)} → </span>
      <span className="vt-mono" style={{ color, fontWeight: 600 }}>{format(after)}</span>
    </span>
  );
}
function RosterErasSection({ teamKey, tournaments, playerName, onOpenPlayer }) {
  const navigate = useNavigate();
  const eras = useMemo(() => rosterEras(teamKey, tournaments), [teamKey, tournaments]);
  if (!eras.length) return null;
  const player = (id, igl) => (
    <button key={id} type="button" className="vt-link" onClick={() => onOpenPlayer?.(id)}
      style={{ background: "none", border: 0, padding: 0, color: "var(--text)", cursor: "pointer", fontSize: 13, display: "inline-flex", alignItems: "center", gap: 4 }}>
      {playerName(id)}{igl && <IglBadge />}
    </button>
  );
  const list = (ids) => ids.map((id) => playerName(id)).join(", ");
  return (<>
    <div className="vt-section" style={{ marginBottom: 4 }}>Rosters et IGL</div>
    <InfoTip label="Comment sont faites les époques ?" style={{ marginBottom: 8 }}>
      Le roster d'un tournoi réunit les joueurs qui ont joué au moins la moitié des maps de l'équipe
      (un remplaçant ponctuel n'en fait pas partie) ; l'IGL est celui qui a mené le plus de maps.
      Une nouvelle époque commence quand le roster ou l'IGL change d'un tournoi au suivant.
    </InfoTip>
    <div style={{ display: "grid", gap: 10, marginBottom: 22 }}>
      {[...eras].reverse().map((era) => {
        const r = era.record;
        const c = era.change;
        return (
          <div key={era.index}>
            <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
                <span className="vt-display" style={{ fontWeight: 700, fontSize: 15 }}>
                  Époque {era.index + 1}
                  <span className="vt-mono" style={{ fontSize: 11, color: "var(--text-dim)", fontWeight: 400, marginLeft: 8 }}>
                    {era.from === era.to ? era.from || "—" : `${era.from || "?"} → ${era.to || "?"}`}
                  </span>
                </span>
                <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
                  {r.matches} match{r.matches > 1 ? "s" : ""} · {r.wins}V {r.draws ? `${r.draws}N ` : ""}{r.losses}D
                </span>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", marginBottom: 8 }}>
                {era.core.map((id) => player(id, id === era.igl))}
                {!era.core.length && <span style={{ fontSize: 12, color: "var(--text-dim)" }}>Roster inconnu</span>}
                {!era.igl && <span style={{ fontSize: 12, color: "var(--text-dim)" }}>IGL inconnu</span>}
                {!era.lineupsKnown && era.core.length > 0 && <span style={{ fontSize: 12, color: "var(--text-dim)" }}>compositions non saisies (effectif inscrit)</span>}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", fontSize: 12, marginBottom: 8 }}>
                <span><span style={{ color: "var(--text-dim)" }}>Victoires </span><span className="vt-mono" style={{ color: winColor(era.winRate) }}>{pctText(era.winRate)}</span></span>
                <span><span style={{ color: "var(--text-dim)" }}>Maps </span><span className="vt-mono">{pctText(era.mapRate)}</span></span>
                <span><span style={{ color: "var(--text-dim)" }}>Rating moyen </span><span className="vt-mono">{ratingText(era.rating)}</span></span>
                <span><span style={{ color: "var(--text-dim)" }}>Elo </span><span className="vt-mono" style={{ color: r.eloChange >= 0 ? "var(--green)" : "var(--red)" }}>{signed(Math.round(r.eloChange))}</span></span>
                {era.titles.length > 0 && <span style={{ color: "var(--gold)", display: "inline-flex", alignItems: "center", gap: 4 }}><Trophy size={12} /> {era.titles.length} titre{era.titles.length > 1 ? "s" : ""}</span>}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 10px" }}>
                {era.tournaments.map((t) => (
                  <button key={t.tournamentId} type="button" onClick={() => navigate({ name: "tournament", id: t.tournamentId })}
                    style={{ background: "none", border: 0, padding: 0, cursor: "pointer", fontSize: 12, color: t.title ? "var(--gold)" : "var(--text-dim)", textDecoration: "underline dotted" }}>
                    {t.tournamentName}
                  </button>
                ))}
              </div>
            </div>
            {c && (
              <div style={{ margin: "6px 0 0 14px", paddingLeft: 12, borderLeft: "2px solid var(--line)", display: "grid", gap: 4 }}>
                <div style={{ fontSize: 13 }}>
                  {[c.added.length > 0 && `+ ${list(c.added)}`, c.removed.length > 0 && `− ${list(c.removed)}`, c.iglTo && `IGL : ${playerName(c.iglFrom)} → ${playerName(c.iglTo)}`].filter(Boolean).join(" · ") || "Changement d'effectif"}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 14px", alignItems: "baseline" }}>
                  <EraCompare label="Victoires" before={c.before.winRate} after={c.after.winRate} format={pctText} />
                  <EraCompare label="Maps" before={c.before.mapRate} after={c.after.mapRate} format={pctText} />
                  <EraCompare label="Rating" before={c.before.rating} after={c.after.rating} format={ratingText} />
                  {c.few && <span style={{ fontSize: 11, color: "var(--text-dim)" }}>peu de matchs</span>}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
    {eras.length >= 2 && <EraComparison eras={eras} playerName={playerName} onOpenPlayer={onOpenPlayer} />}
  </>);
}

// comparaison libre de deux époques de l'équipe (par défaut : les deux dernières)
function EraComparison({ eras, playerName, onOpenPlayer }) {
  const [picked, setPicked] = usePageState("era-compare", null);
  const a = eras[picked?.[0]] ? picked[0] : eras.length - 2;
  const b = eras[picked?.[1]] ? picked[1] : eras.length - 1;
  const E = [eras[a], eras[b]];
  const label = (e) => `Époque ${e.index + 1} · ${e.from === e.to ? e.from || "—" : `${e.from || "?"} → ${e.to || "?"}`}`;
  const select = (i) => (
    <select className="vt-select" style={{ width: "100%" }} value={i === 0 ? a : b} onChange={(ev) => setPicked(i === 0 ? [Number(ev.target.value), b] : [a, Number(ev.target.value)])}>
      {eras.map((e) => <option key={e.index} value={e.index}>{label(e)}</option>)}
    </select>
  );
  const better = (x, y) => (x === null || y === null || x === undefined || y === undefined || Math.abs(x - y) < 1e-9 ? null : x > y ? 0 : 1);
  const line = (name, values, format) => {
    const w = better(values[0], values[1]);
    return (
      <tr key={name} style={{ borderBottom: "1px solid var(--line)" }}>
        <td style={{ padding: "7px 10px", fontSize: 12, color: "var(--text-dim)" }}>{name}</td>
        {values.map((v, i) => <td key={i} className="vt-mono" style={{ padding: "7px 10px", textAlign: "right", fontWeight: w === i ? 700 : 400, color: w === i ? "var(--green)" : undefined }}>{v === null || v === undefined ? "—" : format(v)}</td>)}
      </tr>
    );
  };
  const mapNames = [...new Set(E.flatMap((e) => e.maps.map((m) => m.map)))];
  const mapOf = (e, name) => e.maps.find((m) => m.map === name) || null;
  const players = [...new Set(E.flatMap((e) => e.core))];
  const playerOf = (e, id) => e.players.find((p) => p.id === id) || null;
  const head = (
    <thead><tr style={{ borderBottom: "1px solid var(--line)" }}>
      <th style={{ width: "34%" }} />
      {E.map((e) => <th key={e.index} className="vt-th" style={{ padding: "8px 10px", textAlign: "right" }}>Époque {e.index + 1}</th>)}
    </tr></thead>
  );
  return (
    <div style={{ marginBottom: 22 }}>
      <div className="vt-section" style={{ marginBottom: 8 }}>Comparer deux époques</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10, marginBottom: 10 }}>{select(0)}{select(1)}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: 14, alignItems: "start" }}>
        <div className="vt-panel vt-cut-sm vt-scroll" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            {head}
            <tbody>
              {line("Matchs", E.map((e) => e.record.matches), String)}
              {line("Victoires", E.map((e) => e.winRate), pctText)}
              {line("Maps gagnées", E.map((e) => e.mapRate), pctText)}
              {line("Rating moyen", E.map((e) => e.rating), ratingText)}
              {line("Elo gagné", E.map((e) => e.record.eloChange), (v) => signed(Math.round(v)))}
              {line("Elo max", E.map((e) => e.eloPeak), (v) => String(Math.round(v)))}
              {line("Titres", E.map((e) => e.titles.length), String)}
              <tr><td style={{ padding: "7px 10px", fontSize: 12, color: "var(--text-dim)" }}>IGL</td>{E.map((e) => <td key={e.index} style={{ padding: "7px 10px", textAlign: "right", fontSize: 13 }}>{e.igl ? playerName(e.igl) : "—"}</td>)}</tr>
            </tbody>
          </table>
        </div>
        <div className="vt-panel vt-cut-sm vt-scroll" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ borderBottom: "1px solid var(--line)" }}>
              <th className="vt-th" style={{ padding: "8px 10px", textAlign: "left" }}>Titulaires · Rating</th>
              {E.map((e) => <th key={e.index} className="vt-th" style={{ padding: "8px 10px", textAlign: "right" }}>Époque {e.index + 1}</th>)}
            </tr></thead>
            <tbody>
              {players.map((id) => {
                const v = E.map((e) => (e.core.includes(id) ? playerOf(e, id) : null));
                const w = better(v[0]?.rating ?? null, v[1]?.rating ?? null);
                return (
                  <tr key={id} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td style={{ padding: "7px 10px" }}><button type="button" className="vt-link" onClick={() => onOpenPlayer?.(id)}>{playerName(id)}</button></td>
                    {v.map((x, i) => <td key={i} className="vt-mono" style={{ padding: "7px 10px", textAlign: "right", fontWeight: w === i ? 700 : 400, color: w === i ? "var(--green)" : x ? undefined : "var(--text-dim)" }}>
                      {x ? <>{ratingText(x.rating)} <span style={{ fontSize: 10, color: "var(--text-dim)", fontWeight: 400 }}>({x.matches})</span></> : "—"}</td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="vt-panel vt-cut-sm vt-scroll" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ borderBottom: "1px solid var(--line)" }}>
              <th className="vt-th" style={{ padding: "8px 10px", textAlign: "left" }}>Map pool · victoires</th>
              {E.map((e) => <th key={e.index} className="vt-th" style={{ padding: "8px 10px", textAlign: "right" }}>Époque {e.index + 1}</th>)}
            </tr></thead>
            <tbody>
              {mapNames.length === 0 && <tr><td colSpan={3} style={{ padding: 10, color: "var(--text-dim)" }}>Maps non saisies.</td></tr>}
              {mapNames.map((name) => {
                const v = E.map((e) => mapOf(e, name));
                const w = better(v[0]?.winRate ?? null, v[1]?.winRate ?? null);
                return (
                  <tr key={name} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td style={{ padding: "7px 10px" }}>{name}</td>
                    {v.map((x, i) => <td key={i} className="vt-mono" style={{ padding: "7px 10px", textAlign: "right", fontWeight: w === i ? 700 : 400, color: w === i ? "var(--green)" : x ? undefined : "var(--text-dim)" }}>
                      {x ? <>{pctText(x.winRate)} <span style={{ fontSize: 10, color: "var(--text-dim)", fontWeight: 400 }}>({x.won}/{x.played})</span></> : "—"}</td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ---------- face-à-face entre deux équipes ----------
function HeadToHeadModal({ teamKey, tournaments, players, organizations, teamLogos, onClose }) {
  const navigate = useNavigate();
  const ranking = useMemo(() => computeTeamElo(tournaments, undefined, organizations, players), [tournaments, organizations, players]);
  const met = useMemo(() => opponentsOf(teamKey, tournaments), [teamKey, tournaments]);
  const entryOf = (key) => ranking.find((r) => r.key === key) || null;
  const base = entryOf(teamKey);
  const byName = (a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" });
  const metTeams = ranking.filter((r) => met.has(r.key)).sort((a, b) => met.get(b.key) - met.get(a.key) || byName(a, b));
  const otherTeams = ranking.filter((r) => r.key !== teamKey && !met.has(r.key)).sort(byName);
  const [opponentKey, setOpponentKey] = useState(metTeams[0]?.key || otherTeams[0]?.key || "");
  const opponent = entryOf(opponentKey);
  const h2h = useMemo(() => buildHeadToHead(teamKey, opponentKey, tournaments), [teamKey, opponentKey, tournaments]);
  if (!base) return null;

  const { record } = h2h;
  const played = record.wins + record.draws + record.losses;
  const chance = opponent ? winChance(base.elo, opponent.elo) : null;
  const playerName = (id) => players.find((p) => p.id === id)?.name || "?";
  const teamHead = (entry, align) => {
    const logo = entry && getLogo(teamLogos, entry.name);
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: align === "right" ? "flex-end" : "flex-start", minWidth: 0, flex: "1 1 0" }}>
        {align !== "right" && logo && <img src={logo} className="vt-logo" alt="" style={{ width: 32, height: 32 }} />}
        <div style={{ minWidth: 0, textAlign: align }}>
          <div className="vt-display" style={{ fontSize: 17, fontWeight: 700, textTransform: "uppercase", overflow: "hidden", textOverflow: "ellipsis" }}>{entry?.name || "—"}</div>
          <div className="vt-mono" style={{ fontSize: 12, color: "var(--text-dim)" }}>{entry ? `${Math.round(entry.elo)} Elo` : ""}</div>
        </div>
        {align === "right" && logo && <img src={logo} className="vt-logo" alt="" style={{ width: 32, height: 32 }} />}
      </div>
    );
  };
  const topPlayers = (list, name) => (
    <div className="vt-panel vt-cut-sm" style={{ padding: 12 }}>
      <div className="vt-label" style={{ marginBottom: 8 }}>{name}</div>
      {list.length === 0 ? <div style={{ fontSize: 13, color: "var(--text-dim)" }}>Aucune stat.</div> : list.map((p) => (
        <div key={p.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "4px 0", fontSize: 13 }}>
          <button type="button" className="vt-link" onClick={() => navigate({ name: "player", id: p.id })}>{playerName(p.id)}</button>
          <span className="vt-mono" style={{ color: "var(--text-dim)" }}><span style={{ color: "var(--text)", fontWeight: 700 }}>{p.rating.toFixed(2)}</span> · {p.matches} match{p.matches > 1 ? "s" : ""}</span>
        </div>
      ))}
    </div>
  );

  return (
    <ModalShell title={`Face-à-face — ${base.name}`} onClose={onClose} wide maxWidth={760}>
      <select className="vt-select" aria-label="Adversaire" value={opponentKey} onChange={(e) => setOpponentKey(e.target.value)} style={{ width: "100%", marginBottom: 16 }}>
        {metTeams.length > 0 && (
          <optgroup label="Déjà affrontées">
            {metTeams.map((r) => <option key={r.key} value={r.key}>{r.name} ({met.get(r.key)} match{met.get(r.key) > 1 ? "s" : ""})</option>)}
          </optgroup>
        )}
        {otherTeams.length > 0 && (
          <optgroup label="Jamais affrontées">
            {otherTeams.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
          </optgroup>
        )}
      </select>

      {!opponent ? (
        <div style={{ fontSize: 13, color: "var(--text-dim)" }}>Aucune autre équipe à comparer.</div>
      ) : (<>
        <div className="vt-panel vt-cut-sm" style={{ padding: 14, marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {teamHead(base, "left")}
            <div style={{ textAlign: "center", flexShrink: 0 }}>
              <div className="vt-mono vt-display" style={{ fontSize: 28, fontWeight: 700, whiteSpace: "nowrap" }}>
                <span style={{ color: record.wins > record.losses ? "var(--green)" : undefined }}>{record.wins}</span>
                <span style={{ color: "var(--text-dim)", margin: "0 6px" }}>-</span>
                <span style={{ color: record.losses > record.wins ? "var(--green)" : undefined }}>{record.losses}</span>
              </div>
              <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                {played ? `${played} match${played > 1 ? "s" : ""}${record.draws ? ` · ${record.draws} nul${record.draws > 1 ? "s" : ""}` : ""}` : "Jamais affrontées"}
              </div>
            </div>
            {teamHead(opponent, "right")}
          </div>
          {played > 0 && (
            <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "4px 14px", marginTop: 10, fontSize: 12, color: "var(--text-dim)" }}>
              <span>Maps <span className="vt-mono" style={{ color: "var(--text)" }}>{record.mapsWon}-{record.mapsLost}</span></span>
              <span>Rounds <span className="vt-mono" style={{ color: "var(--text)" }}>{record.roundsFor}-{record.roundsAgainst}</span></span>
              {record.walkovers > 0 && <span>dont {record.walkovers} forfait{record.walkovers > 1 ? "s" : ""} sans map jouée</span>}
            </div>
          )}
          {chance !== null && (
            <div style={{ marginTop: 12 }}>
              <div style={{ display: "flex", height: 6, overflow: "hidden", background: "var(--panel-raised)" }}>
                <div style={{ width: `${chance * 100}%`, background: "var(--red)" }} />
                <div style={{ flex: 1, background: "var(--steel)" }} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12, marginTop: 4 }}>
                <span className="vt-mono" style={{ whiteSpace: "nowrap" }}>{Math.round(chance * 100)} %</span>
                <span style={{ color: "var(--text-dim)", textAlign: "center", fontSize: 11 }}>chance de victoire estimée aujourd'hui (Elo)</span>
                <span className="vt-mono" style={{ whiteSpace: "nowrap" }}>{100 - Math.round(chance * 100)} %</span>
              </div>
            </div>
          )}
        </div>

        {played > 0 && (<>
          {h2h.maps.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div className="vt-label" style={{ marginBottom: 8 }}>Par map</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
                {h2h.maps.map((mp) => (
                  <div key={mp.map} className="vt-panel vt-cut-sm" style={{ padding: "8px 10px" }}>
                    <div className="vt-display" style={{ fontSize: 14, fontWeight: 600 }}>{mp.map}</div>
                    <div className="vt-mono" style={{ fontSize: 13 }}>
                      <span style={{ color: mp.wins > mp.losses ? "var(--green)" : mp.wins < mp.losses ? "var(--red)" : undefined }}>{mp.wins}-{mp.losses}</span>
                      <span style={{ color: "var(--text-dim)", fontSize: 11 }}> · {mp.played} jouée{mp.played > 1 ? "s" : ""}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="vt-section" style={{ marginBottom: 8 }}>Meilleurs joueurs sur ces matchs</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 8, marginBottom: 14 }}>
            {topPlayers(h2h.players.A, base.name)}
            {topPlayers(h2h.players.B, opponent.name)}
          </div>

          <div className="vt-section" style={{ marginBottom: 8 }}>Matchs</div>
          <div className="vt-panel vt-cut-sm" style={{ padding: "0 12px" }}>
            <MatchList games={h2h.matches.map((m) => m.card)} teamLogos={teamLogos}
              detail={(g) => {
                const maps = h2h.matches.find((m) => m.matchId === g.matchId)?.maps || [];
                return maps.length > 0 && (
                  <div style={{ fontSize: 11, color: "var(--text-dim)", textAlign: "center", marginTop: 3 }}>
                    {maps.map((mp) => `${mp.map || "?"} ${mp.for}-${mp.against}`).join(" · ")}
                  </div>
                );
              }} />
          </div>
        </>)}
      </>)}
    </ModalShell>
  );
}
const pctText = (v) => (v === null || v === undefined ? "—" : `${Math.round(v * 100)} %`);
function WinRateBar({ rate }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "flex-end" }}>
      <span className="vt-mono" style={{ color: winColor(rate), minWidth: 42, textAlign: "right" }}>{pctText(rate)}</span>
      <div style={{ width: 70, height: 4, background: "var(--panel-raised)" }}>
        {rate !== null && <div style={{ height: "100%", width: `${Math.round(rate * 100)}%`, background: winColor(rate) }} />}
      </div>
    </div>
  );
}
function TeamMapPool({ pool }) {
  if (!pool.maps.length) return <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 13, marginBottom: 22 }}>Aucune map nommée pour l'instant : renseigne le nom des maps dans la fenêtre des matchs.</div>;
  return (
    <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto", marginBottom: 22 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 780 }}>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--line)" }}>
            <th className="vt-th" style={thStyle("left")}>Map</th>
            <th className="vt-th" style={thStyle()}>Jouées</th>
            <th className="vt-th" style={thStyle()}>Bilan</th>
            <th className="vt-th" style={thStyle()}>% victoire</th>
            <th className="vt-th" style={thStyle()}>Diff. rounds</th>
            <th className="vt-th" style={thStyle()} title="Maps choisies par l'équipe">Pick</th>
            <th className="vt-th" style={thStyle()} title="Maps choisies par l'adversaire">Pick adv.</th>
            <th className="vt-th" style={thStyle()}>Decider</th>
            <th className="vt-th" style={thStyle()} title="Maps bannies par l'équipe">Ban</th>
            <th className="vt-th" style={thStyle()} title="Fois où l'adversaire l'a bannie">Ban adv.</th>
          </tr>
        </thead>
        <tbody>
          {pool.maps.map((r) => (
            <tr key={r.map} style={{ borderBottom: "1px solid var(--line)" }}>
              <td style={tdStyle("left")}><span className="vt-display" style={{ fontWeight: 600, fontSize: 15 }}><MapNameLink name={r.map} /></span></td>
              <td className="vt-mono" style={tdStyle()}>{r.played || "—"}</td>
              <td className="vt-mono" style={tdStyle()}>{r.played ? `${r.wins}-${r.played - r.wins}` : "—"}</td>
              <td style={tdStyle()}>{r.played ? <WinRateBar rate={r.winRate} /> : <span style={{ color: "var(--text-dim)" }}>—</span>}</td>
              <td className="vt-mono" style={{ ...tdStyle(), color: !r.played ? "var(--text-dim)" : r.roundDiff > 0 ? "var(--green)" : r.roundDiff < 0 ? "var(--red)" : "var(--text)" }}>{r.played ? signed(r.roundDiff) : "—"}</td>
              <td className="vt-mono" style={tdStyle()}>{r.picks || "—"}</td>
              <td className="vt-mono" style={tdStyle()}>{r.opponentPicks || "—"}</td>
              <td className="vt-mono" style={tdStyle()}>{r.deciders || "—"}</td>
              <td className="vt-mono" style={{ ...tdStyle(), color: r.bans ? "var(--red)" : undefined }}>{r.bans || "—"}</td>
              <td className="vt-mono" style={tdStyle()}>{r.opponentBans || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function TeamAgentsSection({ data, teamLogos }) {
  const navigate = useNavigate();
  if (!data.maps) return <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 13, marginBottom: 22 }}>Aucune map avec agents pour l'instant.</div>;
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 8, marginBottom: 18 }}>
        {data.agents.map((a) => (
          <button key={a.agent} type="button" className="vt-panel vt-cut-sm vt-row" onClick={() => navigate({ name: "agent", agent: a.agent })}
            style={{ display: "flex", alignItems: "center", gap: 10, padding: 10, cursor: "pointer", color: "var(--text)", textAlign: "left", font: "inherit" }}>
            {teamLogos[agentLogoKey(a.agent)] && <AgentFace agent={a.agent} teamLogos={teamLogos} size={34} />}
            <div style={{ minWidth: 0 }}>
              <div className="vt-display" style={{ fontWeight: 600, fontSize: 14 }}>{a.agent}</div>
              <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                <span className="vt-mono" style={{ color: "var(--text)" }}>{pctText(a.pickRate)}</span> des maps · <span style={{ color: winColor(a.winRate) }}>{pctText(a.winRate)} V</span>
              </div>
            </div>
          </button>
        ))}
      </div>
      {data.comps.length > 0 && (
        <>
          <div className="vt-section" style={{ marginBottom: 8 }}>Compo la plus jouée par map</div>
          <div className="vt-panel vt-cut" style={{ padding: 4, marginBottom: 22 }}>
            {data.comps.map((c, i) => (
              <div key={c.mapName + i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "9px 14px", borderBottom: i < data.comps.length - 1 ? "1px solid var(--line)" : "none" }}>
                <span className="vt-display" style={{ fontWeight: 600, fontSize: 15, minWidth: 90 }}>{c.mapName ? <MapNameLink name={c.mapName} /> : "Map sans nom"}</span>
                <span style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", flex: 1 }}>
                  {c.agents.map((a) => <AgentFace key={a} agent={a} teamLogos={teamLogos} size={28} />)}
                </span>
                <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
                  {c.played} map{c.played > 1 ? "s" : ""} · <span style={{ color: winColor(c.wins / c.played) }}>{c.wins}V – {c.played - c.wins}D</span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
function RecordByTypeTable({ rows }) {
  if (!rows.length) return null;
  return (
    <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto", marginBottom: 22 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 460 }}>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--line)" }}>
            <th className="vt-th" style={thStyle("left")}>Type de tournoi</th>
            <th className="vt-th" style={thStyle()}>Matchs</th>
            <th className="vt-th" style={thStyle()}>Bilan</th>
            <th className="vt-th" style={thStyle()}>% victoire</th>
            <th className="vt-th" style={thStyle()}>Elo</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.type} style={{ borderBottom: "1px solid var(--line)" }}>
              <td style={tdStyle("left")}><span className="vt-display" style={{ fontWeight: 600, color: TROPHY_COLOR[r.type] || "var(--text)" }}>{r.type}</span></td>
              <td className="vt-mono" style={tdStyle()}>{r.matches}</td>
              <td className="vt-mono" style={tdStyle()}>{r.wins}-{r.draws ? `${r.draws}-` : ""}{r.losses}</td>
              <td style={tdStyle()}><WinRateBar rate={r.winRate} /></td>
              <td className="vt-mono" style={{ ...tdStyle(), color: r.eloDelta >= 0 ? "var(--green)" : "var(--red)" }}>{signed(r.eloDelta)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
// ---------- Meilleurs 5 d'une équipe ----------
function BestFiveSection({ teamKey, members, agentPlays, teamLogos, onOpenPlayer }) {
  const best = useMemo(() => computeBestFive(teamKey, members, agentPlays), [teamKey, members, agentPlays]);
  return (
    <div>
      <InfoTip label="Comment est choisie l'équipe-type ?" style={{ marginBottom: 8 }}>
        L'équipe-type de toute l'histoire du club : un joueur par poste, choisi selon son Rating avec
        cette équipe (au moins {BEST_FIVE_CONFIG.minMatches} matchs). Le rôle est celui qu'il jouait ici,
        déduit de ses agents. Le Flex revient à un vrai Flex s'il y en a un, sinon au meilleur joueur restant.
        L'un des 5 doit être un IGL de métier du club (IGL sur au moins {Math.round(IGL_CONFIG.share * 100)} % de ses maps avec l'équipe).
      </InfoTip>
      {(!best.iglAvailable || best.withoutRole > 0) && (
        <div style={{ fontSize: 12, color: "var(--gold)", marginBottom: 12 }}>
        {!best.iglAvailable && <> Aucun IGL de métier éligible pour l'instant : renseigne l'IGL de chaque équipe dans la fenêtre des matchs.</>}
        {best.withoutRole > 0 && <> {best.withoutRole} joueur{best.withoutRole > 1 ? "s" : ""} éligible{best.withoutRole > 1 ? "s" : ""} n'{best.withoutRole > 1 ? "ont" : "a"} pas
          encore assez de maps avec agents pour avoir un rôle : complète leurs matchs pour qu'{best.withoutRole > 1 ? "ils" : "il"} soi{best.withoutRole > 1 ? "ent" : "t"} classé{best.withoutRole > 1 ? "s" : ""}.</>}
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
        {best.slots.map(({ slot, member }) => {
          const info = ROLES[slot];
          const mine = member ? agentPlays.filter((p) => p.playerId === member.id && p.orgKey === teamKey) : [];
          const top = member ? topAgentsOf(mine) : [];
          return (
            <div key={slot} className={"vt-panel vt-cut-sm" + (member ? " vt-row" : "")} style={{ padding: 14, borderTop: `3px solid ${info.color}`, cursor: member ? "pointer" : "default" }} onClick={() => member && onOpenPlayer(member.id)}>
              <div className="vt-label" style={{ color: info.color, marginBottom: 8 }}>{info.label}</div>
              {member ? (
                <>
                  <div className="vt-display" style={{ fontWeight: 700, fontSize: 20, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {member.player?.name || "?"}
                    {member.legend?.level === "legend" && <Crown size={14} color="var(--gold)" />}
                    {member.igl && <IglBadge title={`IGL de métier dans cette équipe (${Math.round(member.iglShare * 100)} % de ses maps)`} />}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 10 }}>{formatPeriod(member.since, member.until, member.active)}</div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span>Rating</span><strong className="vt-mono">{member.rating.toFixed(2)}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                    <span>Matchs</span><strong className="vt-mono">{member.stats.match}</strong>
                  </div>
                  {member.role !== slot && (
                    <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 6 }}>Rôle principal : {member.role ? roleLabel(member.role) : "inconnu"}</div>
                  )}
                  {top.length > 0 && (
                    <div style={{ display: "flex", gap: 6, marginTop: 10, alignItems: "center" }}>
                      {top.map((a) => <AgentFace key={a.agent} agent={a.agent} teamLogos={teamLogos} size={30} />)}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ color: "var(--text-dim)", fontSize: 13 }}>— Aucun joueur éligible à ce poste</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
// ---------- page équipe ----------
const MEMBER_COLUMNS = [
  { key: "match", label: "Matchs", decimals: 0 },
  { key: "maps", label: "Maps", decimals: 0 },
  { key: "round", label: "Rounds", decimals: 0 },
  { key: "rating", label: "Rating", decimals: 2 },
  { key: "acs", label: "ACS", decimals: 0 },
  { key: "kd", label: "KD", decimals: 2 },
  { key: "kast", label: "KAST", decimals: 0, suffix: "%" },
];
function LegendBadge({ level, title }) {
  if (!level || level === "member") return null;
  const info = LEGEND_LEVELS[level];
  return (
    <span className="vt-label" title={title} style={{ marginLeft: 8, color: info.color, border: `1px solid ${info.color}`, padding: "1px 6px", whiteSpace: "nowrap" }}>
      {level === "legend" && <Crown size={10} style={{ display: "inline", marginRight: 3, verticalAlign: "-1px" }} />}{info.label}
    </span>
  );
}
function MemberTable({ rows, active, onOpenPlayer, detailed, exportName }) {
  const extra = detailed ? [
    { key: "fk", label: "FK / FD", value: (r) => num(r.stats.fk) - num(r.stats.fd), title: "First kills / first deaths (trié par différence)", render: (r) => `${num(r.stats.fk)} / ${num(r.stats.fd)}` },
    { key: "clutch", label: "Clutch", value: (r) => num(r.stats.clutch) },
    { key: "multiKill", label: "Multi", value: (r) => num(r.stats.multiKill) },
    { key: "mvp", label: "MVP / MJ", value: (r) => num(r.stats.mvp), title: "Trié par MVP", render: (r) => `${num(r.stats.mvp)} / ${num(r.stats.mj)}` },
  ] : [];
  const statCol = (c) => ({
    key: c.key, label: c.label,
    // sans match enregistré, seules les colonnes de volume valent 0 ; le reste est absent
    value: (r) => (["match", "maps", "round"].includes(c.key) ? num(r.stats[c.key])
      : num(r.stats.match) > 0 && hasStatValue(r.stats[c.key]) ? num(r.stats[c.key]) : null),
    format: (v) => fmtStat(v, c),
  });
  return (
    <div style={{ marginBottom: 22 }}>
      <DataTable label="Joueurs de l'équipe" columnsId="equipe-joueurs" exportName={exportName} rows={rows} rowKey={(r) => r.id} onRowClick={(r) => onOpenPlayer(r.id)} minWidth={detailed ? 1150 : 860}
        columns={[
          { key: "name", label: "Joueur", defaultDir: "asc", value: (r) => r.player?.name || "", render: (r) => (<>
            <span className="vt-display" style={{ fontWeight: 600, fontSize: 15 }}>{r.player?.name || "?"}</span>
            {r.igl && <IglBadge title={`IGL de métier dans cette équipe (${Math.round(r.iglShare * 100)} % de ses maps)`} />}
            {r.substitute && <span className="vt-label" style={{ marginLeft: 8 }}>Remplaçant</span>}
            <LegendBadge level={r.legend?.level} title={r.legend?.reasons.join(" · ")} />
          </>) },
          { key: "elo", label: "Elo", strong: true, format: Math.round },
          { key: "since", label: active ? "Arrivée" : "Période", align: "left", exportValue: (r) => formatPeriod(r.since, r.until, active), render: (r) => <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{formatPeriod(r.since, r.until, active)}</span> },
          ...MEMBER_COLUMNS.map(statCol),
          ...extra,
          { key: "trophies", label: "Trophées", align: "left", value: (r) => r.trophies.length, exportValue: (r) => r.trophies.length, render: (r) => (r.trophies.length === 0 ? <span style={{ color: "var(--text-dim)" }}>—</span> : r.trophies.map((t, i) => (
            <span key={i} title={`${t.type} — ${t.tournamentName}`} style={{ marginRight: 4 }}><Trophy size={13} color={TROPHY_COLOR[t.type] || TROPHY_COLOR.Autre} /></span>
          ))) },
        ]} />
    </div>
  );
}
function RosterEditModal({ teamName, organization, players, currentIds, teamNames = new Set(), onClose, onSave }) {
  const [name, setName] = useState(organization?.name || teamName);
  const [selected, setSelected] = useState(currentIds);
  const [search, setSearch] = useState("");
  // joueurs retirés : rendus agents libres par défaut (on peut décocher, ex. s'il a rejoint
  // une autre équipe : son transfert se fait alors depuis son profil)
  const [keepClub, setKeepClub] = useState(() => new Set());
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
  const declaresThisClub = (id) => teamNames.has(String(currentTeam(players.find((p) => p.id === id) || {}) || "").trim().toLowerCase());
  const removed = currentIds.filter((id) => !selected.includes(id) && declaresThisClub(id));
  const added = selected.filter((id) => !currentIds.includes(id));
  const changes = () => ({
    joinIds: added,
    freeAgentIds: removed.filter((id) => !keepClub.has(id)),
  });
  const toggle = (id) => setSelected((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const filtered = players
    .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => Number(selected.includes(b.id)) - Number(selected.includes(a.id)) || a.name.localeCompare(b.name, "fr", { sensitivity: "base" }));
  return (
    <ModalShell title={`Roster actif — ${teamName}`} onClose={onClose} wide>
      <Field label="Nom de l'organisation">
        <input className="vt-input" style={{ width: "100%" }} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 10 }}>
        Par défaut, le roster actif vient du dernier tournoi de l'équipe. Corrige-le ici si besoin
        (joueur signé qui n'a encore rien joué, départ…) : ta correction fait foi. Les joueurs
        ajoutés sont transférés sur leur profil ; pour les joueurs retirés, choisis ci-dessous
        s'ils deviennent agents libres. Les 5 joueurs qui ont le plus joué récemment comptent
        pour l'Elo de l'équipe, les autres apparaissent comme remplaçants.
      </div>
      <div className="vt-label" style={{ marginBottom: 6 }}>Joueurs ({selected.length})</div>
      <input className="vt-input" style={{ width: "100%", marginBottom: 8 }} placeholder="Rechercher un joueur…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="vt-panel vt-cut-sm vt-scroll" style={{ maxHeight: 260, overflowY: "auto" }}>
        {filtered.map((p) => (
          <label key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderBottom: "1px solid var(--line)", cursor: "pointer" }}>
            <input type="checkbox" checked={selected.includes(p.id)} onChange={() => toggle(p.id)} />
            <span className="vt-display" style={{ fontSize: 14 }}>{p.name}</span>
            {currentTeam(p) ? <span style={{ fontSize: 12, color: "var(--text-dim)" }}>({currentTeam(p)})</span> : isFreeAgent(p) && <span style={{ fontSize: 12, color: "var(--gold)" }}>(agent libre)</span>}
          </label>
        ))}
      </div>
      {(added.length > 0 || removed.length > 0) && (
        <div className="vt-panel vt-cut-sm" style={{ padding: 12, marginTop: 12, fontSize: 13 }}>
          {added.length > 0 && (
            <div style={{ marginBottom: removed.length ? 10 : 0 }}>
              <span className="vt-label">Arrivées</span>
              <div style={{ marginTop: 4 }}>{added.map(nameOf).join(", ")} — transféré{added.length > 1 ? "s" : ""} vers {name.trim() || teamName} sur {added.length > 1 ? "leur" : "son"} profil.</div>
            </div>
          )}
          {removed.length > 0 && (
            <div>
              <span className="vt-label">Départs</span>
              {removed.map((id) => (
                <label key={id} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, cursor: "pointer" }}>
                  <input type="checkbox" checked={!keepClub.has(id)} onChange={() => setKeepClub((set) => {
                    const next = new Set(set);
                    if (next.has(id)) next.delete(id); else next.add(id);
                    return next;
                  })} />
                  <span>{nameOf(id)} devient <strong>agent libre</strong></span>
                </label>
              ))}
              <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 6 }}>
                Décoche si le joueur a rejoint une autre équipe : fais alors son transfert depuis son profil.
              </div>
            </div>
          )}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
        <button className="vt-btn vt-cut-sm" onClick={() => onSave({ ...organization, name: name.trim() || teamName, rosterOverride: null }, {})}>
          Revenir au roster automatique
        </button>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
          <button className="vt-btn vt-btn-primary vt-cut-sm" onClick={() => onSave({ ...organization, name: name.trim() || teamName, rosterOverride: selected }, changes())}>Enregistrer</button>
        </div>
      </div>
    </ModalShell>
  );
}
const TEAM_TABS = [
  ["overview", "Aperçu", Shield],
  ["players", "Joueurs", Users],
  ["performance", "Performances", MapIcon],
  ["matches", "Matchs", Swords],
  ["history", "Histoire", Trophy],
  ["best", "Meilleurs 5", Crown],
];
export function TeamProfile({ teamKey, tournaments, players, organizations, organizationsEnabled, playerElo, agentPlays = [], teamLogos, hiddenTeams, onToggleHidden, onBack, onOpenPlayer, onSaveOrganization }) {
  const canEdit = useCanEdit();
  const data = useMemo(
    () => buildTeamPage(teamKey, tournaments, players, { organizations, playerElo }),
    [teamKey, tournaments, players, organizations, playerElo],
  );
  const [editingRoster, setEditingRoster] = useState(false);
  const [headToHeadOpen, setHeadToHeadOpen] = useState(false);
  const [tab, setTab] = usePageTab("team");
  const history = data?.entry.history;
  // période des onglets Joueurs, Performances et Matchs (Aperçu, Histoire et Meilleurs 5 : tout l'historique)
  const rosterSince = useMemo(() => rosterSinceDate(data?.active || []), [data]);
  const period = usePeriod(tournaments, { teamKey, allowLast: true, allowRoster: true, rosterSince });
  const { ids, scoped } = period;
  const insights = useMemo(() => ({
    form: recentForm(history || [], 10),
    eloSeries: teamEloSeries(history || []),
    mapPool: computeTeamMapPool(teamKey, tournaments),
  }), [history, teamKey, tournaments]);
  const periodInsights = useMemo(() => tab !== "performance" ? null : ({
    byType: teamRecordByType(historyInPeriod(history || [], ids)),
    mapPool: ids ? computeTeamMapPool(teamKey, scoped) : insights.mapPool,
    // seulement l'onglet Performances en a besoin : calculé à son ouverture
    teamAgents: computeTeamAgents(teamKey, scoped),
  }), [tab, history, ids, teamKey, scoped, insights.mapPool]);
  // onglet Joueurs sur une période : stats de la période, anciens joueurs sans match de la période masqués
  const periodMembers = useMemo(() => {
    if (!data || !ids || tab !== "players") return null;
    const stats = teamMemberStatsInPeriod(teamKey, tournaments, ids);
    const none = { ...emptyStats(), mvp: 0, mj: 0, played: 0 };
    const withStats = (r) => ({ ...r, stats: stats.get(r.id) || none });
    return { active: data.active.map(withStats), former: data.former.filter((r) => stats.get(r.id)?.played).map(withStats) };
  }, [data, ids, tab, teamKey, tournaments]);

  if (!data) {
    return (
      <div>
        <BackButton fallbackLabel="Équipes" onFallback={onBack} style={{ marginBottom: 16 }} />
        <div className="vt-panel vt-cut-sm" style={{ padding: 20, color: "var(--text-dim)" }}>Équipe introuvable.</div>
      </div>
    );
  }

  const { entry, rank, wins, draws, losses, bestGain, worstLoss, recent, palmares, legends, historic } = data;
  const { active, former } = periodMembers || data;
  const { form, eloSeries, mapPool } = insights;
  const playerName = (id) => players.find((p) => p.id === id)?.name || "?";
  // pays ou région d'après le roster actuel (5 joueurs principaux)
  const nation = nationOfPlayers(entry.roster.map((r) => r.id), new Map(players.map((p) => [p.id, p])));
  const logo = getLogo(teamLogos, entry.name);
  const isHidden = hiddenTeams.includes(entry.name.trim().toLowerCase());
  const totalGames = wins + draws + losses;
  // un nul ne compte ni en victoire ni en défaite
  const winRate = Math.round((winRateOf({ wins, losses }) || 0) * 100);
  const pct = eloBarPercent(entry.elo, data.eloRange.min, data.eloRange.max);
  const canEditRoster = canEdit && organizationsEnabled && Boolean(entry.organization);

  return (
    <div>
      <BackButton fallbackLabel="Équipes" onFallback={onBack} style={{ marginBottom: 16 }} />

      <div className="vt-panel vt-cut" style={{ padding: "20px 22px", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {logo && <img src={logo} className="vt-logo-lg" alt="" />}
            <div>
              <h1 className="vt-display" style={{ fontSize: 30, fontWeight: 700, textTransform: "uppercase" }}>{entry.name}</h1>
              <div style={{ fontSize: 13, color: "var(--text-dim)" }}>#{rank} au classement Elo · Elo du roster actuel</div>
              <TeamNation nation={nation} />
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ textAlign: "right" }}>
              <div className="vt-mono vt-display" style={{ fontSize: 34, fontWeight: 700 }}>{Math.round(entry.elo)}</div>
              <div style={{ height: 4, width: 120, background: "var(--panel-raised)", overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${pct}%`, background: "var(--red)" }} />
              </div>
            </div>
            <button className="vt-btn vt-cut-sm" onClick={() => setHeadToHeadOpen(true)}><GitCompare size={14} /> Face-à-face</button>
{canEdit && (            <button className="vt-btn vt-cut-sm" onClick={() => onToggleHidden(entry.name)}>
              {isHidden ? "Réintégrer" : "Retirer"}
            </button>)}
          </div>
        </div>
      </div>

      <div className="vt-scroll" style={{ display: "flex", gap: 8, marginBottom: 18, overflowX: "auto" }}>
        {TEAM_TABS.map(([id, label, Icon]) => (
          <button key={id} className="vt-btn vt-cut-sm" onClick={() => setTab(id)}
            style={{ flexShrink: 0, background: tab === id ? "var(--panel-raised)" : "var(--panel)", borderColor: tab === id ? "var(--steel)" : "var(--line)" }}>
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {["players", "performance", "matches"].includes(tab) && period.bar(period.period === "roster"
        ? `Matchs depuis le ${rosterSince || "début"} (arrivée du dernier joueur du roster actuel). L'Elo reste celui de tout l'historique.`
        : "L'Elo reste celui calculé sur tout l'historique.")}

      {tab === "overview" && (<>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 22 }}>
        <StatCard label="Matchs" value={totalGames} />
        <StatCard label="Victoires" value={wins} accent="var(--green)" />
        {draws > 0 && <StatCard label="Nuls" value={draws} accent="var(--steel)" />}
        <StatCard label="Défaites" value={losses} accent="var(--red)" />
        <StatCard label="Taux de victoire" value={winRate + "%"} />
        <StatCard label="Trophées" value={palmares.length} accent="var(--gold)" />
      </div>

      <div className="vt-section" style={{ marginBottom: 8 }}>Forme récente</div>
      <div style={{ marginBottom: 22 }}><FormStrip form={form} /></div>

      <div className="vt-section" style={{ marginBottom: 4 }}>Évolution de l'Elo</div>
      <InfoTip label="Comment est tracée la courbe ?" style={{ marginBottom: 8 }}>
        Un point par match : l'Elo moyen des joueurs alignés avant le match, plus le gain ou la perte du match.
        Survole un point pour voir le match, clique pour l'ouvrir.
      </InfoTip>
      <div style={{ marginBottom: 22 }}>
        <LineChart points={eloSeries} format={(v) => String(Math.round(v))} color="var(--red)" reference={ELO_START} referenceLabel={`départ ${ELO_START}`} />
      </div>

      {(mapPool.best || mapPool.worst || mapPool.mostBanned) && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10, marginBottom: 10 }}>
          {[["Meilleure map", mapPool.best, "var(--green)"], ["Map la plus difficile", mapPool.worst, "var(--red)"]].filter(([, r]) => r).map(([label, r, c]) => (
            <div key={label} className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
              <div className="vt-label" style={{ marginBottom: 8 }}>{label}</div>
              <div className="vt-display" style={{ fontWeight: 700, fontSize: 20 }}><MapNameLink name={r.map} /></div>
              <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4 }}>
                <span className="vt-mono" style={{ color: c }}>{pctText(r.winRate)}</span> de victoires · {r.wins}-{r.played - r.wins} · {signed(r.roundDiff)} rounds
              </div>
            </div>
          ))}
          {mapPool.mostBanned && (
            <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
              <div className="vt-label" style={{ marginBottom: 8 }}>Map la plus bannie</div>
              <div className="vt-display" style={{ fontWeight: 700, fontSize: 20 }}><MapNameLink name={mapPool.mostBanned.map} /></div>
              <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4 }}>
                bannie {mapPool.mostBanned.bans} fois sur {mapPool.vetoMatches} veto{mapPool.vetoMatches > 1 ? "s" : ""} renseigné{mapPool.vetoMatches > 1 ? "s" : ""}
              </div>
            </div>
          )}
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10, marginBottom: 22 }}>
        <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
          <div className="vt-label" style={{ marginBottom: 8 }}>Plus gros gain Elo</div>
          {bestGain ? (
            <>
              <div className="vt-mono" style={{ color: "var(--green)", fontWeight: 700, fontSize: 20 }}>+{Math.round(bestGain.delta)}</div>
              <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 4 }}>vs {bestGain.opponentName} — {bestGain.tournamentName} · <MatchLink id={bestGain.matchId}>{bestGain.matchLabel}</MatchLink></div>
            </>
          ) : <div style={{ color: "var(--text-dim)", fontSize: 13 }}>Aucune victoire enregistrée.</div>}
        </div>
        <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
          <div className="vt-label" style={{ marginBottom: 8 }}>Plus grosse perte Elo</div>
          {worstLoss ? (
            <>
              <div className="vt-mono" style={{ color: "var(--red)", fontWeight: 700, fontSize: 20 }}>{Math.round(worstLoss.delta)}</div>
              <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 4 }}>vs {worstLoss.opponentName} — {worstLoss.tournamentName} · <MatchLink id={worstLoss.matchId}>{worstLoss.matchLabel}</MatchLink></div>
            </>
          ) : <div style={{ color: "var(--text-dim)", fontSize: 13 }}>Aucune défaite enregistrée.</div>}
        </div>
      </div>

      </>)}

      {tab === "players" && (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
        <div className="vt-label">
          Roster actif{entry.manualRoster && <span style={{ color: "var(--steel)", marginLeft: 8 }}>· corrigé à la main</span>}
        </div>
        {canEditRoster ? (
          <button className="vt-btn vt-cut-sm" style={{ padding: "5px 9px", fontSize: 11 }} onClick={() => setEditingRoster(true)}><UserCog size={12} /> Modifier le roster</button>
        ) : (
          <span style={{ fontSize: 11, color: "var(--text-dim)" }}>Correction manuelle disponible après le script SQL de l'étape C</span>
        )}
      </div>
      {active.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Aucun joueur.</div>
      ) : <MemberTable rows={active} active onOpenPlayer={onOpenPlayer} exportName={`${entry.name} roster`} />}

      <div className="vt-section" style={{ marginBottom: 4 }}>Anciens joueurs ({former.length})</div>
      <InfoTip label="D'où viennent ces stats ?" style={{ marginBottom: 8 }}>
        Stats calculées uniquement sur leurs matchs avec {entry.name} ({ids ? "matchs de la période choisie" : "tous les matchs enregistrés"}).
      </InfoTip>
      {former.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Aucun ancien joueur.</div>
      ) : <MemberTable rows={former} detailed onOpenPlayer={onOpenPlayer} exportName={`${entry.name} anciens joueurs`} />}

      </>)}

      {tab === "performance" && (<>
      <div className="vt-section" style={{ marginBottom: 4 }}>Map pool</div>
      <InfoTip label="D'où viennent ces chiffres ?" style={{ marginBottom: 8 }}>
        Toutes les maps nommées des matchs de l'équipe. Pick / Ban : choix de l'équipe au veto ;
        Pick adv. / Ban adv. : choix de ses adversaires. Les vetos ne comptent que pour les matchs où ils ont été saisis
        ({periodInsights.mapPool.vetoMatches} match{periodInsights.mapPool.vetoMatches > 1 ? "s" : ""}).
      </InfoTip>
      <TeamMapPool pool={periodInsights.mapPool} />

      <div className="vt-section" style={{ marginBottom: 4 }}>Agents</div>
      <InfoTip label="D'où viennent ces chiffres ?" style={{ marginBottom: 8 }}>
        Part des maps où l'équipe a joué chaque agent et taux de victoire sur ces maps. Seules les {periodInsights.teamAgents.maps} map{periodInsights.teamAgents.maps > 1 ? "s" : ""} où les agents ont été saisis comptent.
      </InfoTip>
      <TeamAgentsSection data={periodInsights.teamAgents} teamLogos={teamLogos} />

      <div className="vt-section" style={{ marginBottom: 8 }}>Bilan par type de tournoi</div>
      <RecordByTypeTable rows={periodInsights.byType} />
      </>)}

      {tab === "history" && (<>
      <div className="vt-section" style={{ marginBottom: 8 }}>Palmarès</div>
      {palmares.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Aucun tournoi remporté pour l'instant.</div>
      ) : (
        <div className="vt-panel vt-cut" style={{ padding: 4, marginBottom: 22 }}>
          {[...palmares].sort((a, b) => (TROPHY_RANK[b.type] ?? 0) - (TROPHY_RANK[a.type] ?? 0) || String(b.date).localeCompare(String(a.date))).map((t, i, arr) => {
            const c = TROPHY_COLOR[t.type] || TROPHY_COLOR.Autre;
            return (
              <div key={t.tournamentId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "10px 16px", borderBottom: i < arr.length - 1 ? "1px solid var(--line)" : "none" }}>
                <span className="vt-display" style={{ fontWeight: 600, color: c, display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Trophy size={14} color={c} /> {t.type} — {t.tournamentName}
                  {t.date && <span className="vt-mono" style={{ fontSize: 11, color: "var(--text-dim)", fontWeight: 400 }}>{t.date.slice(0, 4)}</span>}
                </span>
                <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{t.playerIds.map(playerName).join(" · ")}</span>
              </div>
            );
          })}
        </div>
      )}

      <div className="vt-section" style={{ marginBottom: 4 }}>Légendes du club</div>
      <InfoTip label="Qui devient Légende ?" style={{ marginBottom: 8 }}>
        Trois chemins mènent au statut de Légende : une longévité exceptionnelle à elle seule, un gros
        palmarès avec une vraie durée dans l'équipe, ou un ensemble solide longévité + palmarès +
        performance. Les Figures historiques ont marqué l'équipe sans aller jusque-là.
      </InfoTip>
      {legends.length + historic.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14, marginBottom: 22 }}>Pas encore de légende ni de figure historique.</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 10, marginBottom: 22 }}>
          {[...legends, ...historic].map((m) => {
            const info = LEGEND_LEVELS[m.legend.level];
            return (
              <div key={m.id} className="vt-panel vt-cut-sm vt-row" style={{ padding: 14, cursor: "pointer", borderColor: m.legend.level === "legend" ? "var(--gold)" : undefined }} onClick={() => onOpenPlayer(m.id)}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
                  <span className="vt-display" style={{ fontWeight: 700, fontSize: 16 }}>{m.player?.name || "?"}</span>
                  <span className="vt-label" style={{ color: info.color, display: "inline-flex", alignItems: "center", gap: 4 }}>
                    {m.legend.level === "legend" && <Crown size={11} />}{info.label}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: "var(--text-dim)", marginBottom: 8 }}>
                  {formatPeriod(m.since, m.until, m.active)}{m.active ? " · dans le roster actuel" : ""}
                </div>
                {m.legend.reasons.map((reason) => (
                  <div key={reason} style={{ fontSize: 12, lineHeight: 1.6 }}>{reason}</div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      <RosterErasSection teamKey={teamKey} tournaments={tournaments} playerName={playerName} onOpenPlayer={onOpenPlayer} />

      <div className="vt-section" style={{ marginBottom: 8 }}>Historique récent</div>
      {recent.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14 }}>Aucun événement enregistré.</div>
      ) : (
        <div className="vt-panel vt-cut" style={{ padding: 4 }}>
          {recent.map((h, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 16px", borderBottom: i < recent.length - 1 ? "1px solid var(--line)" : "none" }}>
              <div>
                {h.type === "trophy" ? (
                  <span className="vt-display" style={{ fontSize: 13, color: TROPHY_COLOR[h.tournamentType] || TROPHY_COLOR.Autre }}>
                    <Trophy size={12} style={{ display: "inline", marginRight: 5 }} />{h.tournamentType} — {h.tournamentName}
                  </span>
                ) : (
                  <span style={{ fontSize: 13 }}>
                    <ResultMark result={h.result} forfeit={h.walkover ? "walkover" : h.forfeit ? "abandon" : null} style={{ marginRight: 6 }} />
                    vs {h.opponentName} <span style={{ color: "var(--text-dim)" }}>— {h.tournamentName} · <MatchLink id={h.matchId}>{h.matchLabel}</MatchLink></span>
                  </span>
                )}
              </div>
              <span className="vt-mono" style={{ fontSize: 12, fontWeight: 700, color: h.delta >= 0 ? "var(--green)" : "var(--red)" }}>
                {h.delta >= 0 ? "+" : ""}{Math.round(h.delta)}
              </span>
            </div>
          ))}
        </div>
      )}

      </>)}

      {tab === "matches" && <TeamMatchesTab teamKey={teamKey} tournaments={tournaments} teamLogos={teamLogos} matchIds={ids} exportName={`${entry.name} matchs`} />}

      {tab === "best" && (
        <BestFiveSection teamKey={teamKey} members={data.members} agentPlays={agentPlays} teamLogos={teamLogos} onOpenPlayer={onOpenPlayer} />
      )}

      {editingRoster && (
        <RosterEditModal
          teamName={entry.name}
          organization={entry.organization}
          players={players}
          currentIds={active.map((r) => r.id)}
          onClose={() => setEditingRoster(false)}
          teamNames={orgNames(teamKey, tournaments, entry.organization)}
          onSave={(org, changes) => { onSaveOrganization(org, changes, orgNames(teamKey, tournaments, entry.organization)); setEditingRoster(false); }}
        />
      )}
      {headToHeadOpen && (
        <HeadToHeadModal teamKey={teamKey} tournaments={tournaments} players={players} organizations={organizations}
          teamLogos={teamLogos} onClose={() => setHeadToHeadOpen(false)} />
      )}
    </div>
  );
}
