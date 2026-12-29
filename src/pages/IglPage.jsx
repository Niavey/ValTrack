// Page IGL : liste de tous les IGL et fiche de chacun (périodes, coéquipiers sous son appel).
import { useMemo } from "react";
import { Trophy } from "lucide-react";
import { collectIglLeaders, iglTeammates } from "../domain/iglPage.js";
import { playerIglPeriods } from "../domain/playerCareer.js";
import { usePeriod, usePageState, useNavigate } from "../components/context.jsx";
import { BackButton, InfoTip, CountryFlag } from "../components/common.jsx";
import DataTable from "../components/DataTable.jsx";
import { pct, signed, winColor, formatPeriod } from "../components/format.js";
import { currentTeam } from "../domain/stats.js";

const record = (r) => `${r.wins}-${r.draws ? `${r.draws}-` : ""}${r.losses}`;
// durée en jours entre deux dates AAAA-MM-JJ
const days = (a, b) => (a && b ? Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 86400000)) : null);
const durationText = (d) => (d === null ? "—" : d >= 365 ? `${(d / 365).toFixed(1).replace(".", ",")} an${d >= 730 ? "s" : ""}` : d >= 31 ? `${Math.round(d / 30.4)} mois` : `${d} j`);

const HOW = (
  <InfoTip label="Comment c'est calculé ?" style={{ marginBottom: 10 }}>
    L'IGL d'un match est celui coché dans le match, sinon l'IGL du tournoi de l'équipe (s'il a joué).
    Une période d'IGL réunit des matchs consécutifs où il mène la même organisation : elle s'arrête s'il joue
    un match sans mener ou change d'équipe. Un titre lui revient s'il a mené la majorité des matchs de son équipe
    dans le tournoi gagné. L'Elo est celui gagné ou perdu par l'équipe sur les matchs qu'il a menés.
  </InfoTip>
);

export function IglView({ tournaments, players }) {
  const navigate = useNavigate();
  const period = usePeriod(tournaments);
  const [minMatches, setMinMatches] = usePageState("igl-min", 5);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const leaders = useMemo(() => collectIglLeaders(tournaments, { matchIds: period.ids }), [tournaments, period.ids]);
  const rows = leaders.filter((l) => l.matches >= Math.max(0, Number(minMatches) || 0)).map((l) => {
    const p = byId.get(l.id);
    return { ...l, name: p?.name || "Joueur supprimé", nationality: p?.nationality, titleCount: l.titles.length, teamCount: l.teams.length, duration: days(l.first, l.last) };
  });
  return (
    <div>
      <div className="vt-panel vt-cut" style={{ padding: "18px 22px", marginBottom: 16 }}>
        <div className="vt-display" style={{ fontSize: 26, fontWeight: 700 }}>IGL</div>
        <div style={{ fontSize: 13, color: "var(--text-dim)" }}>Les in-game leaders : leurs résultats, leurs équipes successives et la durée de leurs périodes d'appel.</div>
      </div>
      {period.bar()}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
        <label style={{ fontSize: 13, color: "var(--text-dim)", display: "inline-flex", alignItems: "center", gap: 8 }}>
          Matchs menés minimum
          <input type="number" min="0" className="vt-input vt-mono" style={{ width: 80 }} value={minMatches} onChange={(e) => setMinMatches(e.target.value)} />
        </label>
        <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{rows.length} IGL sur {leaders.length}</span>
      </div>
      {HOW}
      <DataTable label="IGL" columnsId="igl" exportName="igl" rows={rows} rowKey={(r) => r.id} onRowClick={(r) => navigate({ name: "iglPlayer", id: r.id, ...(period.period !== "all" ? { period: period.period } : {}) })} minWidth={1000}
        initialSort={{ key: "matches", dir: "desc" }} empty="Aucun IGL renseigné sur cette période."
        columns={[
          { key: "name", label: "IGL", defaultDir: "asc", render: (r) => (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {r.nationality && <CountryFlag code={r.nationality} />}
              <span className="vt-display" style={{ fontWeight: 700, fontSize: 15 }}>{r.name}</span>
            </span>) },
          { key: "teams", label: "Équipes", align: "left", sortable: false, exportValue: (r) => r.teams.map((t) => t.name).join(" → "),
            render: (r) => <span style={{ fontSize: 12, color: "var(--text-dim)", whiteSpace: "normal" }}>{r.teams.map((t) => t.name).join(" → ")}</span> },
          { key: "matches", label: "Matchs", title: "Matchs menés" },
          { key: "maps", label: "Maps", title: "Maps menées" },
          { key: "record", label: "Bilan", value: (r) => r.wins, render: (r) => <span style={{ color: winColor(r.winRate) }}>{record(r)}</span>, exportValue: record },
          { key: "winRate", label: "Victoires", format: pct, exportPct: true, color: (r) => winColor(r.winRate) },
          { key: "eloDelta", label: "Elo équipe", title: "Elo gagné ou perdu par l'équipe sur ces matchs", format: signed, color: (r) => (r.eloDelta >= 0 ? "var(--green)" : "var(--red)") },
          { key: "periods", label: "Périodes", title: "Nombre de périodes d'IGL" },
          { key: "duration", label: "Durée", title: "Du premier au dernier match mené", format: durationText },
          { key: "titleCount", label: "Titres", render: (r) => (r.titleCount ? <span style={{ color: "var(--gold)", display: "inline-flex", alignItems: "center", gap: 4 }}><Trophy size={12} />{r.titleCount}</span> : "—") },
          { key: "rating", label: "Rating", title: "Son Rating sur les matchs menés", format: (v) => v.toFixed(2) },
        ]} />
    </div>
  );
}

export function IglDetail({ view, tournaments, players, onBack }) {
  const navigate = useNavigate();
  const period = usePeriod(tournaments, { playerId: view.id });
  const player = players.find((p) => p.id === view.id) || null;
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const leader = useMemo(() => collectIglLeaders(tournaments, { matchIds: period.ids }).find((l) => l.id === view.id) || null, [tournaments, period.ids, view.id]);
  const periods = useMemo(() => playerIglPeriods(view.id, tournaments, { matchIds: period.ids }), [view.id, tournaments, period.ids]);
  const mates = useMemo(() => iglTeammates(view.id, tournaments, { matchIds: period.ids }), [view.id, tournaments, period.ids]);
  const name = player?.name || "Joueur supprimé";
  const stat = (label, value, color) => (
    <div><div className="vt-label">{label}</div><div className="vt-mono" style={{ fontSize: 20, fontWeight: 700, color }}>{value}</div></div>
  );
  return (
    <div>
      <BackButton fallbackLabel="IGL" onFallback={onBack} style={{ marginBottom: 16 }} />
      <div className="vt-panel vt-cut" style={{ padding: "18px 22px", marginBottom: 16 }}>
        <div className="vt-label">IGL</div>
        <button type="button" className="vt-link vt-display" onClick={() => navigate({ name: "player", id: view.id })} style={{ fontSize: 30, fontWeight: 700, textTransform: "uppercase" }}>{name}</button>
        <div style={{ fontSize: 13, color: "var(--text-dim)", display: "flex", gap: 6, alignItems: "center" }}>
          {player?.nationality && <CountryFlag code={player.nationality} />}{player ? currentTeam(player) || "Sans équipe" : ""}
        </div>
        {leader && (
          <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginTop: 14 }}>
            {stat("Matchs menés", leader.matches)}
            {stat("Bilan", record(leader), winColor(leader.winRate))}
            {stat("Victoires", pct(leader.winRate), winColor(leader.winRate))}
            {stat("Elo équipe", signed(leader.eloDelta), leader.eloDelta >= 0 ? "var(--green)" : "var(--red)")}
            {stat("Périodes", leader.periods)}
            {stat("Durée", durationText(days(leader.first, leader.last)))}
            {stat("Titres", leader.titles.length, leader.titles.length ? "var(--gold)" : undefined)}
          </div>
        )}
      </div>
      {period.bar()}
      {!leader ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 14 }}>{name} n'a mené aucun match{period.ids ? " sur cette période" : ""}.</div>
      ) : (<>
        {leader.titles.length > 0 && (<>
          <div className="vt-section" style={{ marginBottom: 8 }}>Titres en tant qu'IGL</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 22 }}>
            {leader.titles.map((t) => (
              <button key={t.tournamentId} type="button" className="vt-trophy-pill" onClick={() => navigate({ name: "tournament", id: t.tournamentId })} style={{ cursor: "pointer", color: "var(--text)", font: "inherit", fontSize: 13 }}>
                <Trophy size={13} color="var(--gold)" /> {t.tournamentName}
              </button>
            ))}
          </div>
        </>)}

        <div className="vt-section" style={{ marginBottom: 8 }}>Périodes d'IGL</div>
        {HOW}
        <div style={{ marginBottom: 22 }}>
          <DataTable label="Périodes" rows={periods} rowKey={(r) => `${r.org}|${r.first}`} onRowClick={(r) => navigate({ name: "team", key: r.org })} minWidth={640}
            columns={[
              { key: "teamName", label: "Équipe", sortable: false, render: (r) => <span className="vt-display" style={{ fontWeight: 700, fontSize: 15 }}>{r.teamName}</span> },
              { key: "first", label: "Période", align: "left", sortable: false, render: (r) => <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{formatPeriod(r.first, r.last, false)}</span> },
              { key: "duration", label: "Durée", sortable: false, value: (r) => days(r.first, r.last), format: durationText },
              { key: "matches", label: "Matchs", sortable: false },
              { key: "record", label: "Bilan", sortable: false, render: (r) => <span style={{ color: winColor(r.wins + r.losses ? r.wins / (r.wins + r.losses) : null) }}>{record(r)}</span> },
              { key: "rating", label: "Rating", sortable: false, format: (v) => v.toFixed(2) },
            ]} />
        </div>

        <div className="vt-section" style={{ marginBottom: 4 }}>Coéquipiers sous son appel</div>
        <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 8 }}>Rating de chaque coéquipier sur les matchs que {name} a menés, comparé à ses autres matchs (sans lui comme IGL).</div>
        <DataTable label="Coéquipiers" columnsId="igl-coequipiers" rows={mates} rowKey={(r) => r.id} onRowClick={(r) => navigate({ name: "player", id: r.id })} minWidth={760}
          initialSort={{ key: "matches", dir: "desc" }} empty="Aucun coéquipier connu (compositions non saisies)."
          columns={[
            { key: "name", label: "Joueur", defaultDir: "asc", value: (r) => byId.get(r.id)?.name || "?", render: (r) => <span className="vt-display" style={{ fontWeight: 700, fontSize: 15 }}>{byId.get(r.id)?.name || "Joueur supprimé"}</span> },
            { key: "matches", label: "Matchs", title: "Matchs ensemble sous son appel" },
            { key: "record", label: "Bilan", value: (r) => r.wins, render: (r) => <span style={{ color: winColor(r.winRate) }}>{record(r)}</span>, exportValue: record },
            { key: "ratingUnder", label: "Rating sous lui", format: (v) => v.toFixed(2), strong: true },
            { key: "ratingWithout", label: "Rating sans lui", format: (v) => v.toFixed(2) },
            { key: "gap", label: "Écart", value: (r) => (r.ratingUnder !== null && r.ratingWithout !== null ? r.ratingUnder - r.ratingWithout : null),
              format: (v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}`, color: (r) => (r.ratingUnder !== null && r.ratingWithout !== null ? (r.ratingUnder >= r.ratingWithout ? "var(--green)" : "var(--red)") : undefined) },
            { key: "matchesWithout", label: "Matchs sans lui" },
          ]} />
      </>)}
    </div>
  );
}
