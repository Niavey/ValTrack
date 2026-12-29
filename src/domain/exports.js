// Export des données : tableaux en CSV (ouverts directement par Excel / LibreOffice en
// français : point-virgule, virgule décimale, accents conservés) et sauvegarde complète en JSON.

import { statPctValue } from "./stats.js";
export const CSV_SEPARATOR = ";";
const BOM = "\uFEFF"; // indique l'UTF-8 à Excel (accents)

// texte d'une cellule : nombres à la française, valeurs vides, protection des formules
export function csvCell(value) {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    const rounded = Math.round(value * 10000) / 10000; // pas de 0.30000000000000004
    return String(rounded).replace(".", ",");
  }
  if (typeof value === "boolean") return value ? "oui" : "non";
  let text = Array.isArray(value) ? value.join(", ") : String(value);
  // une cellule qui commence par = + @ serait lue comme une formule par le tableur
  if (/^[=+@\t\r]/.test(text)) text = `'${text}`;
  if (/[";\n\r]/.test(text) || text !== text.trim()) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

// columns : [{ label, value(row) }] ; renvoie le contenu du fichier
export function toCsv(columns, rows) {
  const lines = [columns.map((c) => csvCell(c.label)).join(CSV_SEPARATOR)];
  rows.forEach((row) => lines.push(columns.map((c) => csvCell(c.value(row))).join(CSV_SEPARATOR)));
  return BOM + lines.join("\r\n") + "\r\n";
}

// nom de fichier lisible : « valtrack-classement-2026-12-26.csv »
export function exportFileName(name, ext, date = new Date()) {
  const slug = String(name || "export").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "export";
  const day = date.toISOString().slice(0, 10);
  return `valtrack-${slug}-${day}.${ext}`;
}

// sauvegarde complète : tout ce qui est chargé dans l'application
export const BACKUP_VERSION = 1;
export function buildBackup({ players = [], tournaments = [], teamLogos = {}, organizations = [], hiddenTeams = [], gameSettings = null }, date = new Date()) {
  return {
    app: "ValTrack",
    version: BACKUP_VERSION,
    exportedAt: date.toISOString(),
    counts: {
      players: players.length,
      tournaments: tournaments.length,
      matches: tournaments.reduce((s, t) => s + (t.matches || []).length, 0),
      organizations: organizations.length,
    },
    data: { players, tournaments, teamLogos, organizations, hiddenTeams, gameSettings },
  };
}

// valeur d'une stat de joueur pour le tableur : nombre arrondi comme à l'écran, % en 0–100
export function statExportValue(v, field) {
  if (v === "" || v === undefined || v === null) return null;
  let n = Number(String(v).replace(",", "."));
  if (!Number.isFinite(n)) return null;
  if (field.suffix === "%") n = statPctValue(field, n);
  const f = 10 ** (field.decimals ?? 2);
  return Math.round(n * f) / f;
}
