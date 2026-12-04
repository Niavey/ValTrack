import { useState, useCallback, useEffect, useRef } from "react";
import { X, AlertTriangle } from "lucide-react";
import { agentLogoKey } from "../domain/valorant.js";
import { ConfirmContext } from "./uiHelpers.js";

// Fenêtre ValTrack. Avec `footer`, les boutons restent visibles en bas pendant que le contenu défile.
export function ModalShell({ title, onClose, children, wide, maxWidth, footer, subheader }) {
  return (
    <div className="vt-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="vt-panel vt-cut" style={{ width: "100%", maxWidth: maxWidth || (wide ? 680 : 460), maxHeight: "88vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "16px 20px", borderBottom: "1px solid var(--line)", flexShrink: 0 }}>
          <h2 className="vt-display" style={{ fontSize: 20, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.03em" }}>{title}</h2>
          <button className="vt-btn vt-cut-sm" style={{ padding: 6 }} onClick={onClose} aria-label="Fermer"><X size={16} /></button>
        </div>
        {subheader && <div style={{ flexShrink: 0, borderBottom: "1px solid var(--line)" }}>{subheader}</div>}
        <div className="vt-scroll" style={{ padding: 20, overflowY: "auto", flex: "1 1 auto", minHeight: 0 }}>{children}</div>
        {footer && (
          <div style={{ flexShrink: 0, borderTop: "1px solid var(--line)", padding: "12px 20px", background: "var(--panel)" }}>{footer}</div>
        )}
      </div>
    </div>
  );
}

export function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div className="vt-label" style={{ marginBottom: 5 }}>{label}</div>
      {children}
    </div>
  );
}

// Tête de l'agent si une image a été ajoutée, sinon son nom (pour rester lisible)
export function AgentFace({ agent, teamLogos, size = 28 }) {
  const image = teamLogos[agentLogoKey(agent)];
  if (!image) return <span className="vt-display" style={{ fontWeight: 600, fontSize: 13 }}>{agent}</span>;
  return <img src={image} alt={agent} title={agent} style={{ width: size, height: size, objectFit: "cover", border: "1px solid var(--line)", flexShrink: 0 }} />;
}

function ConfirmDialog({ title, message, items = [], confirmLabel = "Confirmer", cancelLabel = "Annuler", danger = false, onAnswer }) {
  const confirmRef = useRef(null);
  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") onAnswer(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onAnswer]);
  return (
    <div className="vt-overlay" style={{ zIndex: 70 }} onMouseDown={(e) => { if (e.target === e.currentTarget) onAnswer(false); }}>
      <div role="alertdialog" aria-modal="true" aria-label={title} className="vt-panel vt-cut" style={{ width: "100%", maxWidth: 440, borderTop: `3px solid ${danger ? "var(--red)" : "var(--gold)"}` }}>
        <div style={{ padding: "18px 20px 6px", display: "flex", gap: 12, alignItems: "flex-start" }}>
          <AlertTriangle size={20} color={danger ? "var(--red)" : "var(--gold)"} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ minWidth: 0 }}>
            <h2 className="vt-display" style={{ fontSize: 18, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.03em", marginBottom: 6 }}>{title}</h2>
            {message && <div style={{ fontSize: 13, color: "var(--text-dim)", lineHeight: 1.5 }}>{message}</div>}
            {items.length > 0 && (
              <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
                {items.map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            )}
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "14px 20px 18px" }}>
          <button className="vt-btn vt-cut-sm" onClick={() => onAnswer(false)}>{cancelLabel}</button>
          <button ref={confirmRef} className="vt-btn vt-btn-primary vt-cut-sm" onClick={() => onAnswer(true)}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

// Fournit useConfirm() à toute l'application et affiche la fenêtre de confirmation
export function ConfirmHost({ children }) {
  const [request, setRequest] = useState(null);
  const ask = useCallback((options) => new Promise((resolve) => setRequest({ ...options, resolve })), []);
  const answer = useCallback((value) => {
    setRequest((current) => { current?.resolve(value); return null; });
  }, []);
  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {request && <ConfirmDialog {...request} onAnswer={answer} />}
    </ConfirmContext.Provider>
  );
}
