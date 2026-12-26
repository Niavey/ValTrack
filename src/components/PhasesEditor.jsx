// Éditeur des phases d'un tournoi (fenêtres « Nouveau tournoi » et « Modifier ») : liste ordonnée
// de phases (poules, suisse, élimination) avec leurs réglages, modèles en un clic et résumé.
import { ArrowUp, ArrowDown, X, Plus } from "lucide-react";
import { Field } from "./ui.jsx";
import { PHASE_TYPES, PHASE_TEMPLATES, BEST_OF, MAX_POOLS, MAX_NAME, GROUP_MODES, ELIMINATIONS, defaultPhase, phaseTitle, phaseName, phasesSummary, duplicateNames } from "../domain/phases.js";

const small = { padding: "4px 7px" };
const input = { width: "100%" };

function BestOfSelect({ value, onChange, label = "Format des matchs" }) {
  return (
    <Field label={label}>
      <select className="vt-select" style={input} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {BEST_OF.map((n) => <option key={n} value={n}>Bo{n}</option>)}
      </select>
    </Field>
  );
}
function NumberField({ label, value, min, max, onChange, placeholder }) {
  return (
    <Field label={label}>
      <input type="number" className="vt-input" style={input} min={min} max={max} value={value ?? ""} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
    </Field>
  );
}

function PhaseSettings({ phase, onChange }) {
  const set = (patch) => onChange({ ...phase, ...patch });
  if (phase.type === "groups") {
    const gsl = phase.mode === "gsl";
    return (
      <>
        <Field label="Format">
          <select className="vt-select" style={input} value={phase.mode} onChange={(e) => set({ mode: e.target.value, ...(e.target.value === "gsl" ? { qualifiers: 2 } : {}) })}>
            {GROUP_MODES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
        <NumberField label={gsl ? "Nombre de groupes" : "Nombre de poules"} value={phase.pools} min={1} max={MAX_POOLS} onChange={(v) => set({ pools: v ?? 1 })} />
        <NumberField label={phase.pools > 1 ? (gsl ? "Qualifiés par groupe" : "Qualifiés par poule") : "Qualifiés"} value={phase.qualifiers} min={0} max={32} placeholder="non précisé" onChange={(v) => set({ qualifiers: v })} />
        <BestOfSelect value={phase.bestOf} onChange={(v) => set({ bestOf: v })} />
      </>
    );
  }
  if (phase.type === "swiss") {
    return (
      <>
        <NumberField label="Victoires pour se qualifier" value={phase.wins} min={1} max={9} onChange={(v) => set({ wins: v ?? 1 })} />
        <NumberField label="Défaites pour être éliminé" value={phase.losses} min={1} max={9} onChange={(v) => set({ losses: v ?? 1 })} />
        <BestOfSelect value={phase.bestOf} onChange={(v) => set({ bestOf: v })} />
      </>
    );
  }
  const multi = phase.elimination === "double" || phase.elimination === "triple";
  const gauntlet = phase.elimination === "gauntlet";
  return (
    <>
      <Field label="Tableau">
        <select className="vt-select" style={input} value={phase.elimination} onChange={(e) => set({ elimination: e.target.value })}>
          {ELIMINATIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </Field>
      <BestOfSelect value={phase.bestOf} onChange={(v) => set({ bestOf: v })} />
      {!gauntlet && <BestOfSelect label={multi ? "Format de la grande finale" : "Format de la finale"} value={phase.finalBestOf} onChange={(v) => set({ finalBestOf: v })} />}
      {multi && <BestOfSelect label="Format de la finale du bas" value={phase.lowerFinalBestOf} onChange={(v) => set({ lowerFinalBestOf: v })} />}
      {!gauntlet && <Field label="Petite finale">
        <label style={{ display: "flex", alignItems: "center", gap: 8, height: 36, cursor: "pointer", fontSize: 14 }}>
          <input type="checkbox" checked={!!phase.thirdPlace} onChange={(e) => set({ thirdPlace: e.target.checked })} />
          Match pour la 3e place
        </label>
      </Field>}
    </>
  );
}

export function PhasesEditor({ phases, onChange }) {
  const duplicates = duplicateNames(phases);
  const update = (i, next) => onChange(phases.map((p, j) => (j === i ? next : p)));
  const move = (i, d) => {
    const next = [...phases];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        <span style={{ fontSize: 12, color: "var(--text-dim)", marginRight: 2 }}>Modèle :</span>
        {PHASE_TEMPLATES.map((tpl) => (
          <button key={tpl.id} type="button" className="vt-btn vt-cut-sm" style={{ padding: "4px 9px", fontSize: 11 }}
            onClick={() => onChange(tpl.phases.map((p) => ({ ...p })))}>{tpl.label}</button>
        ))}
      </div>

      {phases.length === 0 && <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 10 }}>Aucune phase : ajoute-en une ou choisis un modèle.</div>}
      {phases.map((p, i) => (
        <div key={i} className="vt-panel vt-cut-sm" style={{ padding: "10px 12px 0", marginBottom: 10 }} aria-label={`Phase ${i + 1}`}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
            <span className="vt-label" style={{ color: "var(--text-dim)" }}>{i + 1}.</span>
            <input className="vt-input" style={{ width: 150, padding: "5px 8px" }} maxLength={MAX_NAME} aria-label={`Nom de la phase ${i + 1}`}
              placeholder={`Phase ${i + 1}`} value={p.name || ""} onChange={(e) => update(i, { ...p, name: e.target.value })} />
            <span className="vt-display" style={{ fontWeight: 700, fontSize: 15, flex: 1, minWidth: 0 }}>{phaseTitle(p)}</span>
            <button type="button" className="vt-btn vt-cut-sm" style={small} disabled={i === 0} onClick={() => move(i, -1)} title="Monter" aria-label={`Monter la phase ${i + 1}`}><ArrowUp size={13} /></button>
            <button type="button" className="vt-btn vt-cut-sm" style={small} disabled={i === phases.length - 1} onClick={() => move(i, 1)} title="Descendre" aria-label={`Descendre la phase ${i + 1}`}><ArrowDown size={13} /></button>
            <button type="button" className="vt-btn vt-cut-sm" style={small} onClick={() => onChange(phases.filter((_, j) => j !== i))} title="Retirer" aria-label={`Retirer la phase ${i + 1}`}><X size={13} /></button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0 10px" }}>
            <PhaseSettings phase={p} onChange={(next) => update(i, next)} />
          </div>
        </div>
      ))}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
        {PHASE_TYPES.map(([type, label]) => (
          <button key={type} type="button" className="vt-btn vt-cut-sm" style={{ padding: "5px 10px", fontSize: 11 }}
            title={`Ajouter une phase « ${label} »`}
            onClick={() => onChange([...phases, defaultPhase(type)])}>
            <Plus size={12} /> {label}
          </button>
        ))}
      </div>
      {duplicates.length > 0 && (
        <div style={{ fontSize: 12, color: "var(--gold)", marginBottom: 6 }}>
          Nom utilisé par plusieurs phases : {duplicates.join(", ")}. Donne-leur des noms différents pour bien ranger les matchs.
        </div>
      )}
      {phases.some((p) => phases.filter((x) => x.type === p.type).length > 1) && (
        <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 6 }}>
          Plusieurs phases du même type : leur nom ({phases.map((p, i) => phaseName(p, i)).join(", ")}) est écrit en tête de l'étiquette de leurs matchs, par exemple « {phaseName(phases[phases.length - 1], phases.length - 1)} — Demi-finale 1 ».
        </div>
      )}
      {phases.length > 0 && (
        <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
          <span style={{ color: "var(--text)" }}>Résumé :</span> {phasesSummary(phases)}
        </div>
      )}
    </div>
  );
}
