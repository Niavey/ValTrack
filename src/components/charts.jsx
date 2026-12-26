// Graphique en courbes (Elo, rating).
import { useState, useEffect, useRef } from "react";
import { useNavigate } from "./context.jsx";
import { RESULT_COLOR } from "./format.js";

// ---------- graphiques et analyses (pages Équipe et Joueur) ----------
// Graduations « rondes » pour l'axe vertical
function niceTicks(min, max, count = 4) {
  const span = max - min || 1;
  const raw = span / count;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) || raw;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}
// Courbe d'une seule série (Elo ou Rating), un point par match. Survol : valeur + match ;
// clic : ouvre le match.
export function LineChart({ points, format = (v) => String(v), color = "var(--red)", height = 210, reference = null, referenceLabel = "", emptyText = "Pas encore assez de matchs pour tracer une courbe." }) {
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState(null);
  const enough = points.length >= 2;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const update = () => setWidth(Math.max(260, el.clientWidth));
    update();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [enough]);
  if (!enough) return <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 13 }}>{emptyText}</div>;

  const pad = { left: 46, right: 14, top: 14, bottom: 26 };
  const values = points.map((p) => p.value);
  if (reference !== null) values.push(reference);
  let min = Math.min(...values), max = Math.max(...values);
  const margin = (max - min || Math.abs(max) * 0.1 || 1) * 0.08;
  min -= margin; max += margin;
  const ticks = niceTicks(min, max, 4).filter((v) => v >= min && v <= max);
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const x = (i) => pad.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const y = (v) => pad.top + (1 - (v - min) / (max - min)) * plotH;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const showDots = points.length <= 40;
  const firstYear = points[0].date?.slice(0, 4) || "";
  const lastYear = points[points.length - 1].date?.slice(0, 4) || "";
  const h = hover !== null ? points[hover] : null;
  const shown = h || points[points.length - 1];
  const matchCount = points.filter((p) => p.matchId).length;

  // point le plus proche de la position du pointeur
  const indexAt = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * width;
    const i = Math.round(((px - pad.left) / plotW) * (points.length - 1));
    return Math.max(0, Math.min(points.length - 1, i));
  };
  const onMove = (e) => setHover(indexAt(e));
  // clic ou appui : point calculé à l'endroit touché (sur écran tactile, pas de survol avant l'appui)
  const onClick = (e) => {
    const i = indexAt(e);
    setHover(i);
    const matchId = points[i]?.matchId;
    if (matchId) navigate({ name: "match", id: matchId });
  };

  return (
    <div ref={wrapRef} className="vt-panel vt-cut-sm" style={{ position: "relative", padding: "6px 4px 2px" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", minHeight: 22, padding: "2px 12px 0", fontSize: 12 }}>
        <span className="vt-mono" style={{ fontWeight: 700, fontSize: 14 }}>{format(shown.value)}</span>
        <span style={{ color: RESULT_COLOR[shown.result] || "var(--text)" }}>{shown.label}</span>
        <span style={{ color: "var(--text-dim)" }}>{shown.sub}{shown.date ? ` · ${shown.date}` : ""}</span>
        {!h && <span style={{ color: "var(--text-dim)", marginLeft: "auto" }}>dernier point — survole la courbe</span>}
      </div>
      <svg width={width - 8} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Courbe : ${points.length} points, de ${format(points[0].value)} à ${format(points[points.length - 1].value)}`}
        style={{ display: "block", cursor: h?.matchId ? "pointer" : "default" }}
        onMouseMove={onMove} onMouseLeave={() => setHover(null)}
        onClick={onClick}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.left} x2={width - pad.right} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.06)" />
            <text x={pad.left - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--text-dim)" fontFamily="'JetBrains Mono', monospace">{format(v)}</text>
          </g>
        ))}
        {reference !== null && (
          <g>
            <line x1={pad.left} x2={width - pad.right} y1={y(reference)} y2={y(reference)} stroke="var(--text-dim)" strokeDasharray="4 4" strokeOpacity="0.6" />
            {referenceLabel && <text x={width - pad.right} y={y(reference) - 5} textAnchor="end" fontSize="10" fill="var(--text-dim)">{referenceLabel}</text>}
          </g>
        )}
        <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {showDots && points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.value)} r="2.5" fill={color} />
        ))}
        {h && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + plotH} stroke="rgba(255,255,255,0.25)" />
            <circle cx={x(hover)} cy={y(h.value)} r="5" fill={color} stroke="var(--panel)" strokeWidth="2" />
          </g>
        )}
        <text x={pad.left} y={height - 7} fontSize="11" fill="var(--text-dim)">{firstYear}</text>
        <text x={width - pad.right} y={height - 7} fontSize="11" fill="var(--text-dim)" textAnchor="end">{lastYear !== firstYear ? lastYear + " · " : ""}{matchCount} match{matchCount > 1 ? "s" : ""}</text>
      </svg>
    </div>
  );
}

// Plusieurs courbes sur le même axe du temps (ex. Elo de deux joueurs). series : [{ name, color, points }]
// Les points sont placés selon leur date ; survol : valeur de chaque série à cette date.
export function MultiLineChart({ series, format = (v) => String(v), height = 230, reference = null, emptyText = "Pas encore assez de matchs pour tracer les courbes." }) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState(null);
  const clean = series.map((s) => ({ ...s, points: s.points.filter((p) => p.date) }));
  const dates = [...new Set(clean.flatMap((s) => s.points.map((p) => p.date)))].sort();
  const enough = dates.length >= 2 && clean.some((s) => s.points.length >= 2);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const update = () => setWidth(Math.max(260, el.clientWidth));
    update();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [enough]);
  if (!enough) return <div className="vt-panel vt-cut-sm" style={{ padding: 16, color: "var(--text-dim)", fontSize: 13 }}>{emptyText}</div>;

  const pad = { left: 46, right: 14, top: 14, bottom: 26 };
  const values = clean.flatMap((s) => s.points.map((p) => p.value));
  if (reference !== null) values.push(reference);
  let min = Math.min(...values), max = Math.max(...values);
  const margin = (max - min || Math.abs(max) * 0.1 || 1) * 0.08;
  min -= margin; max += margin;
  const ticks = niceTicks(min, max, 4).filter((v) => v >= min && v <= max);
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const dateIndex = new Map(dates.map((d, i) => [d, i]));
  // plusieurs points le même jour : répartis entre ce jour et le suivant
  const xOf = (s) => {
    const seen = new Map();
    const counts = new Map();
    s.points.forEach((p) => counts.set(p.date, (counts.get(p.date) || 0) + 1));
    return s.points.map((p) => {
      const k = seen.get(p.date) || 0;
      seen.set(p.date, k + 1);
      const pos = dateIndex.get(p.date) + (counts.get(p.date) > 1 ? (k / counts.get(p.date)) * 0.9 : 0);
      return pad.left + (pos / Math.max(1, dates.length - 1)) * plotW;
    });
  };
  const y = (v) => pad.top + (1 - (v - min) / (max - min)) * plotH;
  const hoverDate = hover !== null ? dates[hover] : dates[dates.length - 1];
  // valeur de chaque série à la date survolée (dernier point jusqu'à cette date)
  const at = (s) => [...s.points].reverse().find((p) => p.date <= hoverDate) || null;
  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * width;
    const i = Math.round(((px - pad.left) / plotW) * (dates.length - 1));
    setHover(Math.max(0, Math.min(dates.length - 1, i)));
  };
  const hx = pad.left + ((hover ?? 0) / Math.max(1, dates.length - 1)) * plotW;
  return (
    <div ref={wrapRef} className="vt-panel vt-cut-sm" style={{ position: "relative", padding: "6px 4px 2px" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap", minHeight: 22, padding: "2px 12px 0", fontSize: 12 }}>
        {clean.map((s) => {
          const p = at(s);
          return (
            <span key={s.name} style={{ display: "inline-flex", alignItems: "baseline", gap: 6 }}>
              <span style={{ width: 10, height: 3, background: s.color, display: "inline-block", alignSelf: "center" }} />
              <span>{s.name}</span>
              <span className="vt-mono" style={{ fontWeight: 700 }}>{p ? format(p.value) : "—"}</span>
            </span>
          );
        })}
        <span style={{ color: "var(--text-dim)", marginLeft: "auto" }}>{hover !== null ? hoverDate : "dernières valeurs — survole les courbes"}</span>
      </div>
      <svg width={width - 8} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Courbes : ${clean.map((s) => s.name).join(", ")}`}
        style={{ display: "block" }} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.left} x2={width - pad.right} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.06)" />
            <text x={pad.left - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--text-dim)" fontFamily="'JetBrains Mono', monospace">{format(v)}</text>
          </g>
        ))}
        {reference !== null && <line x1={pad.left} x2={width - pad.right} y1={y(reference)} y2={y(reference)} stroke="var(--text-dim)" strokeDasharray="4 4" strokeOpacity="0.6" />}
        {clean.map((s) => {
          const xs = xOf(s);
          const d = s.points.map((p, i) => `${i ? "L" : "M"}${xs[i].toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
          return <path key={s.name} d={d} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />;
        })}
        {hover !== null && <line x1={hx} x2={hx} y1={pad.top} y2={pad.top + plotH} stroke="rgba(255,255,255,0.25)" />}
        <text x={pad.left} y={height - 7} fontSize="11" fill="var(--text-dim)">{dates[0]}</text>
        <text x={width - pad.right} y={height - 7} fontSize="11" fill="var(--text-dim)" textAnchor="end">{dates[dates.length - 1]}</text>
      </svg>
    </div>
  );
}
