// Tri des tableaux (composant DataTable) : une valeur absente n'est jamais un 0, et reste en
// bas quel que soit le sens du tri. À égalité, l'ordre d'origine est gardé.

export const isMissing = (v) => v === null || v === undefined || v === ""
  || (typeof v === "number" && !Number.isFinite(v));

export function compareValues(a, b) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" || typeof b === "boolean") return Number(a) - Number(b);
  return String(a).localeCompare(String(b), "fr", { sensitivity: "base", numeric: true });
}

// valueOf(row) → valeur triée ; dir : "asc" ou "desc"
export function sortRows(rows, valueOf, dir = "desc") {
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, v: valueOf(row) }))
    .sort((x, y) => {
      const mx = isMissing(x.v), my = isMissing(y.v);
      if (mx || my) return mx === my ? x.index - y.index : mx ? 1 : -1;
      return sign * compareValues(x.v, y.v) || x.index - y.index;
    })
    .map((x) => x.row);
}

// Clic sur un en-tête : même colonne → sens inversé ; autre colonne → son sens par défaut
export function nextSort(current, key, defaultDir = "desc") {
  if (current?.key === key) return { key, dir: current.dir === "desc" ? "asc" : "desc" };
  return { key, dir: defaultDir };
}

// Couleur d'un écart (+ vert, − rouge, rien si nul ou absent)
export const signColor = (v) => (isMissing(v) || v === 0 ? undefined : v > 0 ? "var(--green)" : "var(--red)");
