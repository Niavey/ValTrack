// Bouton « Exporter » : télécharge un tableau en CSV (Excel / LibreOffice).
import { Download } from "lucide-react";
import { toCsv, exportFileName } from "../domain/exports.js";
import { downloadText } from "./download.js";

// columns : [{ label, value(row) }]
export function ExportButton({ name, columns, rows, label = "Exporter", style }) {
  if (!rows?.length) return null;
  return (
    <button type="button" className="vt-btn vt-cut-sm" aria-label={label || "Exporter"} title="Télécharger ce tableau (CSV, s'ouvre avec Excel ou LibreOffice)"
      style={{ padding: "5px 10px", fontSize: 11, ...style }}
      onClick={() => downloadText(exportFileName(name, "csv"), toCsv(columns, rows), "text/csv")}>
      <Download size={13} />{label ? ` ${label}` : ""}
    </button>
  );
}
