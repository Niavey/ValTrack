// Navigation principale : barre latérale sur ordinateur (rangée par groupes), menu horizontal
// qui défile sur petit écran. items : [{ id, group, views, icon, label, onClick }]
import { Rows3, Rows4 } from "lucide-react";

const NAV_GROUPS = ["Compétition", "Analyses", "Gestion"];

const isActive = (item, view) => item.views.includes(view.name);

export function Sidebar({ items, view, brand, compact, onToggleCompact }) {
  return (
    <aside className="vt-sidebar" aria-label="Navigation principale">
      <div style={{ padding: "0 6px 6px" }}>{brand}</div>
      {NAV_GROUPS.map((group) => {
        const list = items.filter((i) => i.group === group);
        if (!list.length) return null;
        return (
          <div key={group}>
            <div className="vt-side-group">{group}</div>
            {list.map((item) => (
              <button key={item.id} type="button" className="vt-side-link" onClick={item.onClick} aria-current={isActive(item, view) ? "page" : undefined}>
                {item.icon} {item.label}
              </button>
            ))}
          </div>
        );
      })}
      <div style={{ marginTop: "auto", paddingTop: 16 }}>
        <div className="vt-side-group">Affichage des tableaux</div>
        <DensityToggle compact={compact} onToggle={onToggleCompact} />
      </div>
    </aside>
  );
}

export function DensityToggle({ compact, onToggle, style }) {
  return (
    <div style={{ display: "flex", gap: 4, padding: "2px 6px", ...style }} role="group" aria-label="Densité des tableaux">
      {[[false, "Confortable", <Rows3 key="i" size={13} />], [true, "Compact", <Rows4 key="i" size={13} />]].map(([value, label, icon]) => (
        <button key={label} type="button" className="vt-btn vt-cut-sm" aria-pressed={compact === value} onClick={() => onToggle(value)}
          style={{ flex: 1, justifyContent: "center", padding: "5px 6px", fontSize: 11, background: compact === value ? "var(--panel-raised)" : "transparent", borderColor: compact === value ? "var(--steel)" : "var(--line)" }}>
          {icon} {label}
        </button>
      ))}
    </div>
  );
}

export function TopNav({ items, view }) {
  return (
    <nav className="vt-nav vt-scroll" style={{ display: "flex", gap: 8, marginBottom: 22, overflowX: "auto", paddingBottom: 2 }}>
      {items.map((item) => {
        const active = isActive(item, view);
        return (
          <button key={item.id} className="vt-btn vt-cut-sm" onClick={item.onClick} aria-current={active ? "page" : undefined}
            style={{ flexShrink: 0, background: active ? "var(--panel-raised)" : "var(--panel)", borderColor: active ? "var(--steel)" : "var(--line)" }}>
            {item.icon} {item.label}
          </button>
        );
      })}
    </nav>
  );
}
