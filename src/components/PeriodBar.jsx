import { CalendarRange, X } from "lucide-react";
import { ALL_PERIOD } from "../domain/period.js";

// Sélecteur de période + rappel « Période : 2026 · 23 matchs » quand une période est active.
// options : [{ value, label, group? }] (periodOptions) ; count : nombre de matchs de la période.
export default function PeriodBar({ value, onChange, options, count, note }) {
  const groups = [];
  options.forEach((o) => {
    const g = groups.find((x) => x.name === (o.group || ""));
    if (g) g.items.push(o);
    else groups.push({ name: o.group || "", items: [o] });
  });
  const opt = (o) => <option key={o.value} value={o.value}>{o.label}</option>;
  const active = value !== ALL_PERIOD;
  const label = options.find((o) => o.value === value)?.label || "";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
      <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-dim)" }}>
        <CalendarRange size={14} />
        <select className="vt-select" aria-label="Période" value={value} onChange={(e) => onChange(e.target.value)} style={{ maxWidth: 260 }}>
          {groups.map((g) => (g.name ? <optgroup key={g.name} label={g.name}>{g.items.map(opt)}</optgroup> : g.items.map(opt)))}
        </select>
      </label>
      {active && (
        <span role="status" className="vt-cut-sm" style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "4px 6px 4px 10px", fontSize: 12, background: "var(--panel-raised)", border: "1px solid var(--steel)" }}>
          <span>Période : <strong>{label}</strong> · <span className="vt-mono">{count}</span> match{count > 1 ? "s" : ""}</span>
          <button type="button" className="vt-btn vt-cut-sm" style={{ padding: "2px 6px", fontSize: 11, whiteSpace: "nowrap" }} onClick={() => onChange(ALL_PERIOD)} title="Revenir à tout l'historique">
            <X size={12} /> Réinitialiser
          </button>
        </span>
      )}
      {active && note && <span style={{ fontSize: 11, color: "var(--text-dim)" }}>{note}</span>}
    </div>
  );
}
