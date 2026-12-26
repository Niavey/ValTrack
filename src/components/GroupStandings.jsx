// Tables de la phase de groupes d'un tournoi (une par poule).
import { getLogo } from "../domain/stats.js";
import { GROUP_POINTS } from "../domain/groups.js";
import { ExportButton } from "./ExportButton.jsx";

const signed = (v) => (v > 0 ? `+${v}` : String(v));
const diffColor = (v) => (v > 0 ? "var(--green)" : v < 0 ? "var(--red)" : "var(--text-dim)");

const EXPORT_COLUMNS = [
  { label: "Rang", value: (r) => r.rank },
  { label: "Équipe", value: (r) => r.name },
  { label: "Joués", value: (r) => r.played },
  { label: "Victoires", value: (r) => r.wins },
  { label: "Nuls", value: (r) => r.draws },
  { label: "Défaites", value: (r) => r.losses },
  { label: "Points", value: (r) => r.points },
  { label: "Maps gagnées", value: (r) => r.mapsW },
  { label: "Maps perdues", value: (r) => r.mapsL },
  { label: "Diff. maps", value: (r) => r.mapDiff },
  { label: "Diff. rounds", value: (r) => r.roundDiff },
  { label: "Éliminée", value: (r) => Boolean(r.eliminated) },
];

function GroupTable({ group, teamLogos, onOpenTeam, exportName }) {
  const th = (label, title, align = "right") => (
    <th className="vt-th" title={title} style={{ padding: "7px 8px", textAlign: align, whiteSpace: "nowrap" }}>{label}</th>
  );
  return (
    <div className="vt-panel vt-cut-sm">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "10px 12px 6px" }}>
        <span className="vt-display" style={{ fontWeight: 700, fontSize: 16, textTransform: "uppercase" }}>{group.title}</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{group.matches} match{group.matches > 1 ? "s" : ""}</span>
          {exportName && <ExportButton name={`${exportName} ${group.title}`} columns={EXPORT_COLUMNS} rows={group.rows} style={{ padding: "3px 8px", fontSize: 10 }} />}
        </span>
      </div>
      <div className="vt-scroll" style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 440 }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--line)" }}>
              {th("#", "Rang", "left")}
              {th("Équipe", "", "left")}
              {th("J", "Matchs joués")}
              {th("V-N-D", "Victoires, nuls, défaites")}
              {th("Pts", `Points (victoire ${GROUP_POINTS.win}, nul ${GROUP_POINTS.draw})`)}
              {th("Maps", "Maps gagnées – perdues")}
              {th("+/-", "Différence de maps")}
              {th("Rounds", "Différence de rounds")}
            </tr>
          </thead>
          <tbody>
            {group.rows.map((r) => {
              const logo = getLogo(teamLogos, r.name);
              return (
                <tr key={r.teamId} style={{ borderBottom: "1px solid var(--line)", opacity: r.eliminated ? 0.5 : 1 }}>
                  <td className="vt-mono" style={{ padding: "7px 8px", color: "var(--text-dim)" }}>{r.rank}</td>
                  <td style={{ padding: "7px 8px", maxWidth: 200 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      {logo ? <img src={logo} className="vt-logo" alt="" style={{ width: 18, height: 18 }} /> : <span style={{ width: 18 }} />}
                      {onOpenTeam ? (
                        <button type="button" className="vt-link" onClick={() => onOpenTeam(r.teamId)} style={{ fontWeight: 600, textAlign: "left" }}>{r.name}</button>
                      ) : <span style={{ fontWeight: 600 }}>{r.name}</span>}
                      {r.eliminated && <span className="vt-label" style={{ fontSize: 9 }}>éliminée</span>}
                    </span>
                  </td>
                  <td className="vt-mono" style={{ padding: "7px 8px", textAlign: "right" }}>{r.played}</td>
                  <td className="vt-mono" style={{ padding: "7px 8px", textAlign: "right", whiteSpace: "nowrap" }}>{r.wins}-{r.draws}-{r.losses}</td>
                  <td className="vt-mono" style={{ padding: "7px 8px", textAlign: "right", fontWeight: 700 }}>{r.points}</td>
                  <td className="vt-mono" style={{ padding: "7px 8px", textAlign: "right", whiteSpace: "nowrap" }}>{r.mapsW}-{r.mapsL}</td>
                  <td className="vt-mono" style={{ padding: "7px 8px", textAlign: "right", color: diffColor(r.mapDiff) }}>{signed(r.mapDiff)}</td>
                  <td className="vt-mono" style={{ padding: "7px 8px", textAlign: "right", color: diffColor(r.roundDiff) }}>{signed(r.roundDiff)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function GroupStandings({ groups, teamLogos = {}, onOpenTeam, exportName = null }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <div className="vt-label" style={{ marginBottom: 8 }}>Phase de groupes</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 480px), 1fr))", gap: 14 }}>
        {groups.map((g) => <GroupTable key={g.pool || "all"} group={g} teamLogos={teamLogos} onOpenTeam={onOpenTeam} exportName={exportName} />)}
      </div>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 8 }}>
        Classement aux points, puis à la différence de maps, de rounds, puis au face-à-face. Poules lues dans l'étiquette des matchs (« Poule A — J1 »…).
        Un forfait sans map jouée compte 2-0.
      </div>
    </div>
  );
}
