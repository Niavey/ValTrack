// Page d'accueil : tournoi du moment, derniers matchs, top Elo, joueurs en forme, records récents.
import { useMemo } from "react";
import { Trophy, Swords, Shield, Flame, TrendingUp, ChevronRight } from "lucide-react";
import { buildHome, HOME_CONFIG } from "../domain/home.js";
import { getLogo, round } from "../domain/stats.js";
import { useNavigate } from "../components/context.jsx";
import { StatCard, ResultMark } from "../components/common.jsx";
import { recordText, signed } from "../components/format.js";

const rowButton = { display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "9px 12px", background: "none", border: "none", borderBottom: "1px solid var(--line)", color: "inherit", textAlign: "left", cursor: "pointer", font: "inherit" };

function Panel({ icon, title, action, children, style }) {
  return (
    <section className="vt-panel vt-cut-sm" style={{ display: "flex", flexDirection: "column", minWidth: 0, ...style }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "12px 14px", borderBottom: "1px solid var(--line)" }}>
        <h2 className="vt-label" style={{ display: "flex", alignItems: "center", gap: 6, margin: 0 }}>{icon} {title}</h2>
        {action}
      </div>
      <div style={{ flex: 1 }}>{children}</div>
    </section>
  );
}

function Logo({ name, teamLogos, size = 20 }) {
  const logo = getLogo(teamLogos, name);
  return logo ? <img src={logo} className="vt-logo" alt="" style={{ width: size, height: size, flexShrink: 0 }} /> : null;
}

function LinkButton({ onClick, children }) {
  return <button type="button" className="vt-btn vt-cut-sm" style={{ padding: "4px 10px", fontSize: 12 }} onClick={onClick}>{children} <ChevronRight size={12} /></button>;
}

export function Home({ tournaments, players, organizations = [], hiddenTeams = [], teamLogos = {} }) {
  const navigate = useNavigate();
  const home = useMemo(() => buildHome(tournaments, players, { organizations, hiddenTeams }), [tournaments, players, organizations, hiddenTeams]);
  const playerName = (id) => players.find((p) => p.id === id)?.name || "?";
  const { totals, featured, latest, topTeams, inForm, records } = home;

  const banner = (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10, marginBottom: 18 }}>
      <StatCard label="Joueurs" value={totals.players} />
      <StatCard label="Équipes" value={totals.teams} />
      <StatCard label="Tournois" value={totals.tournaments} />
      <StatCard label="Matchs" value={totals.matches} />
    </div>
  );

  if (!totals.matches) {
    return (
      <div>
        {banner}
        <div className="vt-panel vt-cut" style={{ padding: 48, textAlign: "center", color: "var(--text-dim)" }}>
          <Trophy size={28} style={{ marginBottom: 10, opacity: 0.6 }} />
          <div className="vt-display" style={{ fontSize: 20, color: "var(--text)", marginBottom: 6 }}>Aucun match enregistré pour l'instant</div>
          <div style={{ fontSize: 14, marginBottom: 14 }}>Crée un tournoi et ajoute ses matchs : cette page résumera alors l'actualité (tournoi en cours, derniers matchs, équipes et joueurs en forme).</div>
          <LinkButton onClick={() => navigate({ name: "tournaments" })}>Aller aux tournois</LinkButton>
        </div>
      </div>
    );
  }

  return (
    <div>
      {banner}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 460px), 1fr))", gap: 14 }}>
        {featured && (
          <Panel icon={<Trophy size={13} />} title={featured.finished ? "Dernier tournoi" : "Tournoi en cours"}
            action={<LinkButton onClick={() => navigate({ name: "tournament", id: featured.id })}>Ouvrir</LinkButton>}>
            <div style={{ padding: "12px 14px 6px" }}>
              <div className="vt-display" style={{ fontSize: 22, fontWeight: 700, textTransform: "uppercase" }}>{featured.name}</div>
              <div style={{ fontSize: 13, color: "var(--text-dim)" }}>
                {featured.type}{featured.date ? ` · ${featured.date}` : ""} · {featured.matches} match{featured.matches > 1 ? "s" : ""}
                {featured.finished && featured.winner && <> · vainqueur <span style={{ color: "var(--gold)", fontWeight: 600 }}>{featured.winner}</span></>}
              </div>
            </div>
            <div style={{ padding: "4px 0" }}>
              {featured.teams.map((t, i) => (
                <button key={t.id} type="button" className="vt-row" style={{ ...rowButton, borderBottom: "none", padding: "6px 14px" }} onClick={() => navigate({ name: "team", key: t.orgKey })}>
                  <span className="vt-mono" style={{ width: 18, color: "var(--text-dim)" }}>{i + 1}</span>
                  <Logo name={t.name} teamLogos={teamLogos} />
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: t.winner ? "var(--gold)" : undefined }}>{t.name}</span>
                  <span className="vt-mono" style={{ fontSize: 13 }}>{recordText(t)}</span>
                  <span className="vt-mono" style={{ fontSize: 12, width: 44, textAlign: "right", color: t.eloChange > 0 ? "var(--green)" : t.eloChange < 0 ? "var(--red)" : "var(--text-dim)" }}>{t.matches ? signed(t.eloChange) : "—"}</span>
                </button>
              ))}
            </div>
            {featured.mvp && (
              <div style={{ margin: "6px 14px 14px", padding: "10px 12px", border: "1px solid var(--line)", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 10px" }}>
                <span className="vt-label" style={{ color: "var(--gold)" }}>{featured.finished ? "MVP" : "MVP provisoire"}</span>
                <button type="button" className="vt-link" style={{ flex: 1, textAlign: "left" }} onClick={() => navigate({ name: "player", id: featured.mvp.id })}>{playerName(featured.mvp.id)}</button>
                <span className="vt-mono" style={{ fontSize: 13 }}><b>{featured.mvp.rating.toFixed(2)}</b> <span style={{ color: "var(--text-dim)" }}>rating · {featured.mvp.teamName}</span></span>
              </div>
            )}
          </Panel>
        )}

        <Panel icon={<Swords size={13} />} title="Derniers matchs">
          {latest.map((m) => {
            const side = (s) => (m.winner === s ? "var(--text)" : "var(--text-dim)");
            return (
              <button key={m.matchId} type="button" className="vt-row" style={rowButton} onClick={() => navigate({ name: "match", id: m.matchId })}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14 }}>
                    <span style={{ color: side("A"), fontWeight: m.winner === "A" ? 700 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.teamA}</span>
                    <span className="vt-mono" style={{ flexShrink: 0, padding: "0 4px" }}>
                      {m.outcome === "walkover" ? "FF" : `${m.score.a}-${m.score.b}`}
                    </span>
                    <span style={{ color: side("B"), fontWeight: m.winner === "B" ? 700 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.teamB}</span>
                    {m.outcome === "draw" && <ResultMark result="D" />}
                    {m.outcome === "abandon" && <span style={{ fontSize: 10, color: "var(--text-dim)", border: "1px solid var(--line)", padding: "0 3px" }}>AB</span>}
                  </span>
                  <span style={{ display: "block", fontSize: 11, color: "var(--text-dim)" }}>{m.tournamentName} · {m.label}</span>
                </span>
                <span className="vt-mono" style={{ fontSize: 12, color: "var(--text-dim)", flexShrink: 0 }}>{m.date || "—"}</span>
              </button>
            );
          })}
        </Panel>

        <Panel icon={<Shield size={13} />} title="Top Elo des équipes"
          action={<LinkButton onClick={() => navigate({ name: "teams" })}>Classement</LinkButton>}>
          {topTeams.map((t, i) => (
            <button key={t.key} type="button" className="vt-row" style={rowButton} onClick={() => navigate({ name: "team", key: t.key })}>
              <span className="vt-mono" style={{ width: 18, color: i === 0 ? "var(--gold)" : "var(--text-dim)" }}>{i + 1}</span>
              <Logo name={t.name} teamLogos={teamLogos} size={22} />
              <span className="vt-display" style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</span>
              <span className="vt-mono" style={{ fontSize: 15, fontWeight: 700 }}>{Math.round(t.elo)}</span>
              <span className="vt-mono" title={`Elo gagné ou perdu sur ses ${t.trendMatches} derniers matchs`}
                style={{ fontSize: 12, width: 52, textAlign: "right", color: t.trend > 0 ? "var(--green)" : t.trend < 0 ? "var(--red)" : "var(--text-dim)" }}>
                {t.trend > 0 ? "↑" : t.trend < 0 ? "↓" : ""} {signed(t.trend)}
              </span>
            </button>
          ))}
          <div style={{ padding: "8px 12px", fontSize: 11, color: "var(--text-dim)" }}>Flèche : Elo gagné ou perdu sur les {HOME_CONFIG.teamTrendMatches} derniers matchs de l'équipe.</div>
        </Panel>

        <Panel icon={<TrendingUp size={13} />} title="Joueurs en forme"
          action={<LinkButton onClick={() => navigate({ name: "leaderboard" })}>Classement</LinkButton>}>
          {inForm.length === 0 ? (
            <div style={{ padding: 14, fontSize: 13, color: "var(--text-dim)" }}>Pas assez de matchs récents avec un rating.</div>
          ) : inForm.map((p, i) => (
            <button key={p.id} type="button" className="vt-row" style={rowButton} onClick={() => navigate({ name: "player", id: p.id })}>
              <span className="vt-mono" style={{ width: 18, color: i === 0 ? "var(--gold)" : "var(--text-dim)" }}>{i + 1}</span>
              <span className="vt-display" style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600 }}>{p.name}</span>
              <span className="vt-mono" style={{ fontSize: 15, fontWeight: 700 }}>{p.rating.toFixed(2)}</span>
              <span className="vt-mono" style={{ fontSize: 12, color: "var(--text-dim)", width: 70, textAlign: "right" }}>{p.matches} match{p.matches > 1 ? "s" : ""}</span>
            </button>
          ))}
          <div style={{ padding: "8px 12px", fontSize: 11, color: "var(--text-dim)" }}>
            Rating moyen sur les {HOME_CONFIG.formMatches} derniers matchs (au moins {HOME_CONFIG.formMinMatches}), joués dans les {HOME_CONFIG.formDays} jours avant le dernier match enregistré.
          </div>
        </Panel>

        {records.length > 0 && (
          <Panel icon={<Flame size={13} />} title="Records récents" style={{ gridColumn: "1 / -1" }}
            action={<LinkButton onClick={() => navigate({ name: "records" })}>Tous les records</LinkButton>}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 8, padding: 12 }}>
              {records.map((r) => (
                <button key={r.format + r.field} type="button" className="vt-panel vt-cut-sm vt-row" onClick={() => navigate({ name: "match", id: r.matchId })}
                  style={{ padding: "10px 12px", textAlign: "left", cursor: "pointer", color: "inherit", font: "inherit" }}>
                  <div className="vt-label">{r.label} · {r.format}</div>
                  <div className="vt-mono vt-display" style={{ fontSize: 22, fontWeight: 700, color: "var(--gold)" }}>{round(r.value, r.decimals)}{r.suffix}</div>
                  <div style={{ fontSize: 13 }}>{r.playerName} <span style={{ color: "var(--text-dim)" }}>vs {r.opponentName}</span></div>
                </button>
              ))}
            </div>
            <div style={{ padding: "0 12px 10px", fontSize: 11, color: "var(--text-dim)" }}>Records sur un match battus dans les {HOME_CONFIG.recordDays} jours avant le dernier match enregistré.</div>
          </Panel>
        )}
      </div>
    </div>
  );
}
