// Page Qualité des données (centre de correction).
import { useMemo } from "react";
import { Pencil } from "lucide-react";
import { computeDataQuality, ISSUE_LABELS, COHERENCE_LABELS, matchesToFix } from "../domain/dataQuality.js";
import { useCanEdit, useNavigate, usePageState } from "../components/context.jsx";
import { BackButton, MatchLink } from "../components/common.jsx";
import { averageCoverage, coverageColor } from "../components/format.js";

// ---------- qualité des données ----------
export function DataQualityView({ tournaments, tournamentId = "", onSelectTournament, onBack, onFix }) {
  const selected = tournaments.find((t) => t.id === tournamentId) || null;
  const scope = useMemo(() => (selected ? [selected] : tournaments), [selected, tournaments]);
  const q = useMemo(() => computeDataQuality(scope), [scope]);
  // complétude de chaque tournoi : moyenne des taux de couverture, et matchs à reprendre
  const perTournament = useMemo(() => tournaments.filter((t) => t.matches.length).map((t) => {
    const tq = computeDataQuality([t]);
    return { id: t.id, name: t.name, date: t.date, matches: t.matches.length, value: averageCoverage(tq), toFix: new Set(tq.issues.map((i) => i.matchId)).size };
  }).sort((a, b) => (a.value ?? -1) - (b.value ?? -1) || b.toFix - a.toFix), [tournaments]);
  const [openKind, setOpenKind] = usePageState("quality-open", null);
  const navigate = useNavigate();
  const canEdit = useCanEdit();
  // matchs du tournoi choisi à reprendre, dans l'ordre du tournoi, avec tous leurs problèmes
  const toFix = useMemo(() => matchesToFix(selected), [selected]);
  const groupsOf = (labels) => Object.entries(labels)
    .map(([kind, label]) => ({ kind, label, items: q.issues.filter((i) => i.kind === kind) }))
    .filter((g) => g.items.length);
  const coherence = groupsOf(COHERENCE_LABELS);
  const groups = groupsOf(ISSUE_LABELS);
  const colorOf = (v) => (v === null ? "var(--text-dim)" : v >= 0.9 ? "var(--green)" : v >= 0.6 ? "var(--gold)" : "var(--red)");
  const issueGroup = (g, color) => (
    <div key={g.kind} className="vt-panel vt-cut-sm" style={{ marginBottom: 8 }}>
      <button type="button" onClick={() => setOpenKind(openKind === g.kind ? null : g.kind)} aria-expanded={openKind === g.kind}
        style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", background: "none", border: "none", color: "var(--text)", cursor: "pointer", fontSize: 14 }}>
        <span>{g.label}</span>
        <span className="vt-mono" style={{ fontWeight: 700, color }}>{g.items.length}{openKind === g.kind ? " ▴" : " ▾"}</span>
      </button>
      {openKind === g.kind && (
        <div style={{ borderTop: "1px solid var(--line)", padding: "4px 14px 10px" }}>
          {g.items.map((i) => (
            <div key={i.kind + i.matchId} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--line)", fontSize: 13, flexWrap: "wrap" }}>
              <span><MatchLink id={i.matchId}>{i.teams} · {i.label}</MatchLink> <span style={{ color: "var(--text-dim)" }}>— {i.tournamentName}{i.date ? ` (${i.date})` : ""}</span></span>
              <span style={{ color: "var(--text-dim)" }}>{i.detail}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <div>
      <BackButton fallbackLabel="Tournois" onFallback={onBack} style={{ marginBottom: 16 }} />
      <h1 className="vt-display" style={{ fontSize: 28, fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Qualité des données</h1>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", margin: "10px 0" }}>
        <label className="vt-label" htmlFor="vt-quality-scope">Tournoi</label>
        <select id="vt-quality-scope" className="vt-input" style={{ maxWidth: 320 }} value={selected?.id || ""} onChange={(e) => { setOpenKind(null); onSelectTournament(e.target.value); }}>
          <option value="">Tous les tournois</option>
          {tournaments.filter((t) => t.matches.length).map((t) => <option key={t.id} value={t.id}>{t.name}{t.date ? ` (${t.date})` : ""}</option>)}
        </select>
        {selected && <button className="vt-btn vt-cut-sm" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => navigate({ name: "tournament", id: selected.id })}>Ouvrir le tournoi</button>}
      </div>
      <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 18 }}>
        {q.totals.matches} matchs · {q.totals.maps} maps jouées · {q.totals.aligned} joueurs alignés. Plus les matchs sont complets
        et cohérents, plus l'Elo, les rôles, les agents, l'IGL et les records sont fiables.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 10, marginBottom: 24 }}>
        {q.coverage.map((c) => (
          <div key={c.key} className="vt-panel vt-cut-sm" style={{ padding: 14 }}>
            <div className="vt-label" style={{ marginBottom: 6 }}>{c.label}</div>
            <div className="vt-mono vt-display" style={{ fontSize: 26, fontWeight: 700, color: colorOf(c.value) }}>{c.value === null ? "—" : `${Math.round(c.value * 100)} %`}</div>
            <div style={{ height: 4, background: "var(--panel-raised)", margin: "6px 0" }}><div style={{ height: "100%", width: `${Math.round((c.value || 0) * 100)}%`, background: colorOf(c.value) }} /></div>
            <div style={{ fontSize: 11, color: "var(--text-dim)" }}>{c.count}</div>
          </div>
        ))}
      </div>
      {!selected && perTournament.length > 1 && (<>
        <div className="vt-section" style={{ marginBottom: 8 }}>Par tournoi</div>
        <div className="vt-panel vt-cut-sm" style={{ marginBottom: 24 }}>
          {perTournament.map((t, i) => (
            <button key={t.id} type="button" className="vt-row" onClick={() => onSelectTournament(t.id)}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", background: "none", border: "none", borderBottom: i < perTournament.length - 1 ? "1px solid var(--line)" : "none", color: "var(--text)", cursor: "pointer", textAlign: "left", fontSize: 14 }}>
              <span style={{ flex: 1, minWidth: 0 }}>{t.name} <span style={{ color: "var(--text-dim)", fontSize: 12 }}>{t.date}</span></span>
              <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{t.toFix ? `${t.toFix}/${t.matches} à reprendre` : "complet"}</span>
              <span style={{ width: 70, height: 4, background: "var(--panel-raised)", flexShrink: 0 }}><span style={{ display: "block", height: "100%", width: `${Math.round((t.value || 0) * 100)}%`, background: coverageColor(t.value) }} /></span>
              <span className="vt-mono" style={{ width: 48, textAlign: "right", fontWeight: 700, color: coverageColor(t.value) }}>{t.value === null ? "—" : `${Math.round(t.value * 100)} %`}</span>
            </button>
          ))}
        </div>
      </>)}
      {selected && (<>
        <div className="vt-section" style={{ marginBottom: 8 }}>Matchs à reprendre ({toFix.length})</div>
        {toFix.length === 0 ? (
          <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--green)", fontSize: 14, marginBottom: 20 }}>Tous les matchs de ce tournoi sont complets et cohérents.</div>
        ) : (
          <div className="vt-panel vt-cut-sm" style={{ marginBottom: 24 }}>
            {toFix.map((m, i) => (
              <div key={m.matchId} style={{ padding: "10px 14px", borderBottom: i < toFix.length - 1 ? "1px solid var(--line)" : "none" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, marginBottom: 4 }}>
                  <span style={{ flex: 1, minWidth: 0 }}><span className="vt-mono" style={{ color: "var(--text-dim)", marginRight: 6 }}>{i + 1}.</span><MatchLink id={m.matchId}>{m.teams} · {m.label}</MatchLink></span>
                  {canEdit && onFix && <button className="vt-btn vt-cut-sm" style={{ padding: "4px 10px", fontSize: 12, flexShrink: 0 }} onClick={() => onFix(selected.id, m.matchId)}><Pencil size={12} /> Corriger</button>}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {m.problems.map((pb, k) => (
                    <span key={k} title={pb.label} style={{ fontSize: 11, padding: "2px 7px", border: `1px solid ${pb.coherence ? "var(--red)" : "var(--gold)"}`, color: pb.coherence ? "var(--red)" : "var(--gold)" }}>{pb.detail ? pb.detail.charAt(0).toUpperCase() + pb.detail.slice(1) : pb.label}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </>)}
      <div className="vt-section" style={{ marginBottom: 8 }}>Incohérences</div>
      {coherence.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--green)", fontSize: 14, marginBottom: 20 }}>Aucune incohérence détectée.</div>
      ) : <div style={{ marginBottom: 20 }}>{coherence.map((g) => issueGroup(g, "var(--red)"))}</div>}
      <div className="vt-section" style={{ marginBottom: 8 }}>À compléter</div>
      {groups.length === 0 ? (
        <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--green)", fontSize: 14 }}>Rien à compléter : toutes les données sont renseignées.</div>
      ) : groups.map((g) => issueGroup(g, "var(--gold)"))}
    </div>
  );
}
