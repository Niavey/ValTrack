// Page Records.
import { useMemo } from "react";
import { Flame } from "lucide-react";
import { computeMvpMjCounts, collectMatchRecords, collectMatchDurationRecords } from "../domain/records.js";
import { filterTournamentScope, eligiblePlayerIdsForFilters, trimTournamentStatsForFilters } from "../domain/filters.js";
import { MatchLink, InfoTip, DataFiltersPanel, RecordsSection } from "../components/common.jsx";

function MatchDurationCard({ title, entries }) {
  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
      <div className="vt-section" style={{ marginBottom: 10 }}>{title}</div>
      {entries.length === 0 ? (
        <div style={{ color: "var(--text-dim)", fontSize: 13 }}>Aucun match {title} enregistré.</div>
      ) : (() => {
        const longest = [...entries].sort((a, b) => b.totalRounds - a.totalRounds)[0];
        const shortest = [...entries].sort((a, b) => a.totalRounds - b.totalRounds)[0];
        const showShortest = shortest !== longest;
        return (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Flame size={14} color="#E8B95E" />
              <span className="vt-display" style={{ fontWeight: 700, fontSize: 14 }}>Plus long</span>
              <span className="vt-mono" style={{ color: "var(--gold)", fontWeight: 700, marginLeft: "auto" }}>{longest.totalRounds} rounds</span>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-dim)", marginLeft: 22, marginBottom: showShortest ? 10 : 0 }}>
              {longest.tournamentName} · <MatchLink id={longest.matchId}>{longest.matchLabel}</MatchLink> — {longest.teamAName} vs {longest.teamBName}
            </div>
            {showShortest && (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 14 }} />
                  <span className="vt-display" style={{ fontWeight: 600, fontSize: 14, color: "var(--text-dim)" }}>Plus court</span>
                  <span className="vt-mono" style={{ color: "var(--text-dim)", marginLeft: "auto" }}>{shortest.totalRounds} rounds</span>
                </div>
                <div style={{ fontSize: 11, color: "var(--text-dim)", marginLeft: 22 }}>
                  {shortest.tournamentName} · <MatchLink id={shortest.matchId}>{shortest.matchLabel}</MatchLink> — {shortest.teamAName} vs {shortest.teamBName}
                </div>
              </>
            )}
          </>
        );
      })()}
    </div>
  );
}
function RankedCountList({ title, rows, countKey, unit }) {
  return (
    <div className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
      <div className="vt-section" style={{ marginBottom: 10 }}>{title}</div>
      {rows.length === 0 ? (
        <div style={{ color: "var(--text-dim)", fontSize: 13 }}>Aucune donnée pour l'instant.</div>
      ) : rows.map((p, i) => (
        <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0", borderBottom: i < rows.length - 1 ? "1px solid var(--line)" : "none" }}>
          <span className="vt-display" style={{ fontSize: 13 }}>{i + 1}. {p.name}</span>
          <span className="vt-mono" style={{ fontSize: 13, color: "var(--gold)" }}>{p[countKey]} {unit}</span>
        </div>
      ))}
    </div>
  );
}
export function RecordsView({ tournaments, players, organizations = [], filters, onFiltersChange }) {
  const scopedTournaments = useMemo(() => filterTournamentScope(tournaments, filters, false), [tournaments, filters]);
  const eligibleIds = useMemo(() => eligiblePlayerIdsForFilters(scopedTournaments, filters), [scopedTournaments, filters]);
  const recordTournaments = useMemo(() => trimTournamentStatsForFilters(scopedTournaments, filters, eligibleIds), [scopedTournaments, filters, eligibleIds]);
  const { BO3, BO5 } = useMemo(() => collectMatchRecords(recordTournaments, players), [recordTournaments, players]);
  const durations = useMemo(() => collectMatchDurationRecords(scopedTournaments), [scopedTournaments]);
  const mvpMjCounts = useMemo(() => computeMvpMjCounts(scopedTournaments), [scopedTournaments]);

  const topMvp = players.filter((p) => eligibleIds.has(p.id) && (mvpMjCounts[p.id]?.mvp || 0) > 0)
    .sort((a, b) => (mvpMjCounts[b.id]?.mvp || 0) - (mvpMjCounts[a.id]?.mvp || 0)).slice(0, 10)
    .map((p) => ({ id: p.id, name: p.name, mvp: mvpMjCounts[p.id]?.mvp || 0 }));
  const topMj = players.filter((p) => eligibleIds.has(p.id) && (mvpMjCounts[p.id]?.mj || 0) > 0)
    .sort((a, b) => (mvpMjCounts[b.id]?.mj || 0) - (mvpMjCounts[a.id]?.mj || 0)).slice(0, 10)
    .map((p) => ({ id: p.id, name: p.name, mj: mvpMjCounts[p.id]?.mj || 0 }));

  return (
    <div>
      <DataFiltersPanel filters={filters} onChange={onFiltersChange} tournaments={tournaments} organizations={organizations} />
      <InfoTip label="Comment sont choisis les records ?" style={{ marginBottom: 20 }}>
        Meilleure et plus faible performance d'un joueur sur un seul match, tous tournois confondus.
        Le format (BO3/BO5) est déterminé par le nombre de maps gagnées par l'équipe qui l'emporte.
      </InfoTip>
      <RecordsSection title="BO3" entries={BO3} />
      <RecordsSection title="BO5" entries={BO5} />

      <div className="vt-section" style={{ marginBottom: 10 }}>Durée des matchs</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10, marginBottom: 28 }}>
        <MatchDurationCard title="BO3" entries={durations.BO3} />
        <MatchDurationCard title="BO5" entries={durations.BO5} />
      </div>

      <div className="vt-section" style={{ marginBottom: 4 }}>MVP & MJ</div>
      <InfoTip label="Qui est MVP / MJ ?" style={{ marginBottom: 10 }}>
        Sur chaque match, le meilleur rating toutes équipes confondues est le MVP ; le meilleur
        rating de l'équipe adverse au MVP est nommé MJ. Égalité de rating : KDA, puis ACS, puis
        KD diff, puis FK diff. Il faut un rating saisi pour au moins 8 joueurs sur 10, sinon le
        match n'a pas de MVP (indéterminé). Comptés sur tous les matchs enregistrés, ajoutés aux
        statistiques carrière ou non.
      </InfoTip>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10 }}>
        <RankedCountList title="Plus de MVP" rows={topMvp} countKey="mvp" unit="MVP" />
        <RankedCountList title="Plus de MJ" rows={topMj} countKey="mj" unit="MJ" />
      </div>
    </div>
  );
}
