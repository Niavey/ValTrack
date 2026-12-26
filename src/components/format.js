// Utilitaires d'affichage partagés (pourcentages, couleurs, styles de tableau…).

export function averageCoverage(quality) {
  const values = quality.coverage.map((c) => c.value).filter((v) => v !== null);
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}
export const coverageColor = (v) => (v === null ? "var(--text-dim)" : v >= 0.9 ? "var(--green)" : v >= 0.6 ? "var(--gold)" : "var(--red)");
export const ratingFmt = (v) => v.toFixed(2);
// ---------- résultat d'un match : V / N / D, forfait ----------
export const RESULT_COLOR = { W: "var(--green)", D: "var(--steel)", L: "var(--red)" };
// bilan « 5V-1N-2D » (le nul n'apparaît que s'il y en a)
export const recordText = ({ wins = 0, draws = 0, losses = 0 }) => `${wins}V-${draws ? `${draws}N-` : ""}${losses}D`;
// valeur de tri d'un résultat : victoire > nul > défaite, puis différence de maps
export const resultSortValue = (r) => (r.result ? { W: 2, D: 1, L: 0 }[r.result] * 100 + r.mapsWon - r.mapsLost : null);
// ---------- onglet Agents ----------
export const pct = (v) => `${Math.round((v || 0) * 100)} %`;
export const fixed = (v, d = 2) => (v === null || v === undefined ? "—" : v.toFixed(d));
export const signed = (v) => `${v > 0 ? "+" : ""}${Math.round(v)}`;
export const winColor = (rate) => (rate === null || rate === undefined ? "var(--text-dim)" : rate >= 0.55 ? "var(--green)" : rate <= 0.45 ? "var(--red)" : "var(--text)");
export const thStyle = (align = "right") => ({ padding: "9px 12px", textAlign: align, cursor: "default", whiteSpace: "nowrap" });
export const tdStyle = (align = "right") => ({ padding: "9px 12px", textAlign: align, whiteSpace: "nowrap" });
// Barre d'Elo relative aux équipes classées : la plus faible à ~5 %, la meilleure à 100 %.
// (Sur une échelle 0-2000, 1000 et 1300 donnaient 50 % et 65 % : les écarts étaient invisibles.)
export function eloBarPercent(elo, min, max) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max - min < 1) return 100;
  return Math.round(5 + ((elo - min) / (max - min)) * 95);
}
export function formatPeriod(since, until, active) {
  if (active) return since ? `depuis ${since}` : "—";
  if (since && until && since !== until) return `${since} → ${until}`;
  return since || until || "—";
}
