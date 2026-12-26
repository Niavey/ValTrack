// Affichage des groupes GSL (mini double élimination à 4) et du gauntlet (échelle)
// dans l'onglet Phases d'un tournoi.
import { Crown } from "lucide-react";
import { getLogo } from "../domain/stats.js";
import { MatchBox } from "./Bracket.jsx";
import { TeamNation } from "./TeamNation.jsx";

const sep = "1px solid var(--line)";
const signed = (v) => (v > 0 ? `+${v}` : String(v));
const diffColor = (v) => (v > 0 ? "var(--green)" : v < 0 ? "var(--red)" : "var(--text-dim)");
const STATUS_COLOR = { qualified: "var(--green)", eliminated: "var(--red)" };

// case de match (format de l'arbre) : équipes, score, vainqueur
const toBox = (b) => ({
  matchId: b.matchId, label: b.label, date: "",
  teamA: { ...b.a, winner: !!b.winnerId && b.winnerId === b.a.id },
  teamB: { ...b.b, winner: !!b.winnerId && b.winnerId === b.b.id },
  outcome: null,
});

function Slot({ title, box, teamLogos, onOpenTeam }) {
  return (
    <div style={{ width: 206 }}>
      <div className="vt-label" style={{ marginBottom: 6, fontSize: 10 }}>{title}</div>
      {box ? <MatchBox match={toBox(box)} teamLogos={teamLogos} onOpenTeam={onOpenTeam} style={{ position: "relative" }} />
        : <div style={{ height: 61, border: "1px dashed var(--line)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "var(--text-dim)" }}>À jouer</div>}
    </div>
  );
}

function GslGroup({ group, teamLogos, onOpenTeam }) {
  const { slots } = group;
  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: 14, minWidth: 0 }}>
      <div className="vt-display" style={{ fontWeight: 700, fontSize: 16, textTransform: "uppercase", marginBottom: 10 }}>{group.title}</div>
      <div style={{ overflowX: "auto", marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 24, alignItems: "center", width: "max-content" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Slot title="Ouverture 1" box={slots.opening[0]} teamLogos={teamLogos} onOpenTeam={onOpenTeam} />
            <Slot title="Ouverture 2" box={slots.opening[1]} teamLogos={teamLogos} onOpenTeam={onOpenTeam} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Slot title="Match des gagnants → 1er" box={slots.winners} teamLogos={teamLogos} onOpenTeam={onOpenTeam} />
            <Slot title="Match d'élimination → 4e" box={slots.elimination} teamLogos={teamLogos} onOpenTeam={onOpenTeam} />
          </div>
          <Slot title="Match décisif → 2e / 3e" box={slots.decider} teamLogos={teamLogos} onOpenTeam={onOpenTeam} />
        </div>
      </div>
      {slots.extra.length > 0 && (
        <div style={{ fontSize: 11, color: "var(--gold)", marginBottom: 8 }}>
          {slots.extra.length} match{slots.extra.length > 1 ? "s" : ""} en trop dans ce groupe (un groupe GSL en compte 5) : vérifie leur étiquette.
        </div>
      )}
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr className="vt-label" style={{ borderBottom: sep }}>
            <th style={{ textAlign: "left", padding: "6px 8px" }}>#</th>
            <th style={{ textAlign: "left", padding: "6px 8px", width: "100%" }}>Équipe</th>
            <th title="Victoires–défaites" style={{ padding: "6px 8px" }}>Rec</th>
            <th title="Différence de maps" style={{ padding: "6px 8px" }}>Map</th>
            <th title="Différence de rounds" style={{ padding: "6px 8px" }}>Δ</th>
          </tr>
        </thead>
        <tbody>
          {group.rows.map((r) => {
            const logo = getLogo(teamLogos, r.name);
            return (
              <tr key={r.teamId} style={{ borderBottom: sep }} title={r.status === "qualified" ? "Qualifiée pour la phase suivante" : r.status === "eliminated" ? "Éliminée" : undefined}>
                <td className="vt-mono" style={{ padding: "7px 8px", fontWeight: 700, boxShadow: STATUS_COLOR[r.status] ? `inset 4px 0 0 ${STATUS_COLOR[r.status]}` : undefined }}>
                  <span style={{ paddingLeft: 4 }}>{r.rank ?? "–"}</span>
                </td>
                <td style={{ padding: "7px 8px", maxWidth: 0 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    {logo ? <img src={logo} className="vt-logo" alt="" style={{ width: 22, height: 22, flexShrink: 0 }} /> : <span style={{ width: 22, height: 22, flexShrink: 0, border: "1px dashed var(--line)" }} />}
                    <span style={{ minWidth: 0, overflow: "hidden" }}>
                      {onOpenTeam ? (
                        <button type="button" className="vt-link" onClick={() => onOpenTeam(r.teamId)}
                          style={{ display: "block", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 700, textAlign: "left", color: "var(--steel)" }}>{r.name}</button>
                      ) : <span style={{ fontWeight: 700 }}>{r.name}</span>}
                      <TeamNation nation={r.nation} />
                    </span>
                  </span>
                </td>
                <td className="vt-mono" style={{ padding: "7px 8px", textAlign: "center", fontWeight: 700, whiteSpace: "nowrap" }}>{r.wins}–{r.losses}</td>
                <td className="vt-mono" style={{ padding: "7px 8px", textAlign: "center", whiteSpace: "nowrap", color: diffColor(r.mapDiff) }}>{signed(r.mapDiff)}</td>
                <td className="vt-mono" style={{ padding: "7px 8px", textAlign: "center", whiteSpace: "nowrap", color: diffColor(r.roundDiff) }}>{signed(r.roundDiff)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function GslGroups({ groups, teamLogos = {}, onOpenTeam }) {
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 520px), 1fr))", gap: 14, marginBottom: 10 }}>
        {groups.map((g) => <GslGroup key={g.pool || "-"} group={g} teamLogos={teamLogos} onOpenTeam={onOpenTeam} />)}
      </div>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 24 }}>
        Groupe GSL : 2 matchs d'ouverture, puis le match des gagnants (le vainqueur finit 1er) et le match d'élimination (le perdant finit 4e),
        puis le match décisif entre le perdant des gagnants et le vainqueur de l'élimination (2e et 3e).
      </div>
    </>
  );
}

export function Gauntlet({ gauntlet, teamLogos = {}, onOpenTeam }) {
  const { steps, champion } = gauntlet;
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ overflowX: "auto" }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 18, width: "max-content", paddingBottom: 6 }}>
          {steps.map((s, i) => (
            <div key={s.matchId} style={{ marginBottom: i * 22 }}>
              <div className="vt-label" style={{ marginBottom: 6, fontSize: 10 }}>Match {s.step}</div>
              <MatchBox match={toBox(s)} teamLogos={teamLogos} onOpenTeam={onOpenTeam} style={{ position: "relative" }} />
            </div>
          ))}
          {champion && (
            <div style={{ marginBottom: steps.length * 22, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, width: 140 }}>
              <Crown size={20} color="var(--gold)" />
              {getLogo(teamLogos, champion.name) && <img src={getLogo(teamLogos, champion.name)} className="vt-logo" alt="" style={{ width: 30, height: 30 }} />}
              <div className="vt-display" style={{ fontSize: 16, fontWeight: 700, color: "var(--gold)", textTransform: "uppercase", textAlign: "center" }}>{champion.name}</div>
              <div className="vt-label">Vainqueur</div>
            </div>
          )}
        </div>
      </div>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 8 }}>
        Gauntlet : le vainqueur de chaque match affronte l'équipe suivante, mieux classée ; le vainqueur du dernier match remporte la phase.
      </div>
    </div>
  );
}
