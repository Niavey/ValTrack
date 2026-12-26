import { Loader2 } from "lucide-react";

// État des sauvegardes vers Supabase (les modifications s'affichent avant d'être enregistrées)
export function SaveStatus({ pending, failed, saved, onRetry }) {
  const base = { fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" };
  if (failed > 0) {
    return (
      <span style={{ ...base, color: "var(--red)" }} title="Une ou plusieurs modifications n'ont pas pu être enregistrées dans Supabase">
        ⚠ Non enregistré
        <button className="vt-btn vt-cut-sm" style={{ padding: "4px 8px", fontSize: 10 }} onClick={onRetry}>Réessayer</button>
      </span>
    );
  }
  if (pending > 0) {
    return <span style={{ ...base, color: "var(--text-dim)" }}><Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} /> Sauvegarde…</span>;
  }
  if (saved) return <span style={{ ...base, color: "var(--green)" }} title="Toutes les modifications sont enregistrées dans Supabase">● Enregistré</span>;
  return null;
}
