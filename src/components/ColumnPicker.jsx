// Bouton « Colonnes » et sa liste : cocher / décocher, monter / descendre, réinitialiser.
//   items : [{ key, label }] dans l'ordre affiché ; hidden : Set des clés masquées ; locked : clés fixes
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Columns3 } from "lucide-react";

export function ColumnPicker({ items, hidden, locked = [], onToggle, onMove, onReset, changed }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const shown = items.filter((c) => !hidden.has(c.key)).length;
  const small = { padding: "2px 4px", background: "none", border: "1px solid var(--line)", color: "var(--text-dim)", cursor: "pointer", lineHeight: 0 };
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button type="button" className="vt-btn vt-cut-sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        style={{ padding: "5px 10px", fontSize: 11, borderColor: changed ? "var(--steel)" : undefined, background: changed ? "var(--panel-raised)" : undefined }}>
        <Columns3 size={12} /> Colonnes{shown < items.length ? ` (${shown}/${items.length})` : ""}
      </button>
      {open && (
        <div role="dialog" aria-label="Colonnes du tableau" className="vt-panel vt-cut-sm"
          style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 30, padding: 10, width: 260, maxHeight: "60vh", overflowY: "auto", boxShadow: "0 10px 30px rgba(0,0,0,0.45)" }}>
          {items.map((c, i) => {
            const fixed = locked.includes(c.key);
            const label = typeof c.label === "string" && c.label ? c.label : c.title || c.key;
            return (
              <div key={c.key} style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 0", fontSize: 12 }}>
                <label style={{ flex: 1, display: "flex", alignItems: "center", gap: 6, cursor: fixed ? "default" : "pointer", color: fixed ? "var(--text-dim)" : undefined }}>
                  <input type="checkbox" checked={!hidden.has(c.key)} disabled={fixed} onChange={() => onToggle(c.key)} />
                  {label}{fixed && <span style={{ fontSize: 10 }}> (fixe)</span>}
                </label>
                {!fixed && (<>
                  <button type="button" style={small} aria-label={`Monter ${label}`} disabled={i === 0 || locked.includes(items[i - 1]?.key)} onClick={() => onMove(c.key, -1)}><ArrowUp size={11} /></button>
                  <button type="button" style={small} aria-label={`Descendre ${label}`} disabled={i === items.length - 1} onClick={() => onMove(c.key, 1)}><ArrowDown size={11} /></button>
                </>)}
              </div>
            );
          })}
          <button type="button" className="vt-link" onClick={onReset} disabled={!changed}
            style={{ marginTop: 6, background: "none", border: "none", padding: 0, fontSize: 12, cursor: changed ? "pointer" : "default", color: changed ? "var(--steel)" : "var(--text-dim)" }}>
            Réinitialiser
          </button>
        </div>
      )}
    </div>
  );
}
