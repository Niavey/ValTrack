// Page Classement des joueurs.
import { useEffect, useRef, useState, useMemo, useDeferredValue } from "react";
import { ArrowUp, ArrowDown, Crosshair, Globe } from "lucide-react";
import { STAT_FIELDS, num, fmtStat, evolutionColor, currentTeam, isFreeAgent, statCompareAsc, getLogo, countryLabel } from "../domain/stats.js";
import { CountryFlag, FreeAgentIcon } from "../components/common.jsx";
import { ExportButton } from "../components/ExportButton.jsx";
import { statExportValue } from "../domain/exports.js";

function SortHeader({ field, sortKey, sortDir, onClick, align = "right" }) {
  const active = sortKey === field.key;
  return (
    <th className="vt-th" style={{ padding: "10px 14px", textAlign: align }} onClick={() => onClick(field.key)}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
        {field.label}
        {active && (sortDir === "desc" ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
      </span>
    </th>
  );
}
// ---------- leaderboard ----------
// Vues du classement : un nombre réduit de colonnes par défaut, le tableau complet à la demande
const LEADERBOARD_PRESETS = {
  essentiel: { label: "Essentiel", keys: ["elo", "match", "rating", "acs", "kd", "kast", "fkDiff", "clutchPct"] },
  combat: { label: "Combat", keys: ["rating", "acs", "kd", "kill", "death", "fk", "fd", "multiKill"] },
  complet: { label: "Complet", keys: null }, // toutes les colonnes
};
const LEADERBOARD_PREF_KEY = "vt_leaderboard_columns_v1";
function readLeaderboardPref() {
  try {
    const raw = JSON.parse(localStorage.getItem(LEADERBOARD_PREF_KEY) || "null");
    if (raw && (LEADERBOARD_PRESETS[raw.preset] || (raw.preset === "perso" && Array.isArray(raw.keys)))) return raw;
  } catch { /* stockage indisponible : vue par défaut */ }
  return { preset: "essentiel", keys: null };
}
function ColumnPicker({ visibleKeys, onChange, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const esc = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [onClose]);
  const toggle = (key) => onChange(visibleKeys.includes(key) ? visibleKeys.filter((k) => k !== key) : STAT_FIELDS.map((f) => f.key).filter((k) => k === key || visibleKeys.includes(k)));
  return (
    <div ref={ref} className="vt-panel vt-cut-sm" style={{ position: "absolute", right: 0, top: "calc(100% + 6px)", zIndex: 20, padding: 10, width: 280, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 10px", boxShadow: "0 10px 30px rgba(0,0,0,0.45)" }}>
      {STAT_FIELDS.map((f) => (
        <label key={f.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
          <input type="checkbox" checked={visibleKeys.includes(f.key)} onChange={() => toggle(f.key)} />
          {f.label}
        </label>
      ))}
    </div>
  );
}
export function Leaderboard({ players, onOpenPlayer, query, sortKey, sortDir, onSort, teamLogos, showEvolution = true }) {
  const deferredQuery = useDeferredValue(query);
  const [pref, setPref] = useState(readLeaderboardPref);
  const [pickerOpen, setPickerOpen] = useState(false);
  const savePref = (next) => {
    setPref(next);
    try { localStorage.setItem(LEADERBOARD_PREF_KEY, JSON.stringify(next)); } catch { /* préférence non mémorisée */ }
  };
  const visibleKeys = pref.preset === "perso" ? pref.keys : (LEADERBOARD_PRESETS[pref.preset].keys || STAT_FIELDS.map((f) => f.key));
  const columns = STAT_FIELDS.filter((f) => visibleKeys.includes(f.key));

  const rows = useMemo(() => {
    const normalizedQuery = deferredQuery.trim().toLowerCase();
    const filtered = normalizedQuery
      ? players.filter((p) => p.name.toLowerCase().includes(normalizedQuery))
      : players;
    return [...filtered].sort((a, b) => {
      let compareAsc;
      if (sortKey === "name") {
        compareAsc = a.name.localeCompare(b.name, "fr", { sensitivity: "base" });
      } else if (sortKey === "nationality") {
        const an = countryLabel(a.nationality) || "￿";
        const bn = countryLabel(b.nationality) || "￿";
        compareAsc = an.localeCompare(bn, "fr", { sensitivity: "base" });
        if (compareAsc === 0) compareAsc = num(b.stats.rating) - num(a.stats.rating);
      } else {
        compareAsc = statCompareAsc(a, b, sortKey);
      }
      return sortDir === "asc" ? compareAsc : -compareAsc;
    });
  }, [players, sortKey, sortDir, deferredQuery]);

  if (players.length === 0) {
    return (
      <div className="vt-panel vt-cut" style={{ padding: 48, textAlign: "center", color: "var(--text-dim)" }}>
        <Crosshair size={28} style={{ marginBottom: 10, opacity: 0.6 }} />
        <div className="vt-display" style={{ fontSize: 20, color: "var(--text)", marginBottom: 6 }}>Aucun joueur pour le moment</div>
        <div style={{ fontSize: 14 }}>Ajoute un joueur ou importe ton tableur pour démarrer le suivi.</div>
      </div>
    );
  }

  const statSort = sortKey !== "name" && sortKey !== "nationality";
  const arrow = (key) => (sortKey === key ? (sortDir === "desc" ? <ArrowDown size={12} /> : <ArrowUp size={12} />) : null);
  const hiddenSort = statSort && !visibleKeys.includes(sortKey) ? STAT_FIELDS.find((f) => f.key === sortKey) : null;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
        <span className="vt-label" style={{ marginRight: 4 }}>Vue</span>
        {Object.entries(LEADERBOARD_PRESETS).map(([id, p]) => (
          <button key={id} className="vt-btn vt-cut-sm" style={{ padding: "5px 10px", fontSize: 11, borderColor: pref.preset === id ? "var(--steel)" : undefined, background: pref.preset === id ? "var(--panel-raised)" : "var(--panel)" }}
            onClick={() => savePref({ preset: id, keys: null })}>{p.label}</button>
        ))}
        <div style={{ position: "relative" }}>
          <button className="vt-btn vt-cut-sm" style={{ padding: "5px 10px", fontSize: 11, borderColor: pref.preset === "perso" ? "var(--steel)" : undefined, background: pref.preset === "perso" ? "var(--panel-raised)" : "var(--panel)" }}
            onClick={() => setPickerOpen((o) => !o)}>Colonnes{pref.preset === "perso" ? ` (${visibleKeys.length})` : ""}</button>
          {pickerOpen && <ColumnPicker visibleKeys={visibleKeys} onChange={(keys) => savePref({ preset: "perso", keys })} onClose={() => setPickerOpen(false)} />}
        </div>
        {hiddenSort && <span style={{ fontSize: 12, color: "var(--text-dim)" }}>Trié par {hiddenSort.label} (colonne masquée)</span>}
        <ExportButton name="classement" rows={rows} style={{ marginLeft: "auto" }} columns={[
          { label: "Rang", value: (p) => rows.indexOf(p) + 1 },
          { label: "Joueur", value: (p) => p.name },
          { label: "Équipe", value: (p) => currentTeam(p) || (isFreeAgent(p) ? "Agent libre" : "") },
          { label: "Pays", value: (p) => countryLabel(p.nationality) || "" },
          ...columns.map((f) => ({ label: f.suffix === "%" && !f.label.includes("%") ? `${f.label} (%)` : f.label, value: (p) => statExportValue(p.stats[f.key], f) })),
        ]} />
      </div>

      <div className="vt-panel vt-cut vt-scroll vt-board" style={{ overflow: "auto", maxHeight: "calc(100vh - 160px)" }}>
        <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0, minWidth: 320 + columns.length * 88 }}>
          <thead>
            <tr>
              <th className="vt-th vt-stick vt-stick-0" style={{ padding: "10px 14px", textAlign: "left", width: 56 }}>#</th>
              <th className="vt-th vt-stick vt-stick-1" style={{ padding: "10px 14px", textAlign: "left" }} onClick={() => onSort("name")} title="Clique pour changer le tri : A→Z, puis Z→A, puis par nationalité">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  Joueur {sortKey === "nationality" ? <Globe size={12} /> : arrow("name")}
                </span>
              </th>
              {columns.map((f) => (
                <SortHeader key={f.key} field={f} sortKey={sortKey} sortDir={sortDir} onClick={onSort} />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((player, i) => {
              const rank = i + 1;
              const medal = rank === 1 ? "vt-medal-1" : rank === 2 ? "vt-medal-2" : rank === 3 ? "vt-medal-3" : "";
              const logo = getLogo(teamLogos, currentTeam(player));
              return (
                <tr key={player.id} className="vt-row" style={{ cursor: "pointer", contentVisibility: "auto", containIntrinsicSize: "48px" }} onClick={() => onOpenPlayer(player.id)}>
                  <td className={"vt-display vt-mono vt-stick vt-stick-0 " + medal} style={{ padding: "12px 14px", fontSize: 18, fontWeight: 700 }}>{rank}</td>
                  <td className="vt-stick vt-stick-1" style={{ padding: "12px 14px", overflow: "hidden" }}>
                    {/* grand drapeau estompé derrière le nom (la colonne Pays sert au tri) */}
                    {player.nationality && <span className="vt-flag-row"><CountryFlag code={player.nationality} style={{ width: 46, height: 32 }} /></span>}
                    <div style={{ display: "flex", alignItems: "center", gap: 8, position: "relative" }}>
                      {rank === 1 && statSort && <span className="vt-ping" title="Meilleur sur cette colonne" />}
                      {logo ? <img src={logo} className="vt-logo" alt="" /> : isFreeAgent(player) && <FreeAgentIcon />}
                      <div style={{ minWidth: 0 }}>
                        <div className="vt-display" style={{ fontWeight: 600, fontSize: 15, whiteSpace: "nowrap" }}>{player.name}</div>
                        {currentTeam(player) ? <div style={{ fontSize: 12, color: "var(--text-dim)", whiteSpace: "nowrap" }}>{currentTeam(player)}</div> : isFreeAgent(player) && <div style={{ fontSize: 12, color: "var(--gold)", whiteSpace: "nowrap" }}>Agent libre</div>}
                      </div>
                    </div>
                  </td>
                  {columns.map((f) => (
                    <td key={f.key} className="vt-mono" style={{ padding: "12px 14px", textAlign: "right", color: (showEvolution && evolutionColor(player, f)) || "var(--text)" }}>
                      {fmtStat(player.stats[f.key], f)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
