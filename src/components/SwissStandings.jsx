// Phase suisse : classement (barre verte / rouge selon les seuils, pastille par ronde) et vue par ronde.
import { getLogo } from "../domain/stats.js";
import { ExportButton } from "./ExportButton.jsx";
import { TeamNation } from "./TeamNation.jsx";
import { useNavigate } from "./context.jsx";

const signed = (v) => (v > 0 ? `+${v}` : String(v));
const diffColor = (v) => (v > 0 ? "var(--green)" : v < 0 ? "var(--red)" : "var(--text-dim)");
const RESULT = { W: ["V", "var(--green)"], L: ["D", "var(--red)"], D: ["N", "var(--gold)"] };
const sep = "1px solid var(--line)";
const pad = "clamp(6px, 1.6vw, 12px)";
const statCell = { padding: `10px ${pad}`, textAlign: "center", whiteSpace: "nowrap", borderLeft: sep };

const EXPORT_COLUMNS = [
  { label: "Rang", value: (r) => r.rank },
  { label: "Équipe", value: (r) => r.name },
  { label: "Pays / région", value: (r) => r.nation?.label || "" },
  { label: "Bilan", value: (r) => r.record },
  { label: "Victoires", value: (r) => r.wins },
  { label: "Nuls", value: (r) => r.draws },
  { label: "Défaites", value: (r) => r.losses },
  { label: "Buchholz", value: (r) => r.buchholz },
  { label: "Maps gagnées", value: (r) => r.mapsW },
  { label: "Maps perdues", value: (r) => r.mapsL },
  { label: "Rounds gagnés", value: (r) => r.roundsW },
  { label: "Rounds perdus", value: (r) => r.roundsL },
  { label: "Diff. rounds", value: (r) => r.roundDiff },
  { label: "Parcours", value: (r) => r.results.map((x) => `R${x.round} ${RESULT[x.result][0]} ${x.opponentName}`).join(" · ") },
  { label: "Statut", value: (r) => (r.status === "qualified" ? "Qualifiée" : r.status === "eliminated" ? "Éliminée" : "") },
];

function Logo({ teamLogos, name, size }) {
  const logo = getLogo(teamLogos, name);
  return logo ? <img src={logo} className="vt-logo" alt="" style={{ width: size, height: size, flexShrink: 0 }} />
    : <span style={{ width: size, height: size, flexShrink: 0, border: "1px dashed var(--line)", display: "inline-block" }} />;
}

function SwissTable({ swiss, teamLogos, onOpenTeam, exportName }) {
  const navigate = useNavigate();
  const hasDraws = swiss.rows.some((r) => r.draws);
  const roundCount = Math.max(...swiss.rows.map((r) => r.results.length), 0);
  const th = (label, title, extra = {}) => <th className="vt-th" title={title} style={{ ...statCell, width: 1, ...extra }}>{label}</th>;
  return (
    <div className="vt-panel vt-cut-sm" style={{ overflow: "hidden", marginBottom: 16 }}>
      <div className="vt-scroll" style={{ overflowX: "auto" }}>
        <table aria-label="Classement de la phase suisse" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: sep, background: "var(--panel-raised)" }}>
              <th style={{ padding: `10px ${pad}`, textAlign: "left", position: "sticky", left: 0, zIndex: 1, background: "var(--panel-raised)" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                  <span className="vt-display" style={{ fontWeight: 700, fontSize: 15, textTransform: "uppercase" }}>Classement</span>
                  {exportName && <ExportButton name={`${exportName} phase suisse`} columns={EXPORT_COLUMNS} rows={swiss.rows} label="" style={{ padding: "3px 6px" }} />}
                </span>
              </th>
              {th("Rec", hasDraws ? "Bilan : victoires – nuls – défaites" : "Bilan : victoires – défaites")}
              {th("Map", "Maps gagnées / perdues")}
              {th("Rnd", "Rounds gagnés / perdus")}
              {th("Δ", "Différence de rounds")}
              {th("BH", "Buchholz : somme des bilans (victoires − défaites) des adversaires rencontrés")}
              {roundCount > 0 && th("Parcours", "Résultat de chaque ronde", { textAlign: "left" })}
            </tr>
          </thead>
          <tbody>
            {swiss.rows.map((r) => {
              const color = r.status === "qualified" ? "var(--green)" : r.status === "eliminated" ? "var(--red)" : null;
              return (
                <tr key={r.teamId} title={r.status === "qualified" ? `Qualifiée (${swiss.wins} victoires)` : r.status === "eliminated" ? "Éliminée" : undefined} style={{ borderBottom: sep }}>
                  <td style={{ padding: `8px ${pad}`, minWidth: 150, maxWidth: "45vw", position: "sticky", left: 0, zIndex: 1, background: "var(--panel)", boxShadow: color ? `inset 4px 0 0 ${color}` : undefined }}>
                    <span style={{ display: "flex", alignItems: "center", gap: pad, minWidth: 0, paddingLeft: 4 }}>
                      <span className="vt-mono" style={{ color: "var(--text-dim)", width: 18, textAlign: "right", flexShrink: 0 }}>{r.rank}</span>
                      <Logo teamLogos={teamLogos} name={r.name} size={26} />
                      <span style={{ minWidth: 0, overflow: "hidden" }}>
                        {onOpenTeam ? (
                          <button type="button" className="vt-link" onClick={() => onOpenTeam(r.teamId)}
                            style={{ display: "block", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 700, fontSize: 14, textAlign: "left", color: "var(--steel)" }}>{r.name}</button>
                        ) : <span style={{ fontWeight: 700, fontSize: 14 }}>{r.name}</span>}
                        <TeamNation nation={r.nation} />
                      </span>
                    </span>
                  </td>
                  <td className="vt-mono" style={{ ...statCell, fontWeight: 700 }}>{r.wins}–{hasDraws ? `${r.draws}–` : ""}{r.losses}</td>
                  <td className="vt-mono" style={statCell}>{r.mapsW}/{r.mapsL}</td>
                  <td className="vt-mono" style={statCell}>{r.roundsW}/{r.roundsL}</td>
                  <td className="vt-mono" style={{ ...statCell, color: diffColor(r.roundDiff) }}>{signed(r.roundDiff)}</td>
                  <td className="vt-mono" style={{ ...statCell, color: "var(--text-dim)" }}>{signed(r.buchholz)}</td>
                  {roundCount > 0 && (
                    <td style={{ ...statCell, textAlign: "left" }}>
                      <span style={{ display: "inline-flex", gap: 4 }}>
                        {r.results.map((x) => {
                          const [letter, c] = RESULT[x.result];
                          return (
                            <button key={x.matchId} type="button" onClick={() => navigate({ name: "match", id: x.matchId })}
                              title={`Ronde ${x.round} : ${letter === "V" ? "victoire" : letter === "D" ? "défaite" : "nul"} contre ${x.opponentName}`}
                              aria-label={`Ronde ${x.round}, ${letter === "V" ? "victoire" : letter === "D" ? "défaite" : "nul"} contre ${x.opponentName}`}
                              style={{ display: "inline-flex", alignItems: "center", gap: 3, padding: "2px 4px", background: "var(--panel-raised)", border: `1px solid ${c}`, cursor: "pointer" }}>
                              <Logo teamLogos={teamLogos} name={x.opponentName} size={14} />
                              <span className="vt-mono" style={{ color: c, fontSize: 11, fontWeight: 700 }}>{letter}</span>
                            </button>
                          );
                        })}
                      </span>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SwissRounds({ swiss, teamLogos }) {
  const navigate = useNavigate();
  const side = (id, name, score, won, lost) => (
    <span style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 8px", background: won ? "rgba(74,222,128,0.12)" : undefined, opacity: lost ? 0.6 : 1 }}>
      <Logo teamLogos={teamLogos} name={name} size={16} />
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: won ? 700 : 500 }}>{name}</span>
      <span className="vt-mono" style={{ fontWeight: 700, color: won ? "var(--green)" : "var(--text-dim)" }}>{score}</span>
    </span>
  );
  return (
    <div>
      <div className="vt-label" style={{ marginBottom: 8 }}>Par ronde (la plus récente d'abord)</div>
      <div className="vt-scroll" style={{ display: "flex", gap: 14, overflowX: "auto", paddingBottom: 6 }}>
        {[...swiss.rounds].reverse().map((round) => (
          <div key={round.round} style={{ flex: "0 0 210px" }}>
            <div className="vt-display" style={{ fontWeight: 700, fontSize: 14, textTransform: "uppercase", marginBottom: 8 }}>Ronde {round.round}</div>
            {round.buckets.map((bucket) => (
              <div key={bucket.record} style={{ marginBottom: 12 }}>
                <div className="vt-label" style={{ color: "var(--text-dim)", marginBottom: 5 }}>Bilan {bucket.record}</div>
                {bucket.matches.map((mm) => (
                  <button key={mm.matchId} type="button" className="vt-row" onClick={() => navigate({ name: "match", id: mm.matchId })}
                    title={`${mm.aName} – ${mm.bName} : voir le match`}
                    style={{ display: "block", width: "100%", textAlign: "left", padding: 0, marginBottom: 6, background: "var(--panel)", border: sep, cursor: "pointer", fontSize: 13, color: "var(--text)" }}>
                    {side(mm.a, mm.aName, mm.scoreA, mm.winnerId === mm.a, mm.winnerId === mm.b)}
                    <span style={{ display: "block", borderTop: sep }} />
                    {side(mm.b, mm.bName, mm.scoreB, mm.winnerId === mm.b, mm.winnerId === mm.a)}
                  </button>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function SwissStandings({ swiss, teamLogos = {}, onOpenTeam, exportName = null }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <SwissTable swiss={swiss} teamLogos={teamLogos} onOpenTeam={onOpenTeam} exportName={exportName} />
      <SwissRounds swiss={swiss} teamLogos={teamLogos} />
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 8, display: "flex", gap: 14, flexWrap: "wrap" }}>
        <span><span style={{ display: "inline-block", width: 4, height: 11, background: "var(--green)", marginRight: 6, verticalAlign: "middle" }} />Qualifiée ({swiss.wins} victoire{swiss.wins > 1 ? "s" : ""})</span>
        <span><span style={{ display: "inline-block", width: 4, height: 11, background: "var(--red)", marginRight: 6, verticalAlign: "middle" }} />Éliminée ({swiss.losses} défaite{swiss.losses > 1 ? "s" : ""})</span>
        <span>Classement au bilan, puis Buchholz (BH), différence de maps et de rounds. La ronde est lue dans l'étiquette (« Suisse — Ronde 3 »), sinon déduite de l'ordre des matchs.</span>
      </div>
    </div>
  );
}
