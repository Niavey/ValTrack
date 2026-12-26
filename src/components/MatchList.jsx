// Liste compacte de matchs (données de domain/matchCard.js) : équipe A, score, équipe B,
// avec la date et l'étiquette ; le nom ouvre l'équipe, le score ouvre le match.
// Collapsible : menu dépliable dont l'état (ouvert / fermé) est gardé pendant la session,
// pour le retrouver après être allé voir un match.
import { useState } from "react";
import { getLogo } from "../domain/stats.js";
import { useNavigate } from "./context.jsx";

const sep = "1px solid var(--line)";
const STORE = "vt-open:";

const readOpen = (key, fallback) => {
  try {
    const v = sessionStorage.getItem(STORE + key);
    return v === null ? fallback : v === "1";
  } catch { return fallback; }
};

export function Collapsible({ storageKey, title, defaultOpen = false, children, style, summaryStyle }) {
  const [open, setOpen] = useState(() => (storageKey ? readOpen(storageKey, defaultOpen) : defaultOpen));
  const onToggle = (e) => {
    const next = e.currentTarget.open;
    setOpen(next);
    if (storageKey) try { sessionStorage.setItem(STORE + storageKey, next ? "1" : "0"); } catch { /* stockage indisponible */ }
  };
  return (
    <details open={open} onToggle={onToggle} style={style}>
      <summary className="vt-label" style={{ padding: "10px 12px", cursor: "pointer", userSelect: "none", ...summaryStyle }}>{title}</summary>
      {/* lignes construites seulement une fois le menu ouvert */}
      {open && children}
    </details>
  );
}

function TeamCell({ side, align, teamLogos, onOpenTeam }) {
  const logo = getLogo(teamLogos, side.name);
  const name = <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{side.name}</span>;
  const img = logo ? <img src={logo} className="vt-logo" alt="" style={{ width: 18, height: 18, flexShrink: 0 }} /> : null;
  const style = { display: "flex", alignItems: "center", gap: 6, justifyContent: align === "right" ? "flex-end" : "flex-start", minWidth: 0, fontSize: 13, fontWeight: side.winner ? 700 : 400, color: side.winner ? "var(--text)" : "var(--text-dim)" };
  const inner = align === "right" ? <>{name}{img}</> : <>{img}{name}</>;
  return onOpenTeam && side.id
    ? <button type="button" className="vt-link" onClick={() => onOpenTeam(side.id)} title={`${side.name} — voir l'équipe`} style={{ ...style, background: "none", border: "none", padding: 0, cursor: "pointer", font: "inherit", fontSize: 13 }}>{inner}</button>
    : <span style={style}>{inner}</span>;
}

// une ligne de match : contexte (date, étiquette, état) au-dessus, puis équipe A, score, équipe B ;
// children : lignes en plus sous le score (détail des maps…) ; onOpenTeam(teamId, game)
export function MatchRow({ game: g, teamLogos = {}, onOpenTeam, showLabel = true, meta: customMeta, align = "center", children }) {
  const navigate = useNavigate();
  const note = g.pending ? "À jouer" : g.outcome === "draw" ? "Nul" : g.outcome === "walkover" ? "Forfait" : g.outcome === "abandon" ? "Abandon" : "";
  const meta = customMeta ?? [g.date, showLabel ? g.label : ""].filter(Boolean).join(" · ");
  const openTeam = onOpenTeam ? (teamId) => onOpenTeam(teamId, g) : undefined;
  return (<>
    {(meta || note) && (
      <div style={{ fontSize: 11, color: "var(--text-dim)", textAlign: align, marginBottom: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {meta}{note && <span style={{ color: "var(--gold)" }}>{meta ? " · " : ""}{note}</span>}
      </div>
    )}
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)", alignItems: "center", gap: 10 }}>
      <TeamCell side={g.teamA} align="right" teamLogos={teamLogos} onOpenTeam={openTeam} />
      <button type="button" className="vt-mono vt-score-link" onClick={() => navigate({ name: "match", id: g.matchId })} title={`${g.label || "Match"} — voir le match`}
        aria-label={`${g.teamA.name} ${g.teamA.score} – ${g.teamB.score} ${g.teamB.name} : voir le match`}
        style={{ padding: "3px 10px", minWidth: 58, background: "rgba(255,255,255,0.05)", border: sep, color: "var(--text)", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
        {g.teamA.score} – {g.teamB.score}
      </button>
      <TeamCell side={g.teamB} align="left" teamLogos={teamLogos} onOpenTeam={openTeam} />
    </div>
    {children}
  </>);
}

// liste de matchs ; detail(g) : ligne en plus sous chaque match (facultatif)
export function MatchList({ games, teamLogos = {}, onOpenTeam, showLabel = true, detail }) {
  return (
    <div>
      {games.map((g) => (
        <div key={g.matchId} style={{ padding: "6px 0", borderBottom: sep }}>
          <MatchRow game={g} teamLogos={teamLogos} onOpenTeam={onOpenTeam} showLabel={showLabel}>
            {detail && detail(g)}
          </MatchRow>
        </div>
      ))}
    </div>
  );
}
