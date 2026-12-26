// Page Équipes (classement Elo des équipes).
import { useMemo } from "react";
import { X, Shield } from "lucide-react";
import { computeTeamElo } from "../domain/elo.js";
import { getLogo } from "../domain/stats.js";
import { useCanEdit } from "../components/context.jsx";
import { InfoTip } from "../components/common.jsx";
import { eloBarPercent } from "../components/format.js";

export function TeamsLeaderboard({ tournaments, players = [], organizations = [], teamLogos, hiddenTeams, onToggleHidden, onOpenTeam }) {
  const canEdit = useCanEdit();
  const ranking = useMemo(() => computeTeamElo(tournaments, undefined, organizations, players), [tournaments, organizations, players]);
  const playerNames = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  const hiddenSet = new Set(hiddenTeams);
  const visible = ranking.filter((t) => !hiddenSet.has(t.name.trim().toLowerCase()));
  const eloMin = Math.min(...visible.map((t) => t.elo));
  const eloMax = Math.max(...visible.map((t) => t.elo));
  const hidden = ranking.filter((t) => hiddenSet.has(t.name.trim().toLowerCase()));

  if (ranking.length === 0) {
    return (
      <div className="vt-panel vt-cut" style={{ padding: 48, textAlign: "center", color: "var(--text-dim)" }}>
        <Shield size={28} style={{ marginBottom: 10, opacity: 0.6 }} />
        <div className="vt-display" style={{ fontSize: 20, color: "var(--text)", marginBottom: 6 }}>Aucune équipe classée pour l'instant</div>
        <div style={{ fontSize: 14 }}>Ajoute des matchs dans tes tournois pour faire vivre ce classement.</div>
      </div>
    );
  }

  return (
    <div>
      <InfoTip label="Comment fonctionne l'Elo ?" style={{ marginBottom: 16 }}>
        L'Elo appartient aux joueurs : celui d'une équipe est la moyenne de ses 5 joueurs principaux
        (ceux qui ont le plus joué lors de son dernier tournoi). Il suit donc le roster : un joueur
        qui change d'équipe emporte son Elo avec lui. Recalculé sur tous les matchs enregistrés,
        dans l'ordre chronologique ; battre un favori rapporte gros, un remplaçant gagne selon ses
        maps jouées, et gagner un tournoi donne un bonus à chaque joueur du roster vainqueur.
      </InfoTip>
      <div className="vt-panel vt-cut" style={{ padding: 4, marginBottom: hidden.length > 0 ? 16 : 0 }}>
        {visible.map((team, i) => {
          const rank = i + 1;
          const medal = rank === 1 ? "vt-medal-1" : rank === 2 ? "vt-medal-2" : rank === 3 ? "vt-medal-3" : "";
          const logo = getLogo(teamLogos, team.name);
          const pct = eloBarPercent(team.elo, eloMin, eloMax);
          const last = team.history[team.history.length - 1];
          return (
            <div
              key={team.key} className="vt-row"
              style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderBottom: i < visible.length - 1 ? "1px solid var(--line)" : "none", cursor: "pointer" }}
              onClick={() => onOpenTeam(team.key)}
            >
              <div className={"vt-display vt-mono " + medal} style={{ fontSize: 18, fontWeight: 700, width: 26, flexShrink: 0 }}>{rank}</div>
              {logo && <img src={logo} className="vt-logo" alt="" />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="vt-display" style={{ fontWeight: 600, fontSize: 15 }}>{team.name}</div>
                {team.roster.length > 0 && (
                  <div style={{ fontSize: 11, color: "var(--text-dim)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {team.roster.map((r) => playerNames.get(r.id) || "?").join(" · ")}
                  </div>
                )}
                <div style={{ height: 4, background: "var(--panel-raised)", marginTop: 5, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${pct}%`, background: "var(--red)" }} />
                </div>
              </div>
              {last && (
                <span className="vt-mono" style={{ fontSize: 12, fontWeight: 700, color: last.delta >= 0 ? "var(--green)" : "var(--red)", flexShrink: 0, minWidth: 42, textAlign: "right" }}>
                  {last.delta >= 0 ? "+" : ""}{Math.round(last.delta)}
                </span>
              )}
              <div className="vt-mono vt-display" style={{ fontWeight: 700, fontSize: 18, flexShrink: 0 }}>{Math.round(team.elo)}</div>
{canEdit && (              <button
                className="vt-btn vt-cut-sm" style={{ padding: "5px 8px", flexShrink: 0 }}
                title="Retirer du classement (org dissoute)"
                onClick={(e) => { e.stopPropagation(); onToggleHidden(team.name); }}
              >
                <X size={12} />
              </button>)}
            </div>
          );
        })}
      </div>

      {hidden.length > 0 && (
        <>
          <div className="vt-label" style={{ marginBottom: 8 }}>Équipes retirées ({hidden.length})</div>
          <div className="vt-panel vt-cut" style={{ padding: 4 }}>
            {hidden.map((team, i) => (
              <div key={team.key} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", opacity: 0.6, borderBottom: i < hidden.length - 1 ? "1px solid var(--line)" : "none" }}>
                <div style={{ flex: 1 }} className="vt-display">{team.name}</div>
                <div className="vt-mono">{Math.round(team.elo)}</div>
{canEdit && (                <button className="vt-btn vt-cut-sm" style={{ padding: "5px 9px", fontSize: 11 }} onClick={() => onToggleHidden(team.name)}>
                  Réintégrer
                </button>)}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
