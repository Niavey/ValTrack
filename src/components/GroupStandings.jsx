// Tables de la phase de groupes d'un tournoi (une par poule) : barre verte pour les qualifiées,
// rouge pour les éliminées, logo, nom et pays, bilan, maps, rounds et différence de rounds.
import { getLogo } from "../domain/stats.js";
import { GROUP_POINTS } from "../domain/groups.js";
import { ExportButton } from "./ExportButton.jsx";
import { TeamNation } from "./TeamNation.jsx";
import { useNavigate } from "./context.jsx";

const signed = (v) => (v > 0 ? `+${v}` : String(v));
const diffColor = (v) => (v > 0 ? "var(--green)" : v < 0 ? "var(--red)" : "var(--text-dim)");
const STATUS = {
  qualified: { color: "var(--green)", label: "Qualifiée pour la phase suivante" },
  eliminated: { color: "var(--red)", label: "Éliminée" },
};

const EXPORT_COLUMNS = [
  { label: "Rang", value: (r) => r.rank },
  { label: "Équipe", value: (r) => r.name },
  { label: "Pays / région", value: (r) => r.nation?.label || "" },
  { label: "Joués", value: (r) => r.played },
  { label: "Victoires", value: (r) => r.wins },
  { label: "Nuls", value: (r) => r.draws },
  { label: "Défaites", value: (r) => r.losses },
  { label: "Points", value: (r) => r.points },
  { label: "Maps gagnées", value: (r) => r.mapsW },
  { label: "Maps perdues", value: (r) => r.mapsL },
  { label: "Rounds gagnés", value: (r) => r.roundsW },
  { label: "Rounds perdus", value: (r) => r.roundsL },
  { label: "Diff. rounds", value: (r) => r.roundDiff },
  { label: "Statut", value: (r) => (r.status === "qualified" ? "Qualifiée" : r.status === "eliminated" ? "Éliminée" : "") },
];

const sep = "1px solid var(--line)";
const statCell = { padding: "10px clamp(6px, 1.6vw, 12px)", textAlign: "center", whiteSpace: "nowrap", borderLeft: sep };

// menu dépliable « Matchs (N) » sous une poule : le nom ouvre l'équipe, le score ouvre le match
function PoolGames({ games, teamLogos, onOpenTeam }) {
  const navigate = useNavigate();
  if (!games?.length) return null;
  const team = (side, won, align) => {
    const logo = getLogo(teamLogos, side.name);
    const inner = (<>
      {align === "right" && <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{side.name}</span>}
      {logo ? <img src={logo} className="vt-logo" alt="" style={{ width: 18, height: 18, flexShrink: 0 }} /> : null}
      {align !== "right" && <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{side.name}</span>}
    </>);
    const style = { display: "flex", alignItems: "center", gap: 6, justifyContent: align === "right" ? "flex-end" : "flex-start", minWidth: 0, fontSize: 13, fontWeight: won ? 700 : 400, color: won ? "var(--text)" : "var(--text-dim)" };
    return onOpenTeam && side.id
      ? <button type="button" className="vt-link" onClick={() => onOpenTeam(side.id)} title={`${side.name} — voir l'équipe`} style={{ ...style, background: "none", border: "none", padding: 0, cursor: "pointer", font: "inherit", fontSize: 13 }}>{inner}</button>
      : <span style={style}>{inner}</span>;
  };
  return (
    <details className="vt-pool-games" style={{ borderTop: sep }}>
      <summary className="vt-label" style={{ padding: "10px 12px", cursor: "pointer", userSelect: "none" }}>Matchs ({games.length})</summary>
      <div style={{ padding: "0 12px 10px" }}>
        {games.map((g) => (
          <div key={g.matchId} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: sep }}>
            {team(g.a, g.winnerId === g.a.id, "right")}
            <button type="button" className="vt-mono vt-score-link" onClick={() => navigate({ name: "match", id: g.matchId })} title={`${g.label} — voir le match`}
              style={{ padding: "3px 10px", minWidth: 58, background: "rgba(255,255,255,0.05)", border: sep, color: "var(--text)", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
              {g.walkover ? (g.winnerId === g.a.id ? "V – FF" : "FF – V") : `${g.a.score} – ${g.b.score}`}
            </button>
            {team(g.b, g.winnerId === g.b.id, "left")}
          </div>
        ))}
      </div>
    </details>
  );
}

function GroupTable({ group, teamLogos, onOpenTeam, exportName }) {
  const hasDraws = group.rows.some((r) => r.draws);
  const th = (label, title) => (
    <th className="vt-th" title={title} style={{ ...statCell, width: 1 }}>{label}</th>
  );
  return (
    <div className="vt-panel vt-cut-sm" style={{ overflow: "hidden" }}>
      <div className="vt-scroll" style={{ overflowX: "auto" }}>
        <table aria-label={group.title} style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, tableLayout: "auto" }}>
          <thead>
            <tr style={{ borderBottom: sep, background: "var(--panel-raised)" }}>
              <th style={{ padding: "10px 12px", textAlign: "left" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                  <span className="vt-display" style={{ fontWeight: 700, fontSize: 15, textTransform: "uppercase" }}>{group.title}</span>
                  {exportName && <ExportButton name={`${exportName} ${group.title}`} columns={EXPORT_COLUMNS} rows={group.rows} label="" style={{ padding: "3px 6px" }} />}
                </span>
              </th>
              {th("Rec", hasDraws ? "Bilan : victoires – nuls – défaites" : "Bilan : victoires – défaites")}
              {th("Map", "Maps gagnées / perdues")}
              {th("Rnd", "Rounds gagnés / perdus")}
              {th("Δ", "Différence de rounds")}
            </tr>
          </thead>
          <tbody>
            {group.rows.map((r) => {
              const logo = getLogo(teamLogos, r.name);
              const status = STATUS[r.status];
              return (
                <tr key={r.teamId} title={status?.label} style={{ borderBottom: sep }}>
                  <td style={{ padding: "8px clamp(6px, 1.6vw, 12px)", maxWidth: 0, width: "100%", boxShadow: status ? `inset 4px 0 0 ${status.color}` : undefined }}>
                    <span style={{ display: "flex", alignItems: "center", gap: "clamp(6px, 1.6vw, 12px)", minWidth: 0, paddingLeft: 4 }}>
                      {logo ? <img src={logo} className="vt-logo" alt="" style={{ width: 26, height: 26, flexShrink: 0 }} />
                        : <span style={{ width: 26, height: 26, flexShrink: 0, border: "1px dashed var(--line)" }} />}
                      <span style={{ minWidth: 0, overflow: "hidden" }}>
                        {onOpenTeam ? (
                          <button type="button" className="vt-link" onClick={() => onOpenTeam(r.teamId)}
                            style={{ display: "block", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 700, fontSize: 14, textAlign: "left", color: "var(--steel)" }}>{r.name}</button>
                        ) : <span style={{ fontWeight: 700, fontSize: 14 }}>{r.name}</span>}
                        <TeamNation nation={r.nation} />
                      </span>
                    </span>
                  </td>
                  <td className="vt-mono" style={{ ...statCell, fontWeight: 700 }}>
                    {r.wins}–{hasDraws ? `${r.draws}–` : ""}{r.losses}
                  </td>
                  <td className="vt-mono" style={statCell}>{r.mapsW}/{r.mapsL}</td>
                  <td className="vt-mono" style={statCell}>{r.roundsW}/{r.roundsL}</td>
                  <td className="vt-mono" style={{ ...statCell, color: diffColor(r.roundDiff) }}>{signed(r.roundDiff)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <PoolGames games={group.games} teamLogos={teamLogos} onOpenTeam={onOpenTeam} />
    </div>
  );
}

export function GroupStandings({ groups, teamLogos = {}, onOpenTeam, exportName = null, heading = "Phase de groupes" }) {
  const qualifiers = groups[0]?.qualifiers;
  return (
    <div style={{ marginBottom: 24 }}>
      {heading && <div className="vt-label" style={{ margin: "18px 0 8px" }}>{heading}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 460px), 1fr))", gap: 14, alignItems: "start" }}>
        {groups.map((g) => <GroupTable key={g.pool || "all"} group={g} teamLogos={teamLogos} onOpenTeam={onOpenTeam} exportName={exportName} />)}
      </div>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 8, display: "flex", gap: 14, flexWrap: "wrap" }}>
        <span><span style={{ display: "inline-block", width: 4, height: 11, background: "var(--green)", marginRight: 6, verticalAlign: "middle" }} />{qualifiers ? `Qualifiée (${qualifiers} premier${qualifiers > 1 ? "s" : ""} de chaque poule)` : "Qualifiée (joue la phase finale)"}</span>
        <span><span style={{ display: "inline-block", width: 4, height: 11, background: "var(--red)", marginRight: 6, verticalAlign: "middle" }} />Éliminée</span>
        <span>
          Classement aux points (victoire {GROUP_POINTS.win}, nul {GROUP_POINTS.draw}), puis face-à-face entre les équipes à égalité, puis différence de maps et de rounds.
          Un forfait sans map jouée compte 2-0.
        </span>
      </div>
    </div>
  );
}
