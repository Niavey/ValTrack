// Arbre de la phase finale d'un tournoi : colonnes de matchs reliées par des lignes,
// le vainqueur de chaque match surligné, la grande finale et le vainqueur au bout.
import { Crown } from "lucide-react";
import { getLogo } from "../domain/stats.js";
import { useNavigate } from "./context.jsx";

const BOX_W = 206;      // largeur d'une case de match
const ROW = 30;         // hauteur d'une ligne d'équipe
const BOX_H = ROW * 2 + 1;
const UNIT = 96;        // hauteur d'une « case » de l'arbre (match + date + espace)
const GAP_X = 52;       // espace entre deux colonnes (où passent les lignes)
const HEADER = 30;      // titre des colonnes
const CHAMP_W = 150;
const WIN_BG = "rgba(74, 222, 128, 0.16)";
const WIN_SCORE_BG = "rgba(74, 222, 128, 0.32)";
const LINE = "rgba(255, 255, 255, 0.28)";

// Case de match commune à tout le site (arbre, groupes GSL, gauntlet, rondes suisses) :
// données de domain/matchCard.js ; nom d'équipe → page de l'équipe, score → match.
// ligne d'équipe : le nom ouvre la page de l'équipe (sinon le match), le score ouvre le match
function TeamRow({ side, teamLogos, draw, last, onOpenTeam, onOpenMatch, label }) {
  const logo = getLogo(teamLogos, side.name);
  const teamLink = onOpenTeam && side.id;
  const plain = { background: "none", border: "none", padding: 0, font: "inherit", color: "inherit", cursor: "pointer" };
  return (
    <div style={{ display: "flex", alignItems: "stretch", height: ROW, background: side.winner ? WIN_BG : "transparent", borderBottom: last ? "none" : "1px solid var(--line)" }}>
      <button type="button" className="vt-row" onClick={() => (teamLink ? onOpenTeam(side.id) : onOpenMatch())}
        title={teamLink ? `${side.name} — voir l'équipe` : `${label} — voir le match`}
        style={{ ...plain, flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 7, padding: "0 8px", textAlign: "left" }}>
        {logo ? <img src={logo} className="vt-logo" alt="" style={{ width: 18, height: 18, flexShrink: 0 }} /> : <span style={{ width: 18, flexShrink: 0 }} />}
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13, fontWeight: side.winner ? 700 : 400, color: side.winner || draw ? "var(--text)" : "var(--text-dim)" }}>{side.name}</span>
      </button>
      <button type="button" className="vt-mono vt-score-link" onClick={onOpenMatch} title={`${label} — voir le match`} aria-label={`Score ${side.name} : ${side.score} — voir le match`}
        style={{ ...plain, width: 32, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700,
          background: side.winner ? WIN_SCORE_BG : "rgba(255,255,255,0.04)", borderLeft: "1px solid var(--line)", color: side.winner ? "var(--text)" : "var(--text-dim)" }}>
        {side.score}
      </button>
    </div>
  );
}

export function MatchBox({ match, teamLogos, style, onOpenTeam }) {
  const navigate = useNavigate();
  const draw = match.outcome === "draw";
  const note = match.pending ? "À jouer" : draw ? "Match nul" : match.outcome === "abandon" ? "Abandon" : match.outcome === "walkover" ? "Forfait" : "";
  const onOpenMatch = () => navigate({ name: "match", id: match.matchId });
  const row = { teamLogos, draw, onOpenTeam, onOpenMatch, label: match.label };
  return (
    <div style={{ position: "absolute", width: BOX_W, ...style }}>
      <div style={{ background: "var(--panel)", border: "1px solid rgba(255,255,255,0.16)" }}>
        <TeamRow side={match.teamA} {...row} />
        <TeamRow side={match.teamB} {...row} last />
      </div>
      {(match.date || note) && (
        <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {match.date}{note && <span style={{ color: "var(--gold)" }}>{match.date ? " · " : ""}{note}</span>}
        </div>
      )}
    </div>
  );
}

function Champion({ champion, teamLogos, style }) {
  const logo = getLogo(teamLogos, champion.name);
  return (
    <div style={{ position: "absolute", width: CHAMP_W, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, ...style }}>
      <Crown size={20} color="var(--gold)" />
      {logo && <img src={logo} className="vt-logo" alt="" style={{ width: 30, height: 30 }} />}
      <div className="vt-display" style={{ fontSize: 16, fontWeight: 700, color: "var(--gold)", textTransform: "uppercase", textAlign: "center" }}>{champion.name}</div>
      <div className="vt-label">Vainqueur</div>
    </div>
  );
}

const colX = (ci) => ci * (BOX_W + GAP_X);
const boxTop = (y) => HEADER + y * UNIT;

// un tableau (haut, milieu ou bas) dessiné en positions absolues, lignes en SVG
function Section({ section, teamLogos, champion, onOpenTeam }) {
  const { columns, links, pos, height } = section;
  const lastCol = columns[columns.length - 1];
  const finalBox = champion && lastCol.matches.length === 1 ? lastCol.matches[0] : null;
  const width = colX(columns.length) - GAP_X + (finalBox ? GAP_X + CHAMP_W : 0);
  const h = HEADER + height * UNIT;
  return (
    <div style={{ marginBottom: 22 }}>
      {section.title && <div className="vt-label" style={{ marginBottom: 8, color: "var(--steel)" }}>{section.title}</div>}
      <div className="vt-scroll" style={{ overflowX: "auto", paddingBottom: 6 }}>
        <div style={{ position: "relative", width, height: h }}>
          <svg width={width} height={h} style={{ position: "absolute", inset: 0, pointerEvents: "none" }} aria-hidden="true">
            {links.map((l) => {
              const a = pos[l.from], b = pos[l.to];
              const x1 = colX(a.col) + BOX_W, y1 = boxTop(a.y) + BOX_H / 2;
              const x2 = colX(b.col), y2 = boxTop(b.y) + (l.slot === "A" ? ROW / 2 : ROW + 1 + ROW / 2);
              const mid = x2 - GAP_X / 2;
              return <path key={l.from} d={`M${x1} ${y1} H${mid} V${y2} H${x2}`} fill="none" stroke={LINE} strokeWidth="1.5" />;
            })}
            {finalBox && (() => {
              const p = pos[finalBox.matchId];
              const y = boxTop(p.y) + BOX_H / 2;
              return <path d={`M${colX(p.col) + BOX_W} ${y} H${colX(p.col) + BOX_W + GAP_X - 8}`} fill="none" stroke="var(--gold)" strokeOpacity="0.6" strokeWidth="1.5" />;
            })()}
          </svg>
          {columns.map((c, ci) => (
            <div key={c.key} className="vt-label" style={{ position: "absolute", left: colX(ci), top: 0, width: BOX_W, textAlign: "center", color: c.key === "grand" ? "var(--gold)" : undefined }}>{c.title}</div>
          ))}
          {columns.flatMap((c) => c.matches.map((m) => (
            <MatchBox key={m.matchId} match={m} teamLogos={teamLogos} onOpenTeam={onOpenTeam} style={{ left: colX(pos[m.matchId].col), top: boxTop(pos[m.matchId].y) }} />
          )))}
          {finalBox && (
            <Champion champion={champion} teamLogos={teamLogos}
              style={{ left: colX(columns.length), top: boxTop(pos[finalBox.matchId].y) + BOX_H / 2 - 44 }} />
          )}
        </div>
      </div>
    </div>
  );
}

export function Bracket({ bracket, teamLogos = {}, onOpenTeam }) {
  const { sections, third, champion } = bracket;
  return (
    <div>
      {sections.map((s, i) => <Section key={s.key} section={s} teamLogos={teamLogos} onOpenTeam={onOpenTeam} champion={i === 0 ? champion : null} />)}
      {third.length > 0 && (
        <Section teamLogos={teamLogos} onOpenTeam={onOpenTeam} section={{
          key: "third", title: "", links: [], height: third.length,
          columns: [{ key: "third", title: "Match pour la 3e place", matches: third }],
          pos: Object.fromEntries(third.map((m, i) => [m.matchId, { col: 0, y: i }])),
        }} />
      )}
      <div style={{ fontSize: 12, color: "var(--text-dim)", maxWidth: 820 }}>
        Clique sur une équipe pour voir sa page, sur un score pour voir le match.
        L'arbre est construit d'après l'étiquette des matchs (« Upper Round 1 », « Demi-finale 1 », « Lower Final », « Middle Round 2 », « Grande finale », « Petite finale »…)
        et le format de phase finale choisi dans « Modifier » le tournoi. Un match qui n'y apparaît pas est compté dans la phase de groupes : il suffit de corriger son étiquette.
      </div>
    </div>
  );
}
