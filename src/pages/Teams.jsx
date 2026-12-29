// Page Équipes (classement Elo des équipes).
import { useMemo } from "react";
import { X, Shield } from "lucide-react";
import { computeTeamElo } from "../domain/elo.js";
import { getLogo } from "../domain/stats.js";
import { useCanEdit, usePageState } from "../components/context.jsx";
import { nationOfPlayers, nationFilterOptions, matchesNation } from "../domain/teamNation.js";
import { TeamNation } from "../components/TeamNation.jsx";
import { InfoTip } from "../components/common.jsx";
import { eloBarPercent } from "../components/format.js";

export function TeamsLeaderboard({ tournaments, players = [], organizations = [], teamLogos, hiddenTeams, onToggleHidden, onOpenTeam }) {
  const canEdit = useCanEdit();
  const ranking = useMemo(() => computeTeamElo(tournaments, undefined, organizations, players), [tournaments, organizations, players]);
  const playerNames = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  // pays ou région de chaque équipe d'après son roster actuel (5 joueurs principaux)
  const nations = useMemo(() => {
    const byId = new Map(players.map((p) => [p.id, p]));
    return new Map(ranking.map((t) => [t.key, nationOfPlayers(t.roster.map((r) => r.id), byId)]));
  }, [ranking, players]);
  const hiddenSet = new Set(hiddenTeams);
  const ranked = ranking.filter((t) => !hiddenSet.has(t.name.trim().toLowerCase()));
  const options = useMemo(() => nationFilterOptions(ranked.map((t) => nations.get(t.key))), [ranked, nations]); // eslint-disable-line react-hooks/exhaustive-deps
  const showFilter = options.regions.length + options.countries.length > 1;
  // filtre retrouvé en revenant sur la page
  const [storedFilter, setFilter] = usePageState("teams-nation", "");
  const filter = [...options.regions, ...options.countries].some((o) => o.key === storedFilter) ? storedFilter : "";
  const visible = ranked.filter((t) => matchesNation(nations.get(t.key), filter));
  // barre d'Elo relative à tout le classement (le filtre ne change pas l'échelle)
  const eloMin = Math.min(...ranked.map((t) => t.elo));
  const eloMax = Math.max(...ranked.map((t) => t.elo));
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
      {showFilter && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <select className="vt-select" aria-label="Pays ou région" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 280 }}>
            <option value="">Tous les pays et régions</option>
            {options.regions.length > 0 && <optgroup label="Régions">{options.regions.map((o) => <option key={o.key} value={o.key}>{o.label} ({o.count})</option>)}</optgroup>}
            {options.countries.length > 0 && <optgroup label="Pays">{options.countries.map((o) => <option key={o.key} value={o.key}>{o.label} ({o.count})</option>)}</optgroup>}
          </select>
          {filter && <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{visible.length} équipe{visible.length > 1 ? "s" : ""} · rang dans le classement complet</span>}
        </div>
      )}
      <div className="vt-panel vt-cut" style={{ padding: 4, marginBottom: hidden.length > 0 ? 16 : 0 }}>
        {visible.length === 0 && <div style={{ padding: 16, color: "var(--text-dim)", fontSize: 14 }}>Aucune équipe pour ce pays ou cette région.</div>}
        {visible.map((team, i) => {
          // rang dans le classement complet, même filtré
          const rank = ranked.indexOf(team) + 1;
          const medal = rank === 1 ? "vt-medal-1" : rank === 2 ? "vt-medal-2" : rank === 3 ? "vt-medal-3" : "";
          const logo = getLogo(teamLogos, team.name);
          const pct = eloBarPercent(team.elo, eloMin, eloMax);
          const last = team.history[team.history.length - 1];
          const nation = nations.get(team.key);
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
                <TeamNation nation={nation} />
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
          <div className="vt-section" style={{ marginBottom: 8 }}>Équipes retirées ({hidden.length})</div>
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
