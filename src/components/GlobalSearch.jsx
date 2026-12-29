// Recherche globale (joueurs, équipes, tournois, agents, maps).
import { useState, useEffect, useMemo, useRef } from "react";
import { Search } from "lucide-react";
import { computeTeamElo } from "../domain/elo.js";
import { ROLES, getAgents, getMaps } from "../domain/valorant.js";
import { currentTeam, isFreeAgent } from "../domain/stats.js";
import { searchKey, searchItems } from "../domain/search.js";

// ---------- recherche globale (Ctrl+K / ⌘K) ----------
const GROUP_LABELS = { Joueur: "Joueurs", "Équipe": "Équipes", Tournoi: "Tournois", Agent: "Agents", Map: "Maps" };
export function GlobalSearch({ players, tournaments, organizations, onNavigate, gameDataVersion }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const boxRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); inputRef.current?.focus(); setOpen(true); }
    };
    const onClick = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, []);

  // tout ce qu'on peut chercher, recalculé seulement quand les données changent
  const entries = useMemo(() => [
    ...players.map((p) => ({ type: "Joueur", label: p.name, hint: currentTeam(p) || (isFreeAgent(p) ? "Agent libre" : ""), view: { name: "player", id: p.id } })),
    ...computeTeamElo(tournaments, undefined, organizations, players).map((t) => ({ type: "Équipe", label: t.name, hint: `${Math.round(t.elo)} Elo`, view: { name: "team", key: t.key } })),
    ...tournaments.map((t) => ({ type: "Tournoi", label: t.name, hint: [t.type, t.date].filter(Boolean).join(" · "), view: { name: "tournament", id: t.id } })),
    ...getAgents().map((a) => ({ type: "Agent", label: a.name, hint: ROLES[a.role]?.label || "", view: { name: "agent", agent: a.name } })),
    ...getMaps().map((m) => ({ type: "Map", label: m, hint: "", view: { name: "map", map: m } })),
  // noms normalisés une seule fois (pas à chaque touche tapée)
  ].map((e) => ({ ...e, __searchKey: searchKey(e.label) })), [players, tournaments, organizations, gameDataVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = searchKey(query);
  // résultats regroupés par type (Joueurs, Équipes…), le groupe du meilleur résultat en premier ;
  // tolère une faute de frappe à partir de 4 lettres
  const results = useMemo(() => {
    if (!q) return [];
    const found = searchItems(entries, q, (e) => e.label, 10);
    const order = [...new Set(found.map((e) => e.type))];
    return order.flatMap((type) => found.filter((e) => e.type === type));
  }, [entries, q]);

  const go = (entry) => {
    if (!entry) return;
    onNavigate(entry.view);
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div ref={boxRef} style={{ position: "relative", flex: "1 1 260px", maxWidth: 420 }}>
      <div className="vt-panel vt-cut-sm" style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 10px" }}>
        <Search size={14} color="#8792A0" />
        <input
          ref={inputRef}
          value={query}
          placeholder="Rechercher un joueur, une équipe, un agent…"
          aria-label="Recherche globale"
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
            if (e.key === "Enter") go(results[active]);
            if (e.key === "Escape") { setOpen(false); e.currentTarget.blur(); }
          }}
          style={{ background: "none", border: "none", outline: "none", color: "var(--text)", fontSize: 13, width: "100%", minWidth: 0 }}
        />
        <span className="vt-mono" style={{ fontSize: 10, color: "var(--text-dim)", border: "1px solid var(--line)", padding: "1px 5px", whiteSpace: "nowrap" }}>Ctrl K</span>
      </div>
      {open && q && (
        <div className="vt-panel vt-cut-sm" role="listbox" style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 40, padding: 4, boxShadow: "0 10px 30px rgba(0,0,0,0.45)" }}>
          {results.length === 0 ? (
            <div style={{ padding: "10px 12px", fontSize: 13, color: "var(--text-dim)" }}>Aucun résultat.</div>
          ) : results.map((r, i) => (<div key={r.type + r.label + i}>
            {(i === 0 || results[i - 1].type !== r.type) && (
              <div className="vt-label" style={{ fontSize: 10, padding: i ? "8px 12px 2px" : "4px 12px 2px" }}>{GROUP_LABELS[r.type] || r.type}</div>
            )}
            <div role="option" aria-selected={i === active}
              onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); go(r); }}
              style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "8px 12px", cursor: "pointer", background: i === active ? "var(--panel-raised)" : "transparent" }}>
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <span className="vt-display" style={{ fontWeight: 600 }}>{r.label}</span>
                {r.hint && <span style={{ fontSize: 12, color: "var(--text-dim)", marginLeft: 8 }}>{r.hint}</span>}
              </span>
            </div>
          </div>))}
        </div>
      )}
    </div>
  );
}
