// Drapeau et nom du pays (ou de la région) d'une équipe, sous son nom.
import { Globe } from "lucide-react";
import { CountryFlag } from "./common.jsx";

const flagStyle = { display: "inline-block", width: "1.35em", height: "1em", borderRadius: 2, flexShrink: 0, backgroundSize: "cover", backgroundPosition: "center", fontSize: 11 };

export function TeamNation({ nation }) {
  if (!nation) return null;
  const icon = nation.kind === "country" ? <CountryFlag code={nation.code} style={{ fontSize: 11 }} />
    : nation.flag ? <span className={`fi fi-${nation.flag}`} style={flagStyle} aria-hidden="true" />
    : <Globe size={12} aria-hidden="true" style={{ flexShrink: 0 }} />;
  return (
    <span title={nation.kind === "region" ? `Région : ${nation.label} (joueurs de plusieurs pays)` : nation.label}
      style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-dim)", marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
      {icon}{nation.label}
    </span>
  );
}
