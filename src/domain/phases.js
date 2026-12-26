// Phases d'un tournoi : liste ordonnée réglée dans « Modifier » le tournoi.
//   poules       { type: "groups", pools, qualifiers, bestOf }
//   suisse       { type: "swiss", wins, losses, bestOf }
//   élimination  { type: "bracket", elimination: auto | single | double | triple, bestOf, finalBestOf, thirdPlace }
// Enregistrées dans tournament.format.phases ; les anciens champs (groups, doubleElim, bracket)
// restent remplis pour les tournois et versions qui ne connaissent pas les phases.
import { BRACKET_FORMATS, bracketFormatOf, parseStage, phaseOptions } from "./bracket.js";

export const PHASE_TYPES = [
  ["groups", "Poules"],
  ["swiss", "Phase suisse"],
  ["bracket", "Élimination"],
];
export const BEST_OF = [1, 3, 5];
export const MAX_POOLS = 8;
export const POOL_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];

const clampInt = (v, min, max, fallback) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const bestOfOr = (v, fallback) => (BEST_OF.includes(Number(v)) ? Number(v) : fallback);

export function defaultPhase(type) {
  if (type === "groups") return { type, pools: 2, qualifiers: 2, bestOf: 3 };
  if (type === "swiss") return { type, wins: 3, losses: 3, bestOf: 3 };
  return { type: "bracket", elimination: "single", bestOf: 3, finalBestOf: 5, thirdPlace: false };
}

// remet une phase dans des valeurs valides (saisie, données anciennes ou incomplètes)
export function cleanPhase(p) {
  const d = defaultPhase(p?.type);
  if (d.type === "groups") {
    return { type: "groups", pools: clampInt(p.pools, 1, MAX_POOLS, d.pools), qualifiers: p.qualifiers === null || p.qualifiers === "" ? null : clampInt(p.qualifiers, 0, 32, d.qualifiers), bestOf: bestOfOr(p.bestOf, d.bestOf) };
  }
  if (d.type === "swiss") {
    return { type: "swiss", wins: clampInt(p.wins, 1, 9, d.wins), losses: clampInt(p.losses, 1, 9, d.losses), bestOf: bestOfOr(p.bestOf, d.bestOf) };
  }
  const elimination = BRACKET_FORMATS.some(([id]) => id === p?.elimination) ? p.elimination : d.elimination;
  return { type: "bracket", elimination, bestOf: bestOfOr(p?.bestOf, d.bestOf), finalBestOf: bestOfOr(p?.finalBestOf, d.finalBestOf), thirdPlace: !!p?.thirdPlace };
}

// modèles proposés à la création
export const PHASE_TEMPLATES = [
  { id: "groups-single", label: "Poules + élimination", phases: [defaultPhase("groups"), defaultPhase("bracket")] },
  { id: "swiss-single", label: "Suisse + élimination", phases: [defaultPhase("swiss"), { ...defaultPhase("bracket"), elimination: "double" }] },
  { id: "single", label: "Élimination seule", phases: [defaultPhase("bracket")] },
  { id: "groups-double", label: "Poules + double élimination", phases: [defaultPhase("groups"), { ...defaultPhase("bracket"), elimination: "double" }] },
];

// phases réglées du tournoi ; sinon déduites de l'ancien format (poules oui/non, format de phase finale)
export function hasConfiguredPhases(t) {
  return Array.isArray(t?.format?.phases) && t.format.phases.length > 0;
}
export function phasesOf(t) {
  if (hasConfiguredPhases(t)) return t.format.phases.map(cleanPhase);
  const out = [];
  if (t?.format?.groups) out.push({ type: "groups", pools: 1, qualifiers: null, bestOf: 3 });
  out.push({ type: "bracket", elimination: bracketFormatOf(t), bestOf: 3, finalBestOf: 3, thirdPlace: false });
  return out;
}

// format à enregistrer : phases + anciens champs tenus à jour
export function formatFromPhases(phases) {
  const clean = phases.map(cleanPhase);
  const bracket = clean.find((p) => p.type === "bracket");
  const elimination = bracket ? bracket.elimination : "auto";
  return {
    groups: clean.some((p) => p.type === "groups"),
    doubleElim: elimination === "double" || elimination === "triple",
    bracket: elimination,
    phases: clean,
  };
}

// une phase de chaque type au plus : les tableaux (poules, arbre) regroupent tous les matchs d'un type
export const canAddPhase = (phases, type) => !phases.some((p) => p.type === type);

const ELIM_SHORT = { auto: "élimination", single: "simple élim.", double: "double élim.", triple: "middle bracket" };
const ELIM_LONG = { auto: "Élimination (format d'après les étiquettes)", single: "Simple élimination", double: "Double élimination", triple: "Élimination avec middle bracket" };

export function phaseTitle(p) {
  if (p.type === "groups") return p.pools > 1 ? `Poules (${p.pools})` : "Poule unique";
  if (p.type === "swiss") return "Phase suisse";
  return ELIM_LONG[p.elimination] || "Élimination";
}

// description d'une phase : « 2 poules, 2 qualifiés chacune, Bo3 »
export function phaseDetail(p) {
  if (p.type === "groups") {
    const pools = p.pools > 1 ? `${p.pools} poules` : "poule unique";
    const q = p.qualifiers ? `, ${p.qualifiers} qualifié${p.qualifiers > 1 ? "s" : ""}${p.pools > 1 ? " par poule" : ""}` : "";
    return `${pools}${q}, Bo${p.bestOf}`;
  }
  if (p.type === "swiss") return `qualifiée à ${p.wins} victoire${p.wins > 1 ? "s" : ""}, éliminée à ${p.losses} défaite${p.losses > 1 ? "s" : ""}, Bo${p.bestOf}`;
  const final = p.finalBestOf !== p.bestOf ? `, ${p.elimination === "double" || p.elimination === "triple" ? "grande finale" : "finale"} Bo${p.finalBestOf}` : "";
  return `${(ELIM_SHORT[p.elimination] || "élimination")}, Bo${p.bestOf}${final}${p.thirdPlace ? ", petite finale" : ""}`;
}

// résumé d'une liste de phases : « 2 poules, 2 qualifiés par poule, Bo3 → simple élim., Bo3, finale Bo5 »
export const phasesSummary = (phases) => phases.map(phaseDetail).join(" → ");

// étiquettes courtes de l'en-tête du tournoi
export function formatTags(t) {
  return phasesOf(t).map((p) => {
    if (p.type === "groups") return p.pools > 1 ? `${p.pools} poules` : "Poules";
    if (p.type === "swiss") return `Suisse ${p.wins}-${p.losses}`;
    return p.elimination === "auto" ? null : ELIM_SHORT[p.elimination].replace(/^./, (c) => c.toUpperCase());
  }).filter(Boolean);
}

// réglages de la phase de poules (null si le tournoi n'en a pas)
export const groupsPhaseOf = (t) => phasesOf(t).find((p) => p.type === "groups") || null;
export const swissPhaseOf = (t) => phasesOf(t).find((p) => p.type === "swiss") || null;
export const bracketPhaseOf = (t) => phasesOf(t).find((p) => p.type === "bracket") || null;

// choix du menu « Phase » de l'éditeur de match, dans l'ordre des phases du tournoi
export function matchPhaseOptions(t) {
  if (!hasConfiguredPhases(t)) return phaseOptions(bracketFormatOf(t)).concat(phaseOptions("swiss-only"));
  const out = [];
  phasesOf(t).forEach((p) => {
    if (p.type === "groups") out.push(...phaseOptions("groups-only"));
    else if (p.type === "swiss") out.push(...phaseOptions("swiss-only"));
    else out.push(...phaseOptions(p.elimination).filter((o) => o.id !== "group" && (p.thirdPlace || o.id !== "third" || p.elimination === "auto")));
  });
  return out;
}

// poules proposées dans l'éditeur de match
export function poolChoices(t) {
  const g = groupsPhaseOf(t);
  if (!g || !hasConfiguredPhases(t)) return POOL_LETTERS;
  return g.pools > 1 ? POOL_LETTERS.slice(0, g.pools) : [];
}

// format (nombre de maps) d'un match d'après son étiquette : 1, 3, 5, ou null si inconnu
export function bestOfFor(t, label) {
  if (!hasConfiguredPhases(t) || !String(label || "").trim()) return null;
  const p = parseStage(label);
  if (p.stage === "group") return groupsPhaseOf(t)?.bestOf ?? null;
  if (p.stage === "swiss") return swissPhaseOf(t)?.bestOf ?? null;
  const b = bracketPhaseOf(t);
  if (!b) return null;
  const isFinal = p.grand || (p.stage === "final" && (!p.side || b.elimination === "single" || b.elimination === "auto"));
  return isFinal ? b.finalBestOf : b.bestOf;
}
// maps à prévoir pour un BoN : le nombre de maps gagnantes (2 pour un Bo3)
export const mapsToWin = (bestOf) => Math.ceil(bestOf / 2);
