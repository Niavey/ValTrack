// Classement historique.
import { useMemo } from "react";
import { Field } from "../components/ui.jsx";
import { eloSnapshotOptions, historicalRanking } from "../domain/eloHistory.js";
import { num } from "../domain/stats.js";
import { BackButton, CountryFlag } from "../components/common.jsx";
import { usePageState } from "../components/context.jsx";

// ---------- classement Elo historique ----------
export function EloHistoryView({ tournaments, players, onBack, onOpenPlayer, onOpenTeam }) {
  const options = useMemo(() => eloSnapshotOptions(tournaments), [tournaments]);
  // réglages retrouvés en revenant sur la page
  const [tournamentId, setTournamentId] = usePageState("elo-tournament", options.tournaments[0]?.tournamentId || "");
  const [minMatches, setMinMatches] = usePageState("elo-min", "3");
  const [limit, setLimit] = usePageState("elo-limit", 50);
  const [hideTeamless, setHideTeamless] = usePageState("elo-teamless", true);
  const selected = options.tournaments.some((s) => s.tournamentId === tournamentId) ? tournamentId : options.tournaments[0]?.tournamentId;
  const ranking = useMemo(
    () => (selected ? historicalRanking(tournaments, selected, { minMatches: Math.max(0, num(minMatches)), hideTeamless, players }) : null),
    [tournaments, selected, minMatches, hideTeamless, players],
  );
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const seasonLabel = new Map(options.seasons.map((s) => [s.tournamentId, s.ongoing ? `Saison ${s.year} (en cours)` : `Fin de saison ${s.year}`]));
  const delta = (v) => (Math.round(v) === 0 ? <span style={{ color: "var(--text-dim)" }}>=</span>
    : <span style={{ color: v > 0 ? "var(--green)" : "var(--red)" }}>{v > 0 ? "+" : ""}{Math.round(v)}</span>);
  return (
    <div>
      <BackButton fallbackLabel="Classement" onFallback={onBack} style={{ marginBottom: 16 }} />
      <h1 className="vt-display" style={{ fontSize: 28, fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Classement historique</h1>
      <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 16 }}>
        L'Elo de chaque joueur tel qu'il était à la fin d'un tournoi ou d'une saison. Tous les matchs sont rejoués dans l'ordre de leurs dates.
      </div>
      {!ranking ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 18, color: "var(--text-dim)" }}>Aucun tournoi pour l'instant.</div>
      ) : (<>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginBottom: 14, alignItems: "end" }}>
          <Field label="Classement à la fin de">
            <select className="vt-select" style={{ width: "100%" }} value={selected} onChange={(e) => { setTournamentId(e.target.value); setLimit(50); }}>
              {options.seasons.length > 0 && (
                <optgroup label="Fin de saison">
                  {options.seasons.map((s) => <option key={"y" + s.year} value={s.tournamentId}>Saison {s.year}{s.ongoing ? " (en cours)" : ""}</option>)}
                </optgroup>
              )}
              <optgroup label="Fin d'un tournoi">
                {options.tournaments.map((s) => <option key={s.tournamentId} value={s.tournamentId}>{s.tournamentName}{s.date ? ` (${s.date})` : ""}</option>)}
              </optgroup>
            </select>
          </Field>
          <Field label="Matchs joués minimum">
            <input type="number" min="0" className="vt-input vt-mono" style={{ width: "100%" }} value={minMatches} onChange={(e) => setMinMatches(e.target.value)} />
          </Field>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, cursor: "pointer", paddingBottom: 12 }}
            title="D'après l'historique d'équipes du profil, à la date de la photo : un joueur retraité ensuite reste dans les classements d'avant. Un joueur sans historique renseigné reste affiché.">
            <input type="checkbox" checked={hideTeamless} onChange={(e) => setHideTeamless(e.target.checked)} />
            Masquer les joueurs sans équipe à cette date
          </label>
        </div>
        <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 10 }}>
          {seasonLabel.has(selected) && <strong style={{ color: "var(--gold)" }}>{seasonLabel.get(selected)} · </strong>}
          Après {ranking.snapshot.tournamentName}{ranking.snapshot.date ? ` (${ranking.snapshot.date})` : ""} · {ranking.rows.length} joueurs classés
          {ranking.previous && <> · variations depuis {ranking.previous.tournamentName}</>}
        </div>
        <div className="vt-panel vt-cut vt-scroll" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--line)" }}>
                {[["#", "left"], ["", "left"], ["Joueur", "left"], ["Équipe", "left"], ["Elo", "right"], ["Variation", "right"], ["Meilleur Elo", "right"], ["Matchs", "right"]].map(([h, align], i) => (
                  <th key={i} className="vt-th" style={{ padding: "10px 12px", textAlign: align }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ranking.rows.slice(0, limit).map((r) => {
                const p = byId.get(r.id);
                return (
                  <tr key={r.id} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td className="vt-mono" style={{ padding: "8px 12px", width: 40 }}>{r.rank}</td>
                    <td className="vt-mono" style={{ padding: "8px 4px", width: 46, fontSize: 11 }}>
                      {r.isNew || r.rankChange === null ? <span style={{ color: "var(--steel)" }}>NEW</span>
                        : r.rankChange > 0 ? <span style={{ color: "var(--green)" }}>▲{r.rankChange}</span>
                        : r.rankChange < 0 ? <span style={{ color: "var(--red)" }}>▼{-r.rankChange}</span>
                        : <span style={{ color: "var(--text-dim)" }}>=</span>}
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      <button type="button" className="vt-link" style={{ display: "inline-flex", alignItems: "center", gap: 6 }} onClick={() => onOpenPlayer(r.id)}>
                        <CountryFlag code={p?.nationality} /> {p?.name || "?"}
                      </button>
                    </td>
                    <td style={{ padding: "8px 12px", fontSize: 13 }}>
                      {r.orgKey ? <button type="button" className="vt-link" onClick={() => onOpenTeam(r.orgKey)}>{r.teamName}</button> : r.teamName || "—"}
                    </td>
                    <td className="vt-mono" style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700 }}>{Math.round(r.elo)}</td>
                    <td className="vt-mono" style={{ padding: "8px 12px", textAlign: "right" }}>{delta(r.delta)}</td>
                    <td className="vt-mono" style={{ padding: "8px 12px", textAlign: "right", color: r.peak > r.elo + 0.5 ? "var(--text-dim)" : "var(--gold)" }} title={r.peak > r.elo + 0.5 ? "" : "Au plus haut à cette date"}>{Math.round(r.peak)}</td>
                    <td className="vt-mono" style={{ padding: "8px 12px", textAlign: "right", color: "var(--text-dim)" }}>{r.matches}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {ranking.rows.length > limit && (
          <button className="vt-btn vt-cut-sm" style={{ marginTop: 10 }} onClick={() => setLimit((n) => n + 100)}>Afficher plus ({ranking.rows.length - limit} restants)</button>
        )}
      </>)}
    </div>
  );
}
