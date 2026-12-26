// Arbre de la phase finale d'un tournoi (colonnes de matchs, de gauche à droite).
import { Crown } from "lucide-react";
import { getLogo } from "../domain/stats.js";
import { useNavigate } from "./context.jsx";

const BOX_WIDTH = 210;

function TeamLine({ side, teamLogos, draw }) {
  const logo = getLogo(teamLogos, side.name);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 8px", fontWeight: side.winner ? 700 : 400, color: side.winner || draw ? "var(--text)" : "var(--text-dim)" }}>
      {logo ? <img src={logo} className="vt-logo" alt="" style={{ width: 16, height: 16, flexShrink: 0 }} /> : <span style={{ width: 16, flexShrink: 0 }} />}
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13 }}>{side.name}</span>
      <span className="vt-mono" style={{ fontSize: 13, color: side.winner ? "var(--green)" : undefined }}>{side.score}</span>
    </div>
  );
}

function MatchBox({ match, teamLogos }) {
  const navigate = useNavigate();
  const draw = match.outcome === "draw";
  return (
    <button type="button" className="vt-panel vt-cut-sm vt-row" onClick={() => navigate({ name: "match", id: match.matchId })}
      title={`${match.label}${match.date ? ` · ${match.date}` : ""}`}
      style={{ width: BOX_WIDTH, padding: 0, textAlign: "left", cursor: "pointer", color: "inherit", font: "inherit", display: "block" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 6, padding: "3px 8px", borderBottom: "1px solid var(--line)", fontSize: 10, color: "var(--text-dim)" }}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{match.label}</span>
        <span>{draw ? "Nul" : match.outcome === "abandon" ? "Abandon" : match.outcome === "walkover" ? "Forfait" : match.date}</span>
      </div>
      <TeamLine side={match.teamA} teamLogos={teamLogos} draw={draw} />
      <div style={{ borderTop: "1px solid var(--line)" }} />
      <TeamLine side={match.teamB} teamLogos={teamLogos} draw={draw} />
    </button>
  );
}

function Column({ column, teamLogos }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flexShrink: 0, width: BOX_WIDTH }}>
      <div className="vt-label" style={{ marginBottom: 10, textAlign: "center" }}>{column.title}</div>
      {/* les matchs se répartissent sur la hauteur : l'arbre se resserre vers la finale */}
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-around", gap: 14, flex: 1 }}>
        {column.matches.map((m) => <MatchBox key={m.matchId} match={m} teamLogos={teamLogos} />)}
      </div>
    </div>
  );
}

function Row({ title, columns, teamLogos, trailing }) {
  return (
    <div style={{ marginBottom: 18 }}>
      {title && <div className="vt-label" style={{ marginBottom: 8, color: "var(--steel)" }}>{title}</div>}
      <div className="vt-scroll" style={{ overflowX: "auto", paddingBottom: 6 }}>
        <div style={{ display: "flex", gap: 28, alignItems: "stretch", minWidth: "min-content" }}>
          {columns.map((c) => <Column key={c.key} column={c} teamLogos={teamLogos} />)}
          {trailing}
        </div>
      </div>
    </div>
  );
}

function Champion({ name, teamLogos }) {
  const logo = getLogo(teamLogos, name);
  return (
    <div style={{ display: "flex", flexDirection: "column", flexShrink: 0, justifyContent: "center", alignItems: "center", gap: 6, minWidth: 150, paddingTop: 24 }}>
      <Crown size={22} color="var(--gold)" />
      {logo && <img src={logo} className="vt-logo" alt="" style={{ width: 36, height: 36 }} />}
      <div className="vt-display" style={{ fontSize: 18, fontWeight: 700, color: "var(--gold)", textTransform: "uppercase", textAlign: "center" }}>{name}</div>
      <div className="vt-label">Vainqueur</div>
    </div>
  );
}

export function Bracket({ bracket, teamLogos = {} }) {
  const { upper, lower, grandFinal, third, champion } = bracket;
  const champ = champion ? <Champion name={champion} teamLogos={teamLogos} /> : null;
  const doubleElim = lower.length > 0;
  return (
    <div>
      <Row title={doubleElim ? "Haut de tableau" : ""} columns={upper} teamLogos={teamLogos} trailing={doubleElim ? null : champ} />
      {doubleElim && <Row title="Bas de tableau" columns={lower} teamLogos={teamLogos} />}
      {grandFinal && <Row title="" columns={[grandFinal]} teamLogos={teamLogos} trailing={champ} />}
      {third.length > 0 && <Row title="" columns={[{ key: "third", title: "Match pour la 3e place", matches: third }]} teamLogos={teamLogos} />}
      <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
        L'arbre est construit d'après l'étiquette des matchs (« Quart de finale 2 », « Demi-finale 1 », « Finale », « Petite finale », « Lower round 1 »…).
        Un match qui n'y apparaît pas est compté dans la phase de groupes : il suffit de corriger son étiquette.
      </div>
    </div>
  );
}
