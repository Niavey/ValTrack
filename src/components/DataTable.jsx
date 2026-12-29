import { useProgressiveRows } from "./progressiveRows.js";
import { MoreRows } from "./progressive.jsx";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { sortRows, nextSort, isMissing } from "../domain/tableSort.js";
import { ExportButton } from "./ExportButton.jsx";
import { pct } from "./format.js";
import { ColumnPicker } from "./ColumnPicker.jsx";
import { usePageState } from "./context.jsx";
import { orderedKeys, visibleKeys, toggleKey, moveKey, readColumnPref, writeColumnPref } from "../domain/columnPrefs.js";

// Tableau commun : tri au clic sur les en-têtes (valeurs absentes toujours en bas), « — » pour
// une valeur absente, en-tête fixe et première colonne fixe quand le tableau défile.
//
// columns : [{ key, label, title?, align? ("left" | "right"), value?(row) → valeur triée
//              (par défaut row[key]), render?(row) → contenu (par défaut la valeur),
//              format?(v) → texte d'une valeur présente, sortable? (true), defaultDir? ("desc"),
//              strong?, color?(row) }]
// La première colonne reste visible quand on fait défiler le tableau sur le côté.
// exportName : affiche un bouton « Exporter » (CSV des lignes, dans l'ordre affiché) ; une colonne
// peut préciser exportLabel / exportValue(row), sinon son libellé et sa valeur triée sont utilisés ;
// exportPct (ou format pct) : part 0–1 exportée en pourcentage ; export: false ou libellé vide : non exportée.
// columnsId : bouton « Colonnes » (masquer / réordonner, réglage retenu sur l'appareil sous cet identifiant) ;
// la première colonne reste toujours visible et en tête.
const LONG_TABLE = 25; // au-delà, le tableau défile dans son cadre et garde son en-tête visible

export default function DataTable({ columns: allColumns, rows, rowKey, initialSort = null, onRowClick, empty = "Aucune donnée.", minWidth = 600, footer = null, rowStyle, label, exportName = null, columnsId = null }) {
  // tri : avec un identifiant de tableau, retrouvé en revenant sur la page
  const [localSort, setLocalSort] = useState(initialSort);
  const [pageSort, setPageSort] = usePageState(`sort:${columnsId}`, initialSort);
  const [sort, setSort] = columnsId ? [pageSort, setPageSort] : [localSort, setLocalSort];
  // colonnes choisies et ordonnées par l'utilisateur
  const [pref, setPref] = useState(() => (columnsId ? readColumnPref(columnsId) : null));
  const defaultKeys = allColumns.map((c) => c.key);
  const locked = defaultKeys.slice(0, 1);
  const updatePref = (next) => { setPref(next); writeColumnPref(columnsId, next); };
  const byKey = new Map(allColumns.map((c) => [c.key, c]));
  const columns = columnsId ? visibleKeys(defaultKeys, pref, locked).map((k) => byKey.get(k)) : allColumns;
  const hiddenSet = new Set(columnsId ? defaultKeys.filter((k) => !columns.includes(byKey.get(k))) : []);
  const sortHidden = sort && hiddenSet.has(sort.key) ? byKey.get(sort.key) : null;
  const valueOf = (col) => col.value || ((row) => row[col.key]);
  const sorted = useMemo(() => {
    // tri possible sur une colonne masquée (tri d'origine, ex. ordre des matchs)
    const col = sort && allColumns.find((c) => c.key === sort.key);
    return col ? sortRows(rows, valueOf(col), sort.dir) : rows;
  }, [rows, sort, allColumns]); // eslint-disable-line react-hooks/exhaustive-deps

  const progressive = useProgressiveRows(sorted, columnsId);
  if (!rows.length) return <div className="vt-panel vt-cut-sm" style={{ padding: 18, color: "var(--text-dim)", fontSize: 14 }}>{empty}</div>;

  const cell = (col, row) => {
    if (col.render) return col.render(row);
    const v = valueOf(col)(row);
    if (isMissing(v)) return <span style={{ color: "var(--text-dim)" }}>—</span>;
    return col.format ? col.format(v) : v;
  };
  const long = rows.length > LONG_TABLE;
  const exportColumns = columns.filter((col) => col.export !== false && (col.exportLabel || col.label)).map((col) => {
    const isShare = col.exportPct || col.format === pct; // part 0–1 → pourcentage
    // un nombre est exporté tel qu'il est affiché (même arrondi) : « 1.27 », « 287 », « 82% », « +41 »
    const shown = (v) => {
      if (typeof v !== "number" || !col.format || isShare || isMissing(v)) return v;
      const t = String(col.format(v)).replace(/[\s\u202f%]/g, "").replace(",", ".");
      return /^[+-]?\d+(\.\d+)?$/.test(t) ? Number(t) : v;
    };
    const sample = !isShare && col.format && rows.map(valueOf(col)).find((v) => typeof v === "number" && !isMissing(v));
    const isPctText = sample !== undefined && sample !== false && /%\s*$/.test(String(col.format(sample)));
    const label = col.exportLabel || (typeof col.label === "string" ? col.label : col.title || col.key);
    return {
      label: (isShare || isPctText) && !String(label).includes("%") ? `${label} (%)` : label,
      value: (row) => {
        const v = col.exportValue ? col.exportValue(row) : valueOf(col)(row);
        if (v && typeof v === "object" && !Array.isArray(v)) return ""; // contenu affiché seulement (élément) : ignoré
        return isShare && typeof v === "number" ? Math.round(v * 1000) / 10 : shown(v);
      },
    };
  });
  const table = (
    <div className="vt-panel vt-cut vt-scroll vt-dt" style={{ overflow: "auto", maxHeight: long ? "75vh" : undefined }}>
      <table aria-label={label} style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0, minWidth }}>
        <thead>
          <tr>
            {columns.map((col, i) => {
              const sortable = col.sortable !== false;
              const active = sort?.key === col.key;
              const align = col.align || (i === 0 ? "left" : "right");
              return (
                <th key={col.key} className={"vt-th" + (i === 0 ? " vt-dt-first" : "")} title={col.title}
                  aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                  style={{ padding: "10px 12px", textAlign: align, cursor: sortable ? "pointer" : "default" }}
                  onClick={sortable ? () => setSort(nextSort(sort, col.key, col.defaultDir || "desc")) : undefined}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    {col.label}
                    {active && (sort.dir === "desc" ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {progressive.visible.map((row, r) => (
            <tr key={rowKey ? rowKey(row) : r} className={onRowClick ? "vt-row" : undefined}
              style={{ cursor: onRowClick ? "pointer" : "default", ...(rowStyle ? rowStyle(row) : {}) }}
              onClick={onRowClick ? () => onRowClick(row) : undefined}>
              {columns.map((col, i) => {
                const align = col.align || (i === 0 ? "left" : "right");
                return (
                  <td key={col.key} className={(align === "right" ? "vt-mono" : "") + (i === 0 ? " vt-dt-first" : "")}
                    style={{ padding: "8px 12px", textAlign: align, whiteSpace: "nowrap", fontWeight: col.strong ? 700 : undefined, color: col.color ? col.color(row) : undefined }}>
                    {cell(col, row)}
                  </td>
                );
              })}
            </tr>
          ))}
          <MoreRows remaining={progressive.remaining} step={progressive.step} onMore={progressive.more} colSpan={columns.length} />
        </tbody>
      </table>
      {footer && <div style={{ fontSize: 11, color: "var(--text-dim)", padding: "8px 12px" }}>{footer}</div>}
    </div>
  );
  if (!exportName && !columnsId) return table;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
        {sortHidden && <span style={{ fontSize: 12, color: "var(--text-dim)", marginRight: "auto" }}>Trié par {typeof sortHidden.label === "string" && sortHidden.label ? sortHidden.label : sortHidden.title || sortHidden.key} (colonne masquée)</span>}
        {columnsId && (
          <ColumnPicker items={orderedKeys(defaultKeys, pref, locked).map((k) => byKey.get(k))} hidden={hiddenSet} locked={locked} changed={!!pref}
            onToggle={(key) => updatePref(toggleKey(defaultKeys, pref, key, locked))}
            onMove={(key, dir) => updatePref(moveKey(defaultKeys, pref, key, dir, locked))}
            onReset={() => updatePref(null)} />
        )}
        {exportName && <ExportButton name={exportName} columns={exportColumns} rows={sorted} />}
      </div>
      {table}
    </div>
  );
}
