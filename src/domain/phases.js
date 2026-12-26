// Phases d'un tournoi : liste ordonnée réglée dans « Modifier » le tournoi, autant de phases
// de chaque type que voulu (ex. Phase 1 élimination puis Phase 2 élimination).
//   poules       { type: "groups", name, mode: roundrobin | double | gsl, pools, qualifiers, bestOf }
//   suisse       { type: "swiss", name, wins, losses, bestOf }
//   élimination  { type: "bracket", name, elimination: auto | single | double | triple | gauntlet,
//                  bestOf, finalBestOf, lowerFinalBestOf, thirdPlace }
// Enregistrées dans tournament.format.phases ; les anciens champs (groups, doubleElim, bracket)
// restent remplis pour les tournois et versions qui ne connaissent pas les phases.
//
// Identifiant permanent : chaque phase enregistrée a un id (format.phases[i].id) qui ne change
// ni au renommage ni au déplacement. Un match qui porte cet id (colonne matches.phase_id, script
// supabase/etape-phases.sql) va dans cette phase quelle que soit son étiquette ; une phase
// supprimée laisse ses matchs « non classés ».
// Sans id (anciens matchs, script non exécuté) : le nom de la phase en tête de l'étiquette
// (« Phase 2 — Demi-finale 1 », « Play-in — Poule A — Ouverture 1 ») ; sans nom de phase,
// le match va dans la première phase de son type (poules, suisse, élimination).
import { BRACKET_FORMATS, bracketFormatOf, parseStage, phaseOptions, phaseLabel, phaseOf, poolLetter } from "./bracket.js";

export const PHASE_TYPES = [
  ["groups", "Poules"],
  ["swiss", "Phase suisse"],
  ["bracket", "Élimination"],
];
export const GROUP_MODES = [
  ["roundrobin", "Round robin (chacun contre chacun)"],
  ["double", "Round robin aller-retour"],
  ["gsl", "Groupes GSL (4 équipes, double élimination)"],
];
export const ELIMINATIONS = [...BRACKET_FORMATS, ["gauntlet", "Gauntlet (échelle)"]];
export const BEST_OF = [1, 2, 3, 5];
export const MAX_POOLS = 8;
export const POOL_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];
export const MAX_NAME = 40;

const clampInt = (v, min, max, fallback) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const bestOfOr = (v, fallback) => (BEST_OF.includes(Number(v)) ? Number(v) : fallback);
const cleanName = (v) => String(v || "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
const normalize = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

export function defaultPhase(type) {
  if (type === "groups") return { type, name: "", mode: "roundrobin", pools: 2, qualifiers: 2, bestOf: 3 };
  if (type === "swiss") return { type, name: "", wins: 3, losses: 3, bestOf: 3 };
  return { type: "bracket", name: "", elimination: "single", bestOf: 3, finalBestOf: 5, lowerFinalBestOf: 3, thirdPlace: false };
}

// remet une phase dans des valeurs valides (saisie, données anciennes ou incomplètes)
const validId = (id) => (typeof id === "string" && /^[\w-]{1,40}$/.test(id) ? id : null);
export function cleanPhase(p) {
  const id = validId(p?.id);
  const phase = cleanPhaseFields(p);
  return id ? { id, ...phase } : phase;
}
function cleanPhaseFields(p) {
  const d = defaultPhase(p?.type);
  const name = cleanName(p?.name);
  if (d.type === "groups") {
    const mode = GROUP_MODES.some(([id]) => id === p.mode) ? p.mode : d.mode;
    return {
      type: "groups", name, mode, pools: clampInt(p.pools, 1, MAX_POOLS, d.pools),
      qualifiers: p.qualifiers === null || p.qualifiers === "" ? null : clampInt(p.qualifiers, 0, 32, d.qualifiers),
      bestOf: bestOfOr(p.bestOf, d.bestOf),
    };
  }
  if (d.type === "swiss") {
    return { type: "swiss", name, wins: clampInt(p.wins, 1, 9, d.wins), losses: clampInt(p.losses, 1, 9, d.losses), bestOf: bestOfOr(p.bestOf, d.bestOf) };
  }
  const elimination = ELIMINATIONS.some(([id]) => id === p?.elimination) ? p.elimination : d.elimination;
  const bestOf = bestOfOr(p?.bestOf, d.bestOf);
  return {
    type: "bracket", name, elimination, bestOf,
    finalBestOf: bestOfOr(p?.finalBestOf, d.finalBestOf),
    lowerFinalBestOf: bestOfOr(p?.lowerFinalBestOf, bestOf),
    thirdPlace: !!p?.thirdPlace,
  };
}

const bracketPhase = (patch) => ({ ...defaultPhase("bracket"), ...patch });
// modèles proposés (inspirés des formats réels : VCT Masters, Champions, ligues, qualifications)
export const PHASE_TEMPLATES = [
  { id: "masters", label: "Masters (suisse + double élim.)", phases: [
    { ...defaultPhase("swiss"), name: "Phase suisse", wins: 2, losses: 2 },
    bracketPhase({ name: "Playoffs", elimination: "double", lowerFinalBestOf: 5 }),
  ] },
  { id: "champions", label: "Champions (groupes GSL + double élim.)", phases: [
    { ...defaultPhase("groups"), name: "Phase de groupes", mode: "gsl", pools: 4, qualifiers: 2 },
    bracketPhase({ name: "Playoffs", elimination: "double", lowerFinalBestOf: 5 }),
  ] },
  { id: "league", label: "Ligue (round robin + élimination)", phases: [
    { ...defaultPhase("groups"), name: "Saison régulière", pools: 1, qualifiers: 4 },
    bracketPhase({ name: "Playoffs" }),
  ] },
  { id: "groups-single", label: "Poules + élimination", phases: [defaultPhase("groups"), defaultPhase("bracket")] },
  { id: "playin", label: "Play-in + poules + élimination", phases: [
    { ...defaultPhase("groups"), name: "Play-in", mode: "gsl", pools: 2, qualifiers: 2 },
    { ...defaultPhase("groups"), name: "Poules" },
    bracketPhase({ name: "Playoffs" }),
  ] },
  { id: "two-brackets", label: "Deux phases d'élimination", phases: [
    bracketPhase({ name: "Phase 1" }),
    bracketPhase({ name: "Phase 2", elimination: "double", lowerFinalBestOf: 5 }),
  ] },
  { id: "qualifier", label: "Qualif (double élim.)", phases: [bracketPhase({ elimination: "double" })] },
  { id: "single", label: "Élimination seule", phases: [defaultPhase("bracket")] },
];

// phases réglées du tournoi ; sinon déduites de l'ancien format (poules oui/non, format de phase finale)
export function hasConfiguredPhases(t) {
  return Array.isArray(t?.format?.phases) && t.format.phases.length > 0;
}
export function phasesOf(t) {
  if (hasConfiguredPhases(t)) return t.format.phases.map(cleanPhase);
  const out = [];
  if (t?.format?.groups) out.push({ type: "groups", name: "", mode: "roundrobin", pools: 1, qualifiers: null, bestOf: 3 });
  out.push({ type: "bracket", name: "", elimination: bracketFormatOf(t), bestOf: 3, finalBestOf: 3, lowerFinalBestOf: 3, thirdPlace: false });
  return out;
}

// identifiant d'une nouvelle phase
export const newPhaseId = () => `ph_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
// phases avec un identifiant chacune (unique) : les phases sans id en reçoivent un
export function withPhaseIds(phases) {
  const seen = new Set();
  return phases.map((p) => {
    let id = validId(p.id);
    while (!id || seen.has(id)) id = newPhaseId();
    seen.add(id);
    return id === p.id ? p : { ...p, id };
  });
}

// format à enregistrer : phases + anciens champs tenus à jour (première phase d'élimination)
export function formatFromPhases(phases) {
  const clean = withPhaseIds(phases.map(cleanPhase));
  const bracket = clean.find((p) => p.type === "bracket");
  const elimination = !bracket || bracket.elimination === "gauntlet" ? "auto" : bracket.elimination;
  return {
    groups: clean.some((p) => p.type === "groups"),
    doubleElim: elimination === "double" || elimination === "triple",
    bracket: elimination,
    phases: clean,
  };
}

// ---------- noms, titres, résumés ----------
export const phaseName = (p, i) => p.name || `Phase ${i + 1}`;

const ELIM_SHORT = { auto: "élimination", single: "simple élim.", double: "double élim.", triple: "middle bracket", gauntlet: "gauntlet" };
const ELIM_LONG = { auto: "Élimination (format d'après les étiquettes)", single: "Simple élimination", double: "Double élimination", triple: "Élimination avec middle bracket", gauntlet: "Gauntlet (échelle)" };

export function phaseTitle(p) {
  if (p.type === "groups") {
    if (p.mode === "gsl") return p.pools > 1 ? `Groupes GSL (${p.pools})` : "Groupe GSL";
    const rr = p.mode === "double" ? " aller-retour" : "";
    return p.pools > 1 ? `Poules${rr} (${p.pools})` : `Poule unique${rr}`;
  }
  if (p.type === "swiss") return "Phase suisse";
  return ELIM_LONG[p.elimination] || "Élimination";
}
// titre affiché d'une phase : « Phase 2 — Double élimination », « Play-in — Groupes GSL (2) »
export const phaseHeading = (p, i) => `${phaseName(p, i)} — ${phaseTitle(p)}`;

// description d'une phase : « 2 poules, 2 qualifiés par poule, Bo3 »
export function phaseDetail(p) {
  if (p.type === "groups") {
    const word = p.mode === "gsl" ? "groupe" : "poule";
    const pools = p.pools > 1 ? `${p.pools} ${word}s${p.mode === "gsl" ? " GSL de 4" : ""}` : `${word} unique${p.mode === "gsl" ? " GSL de 4" : ""}`;
    const q = p.qualifiers ? `, ${p.qualifiers} qualifié${p.qualifiers > 1 ? "s" : ""}${p.pools > 1 ? ` par ${word}` : ""}` : "";
    return `${pools}${p.mode === "double" ? " aller-retour" : ""}${q}, Bo${p.bestOf}`;
  }
  if (p.type === "swiss") return `qualifiée à ${p.wins} victoire${p.wins > 1 ? "s" : ""}, éliminée à ${p.losses} défaite${p.losses > 1 ? "s" : ""}, Bo${p.bestOf}`;
  const multi = p.elimination === "double" || p.elimination === "triple";
  const final = p.elimination !== "gauntlet" && p.finalBestOf !== p.bestOf ? `, ${multi ? "grande finale" : "finale"} Bo${p.finalBestOf}` : "";
  const lower = multi && p.lowerFinalBestOf !== p.bestOf ? `, finale du bas Bo${p.lowerFinalBestOf}` : "";
  return `${ELIM_SHORT[p.elimination] || "élimination"}, Bo${p.bestOf}${final}${lower}${p.thirdPlace && p.elimination !== "gauntlet" ? ", petite finale" : ""}`;
}

// résumé d'une liste de phases : « Phase 1 : simple élim., Bo3 → Phase 2 : double élim., Bo3 »
export const phasesSummary = (phases) => phases.map((p, i) => `${phaseName(p, i)} : ${phaseDetail(p)}`).join(" → ");

// étiquettes courtes de l'en-tête du tournoi (sans doublon)
export function formatTags(t) {
  const tags = phasesOf(t).map((p) => {
    if (p.type === "groups") return p.mode === "gsl" ? "Groupes GSL" : p.pools > 1 ? `${p.pools} poules` : "Poules";
    if (p.type === "swiss") return `Suisse ${p.wins}-${p.losses}`;
    return p.elimination === "auto" ? null : ELIM_SHORT[p.elimination].replace(/^./, (c) => c.toUpperCase());
  }).filter(Boolean);
  return [...new Set(tags)];
}

// première phase de chaque type (null si le tournoi n'en a pas)
export const groupsPhaseOf = (t) => phasesOf(t).find((p) => p.type === "groups") || null;
export const swissPhaseOf = (t) => phasesOf(t).find((p) => p.type === "swiss") || null;

// ---------- rattachement d'un match à sa phase ----------
// type de phase d'après l'étiquette seule (sans nom de phase)
export function labelType(label) {
  const stage = parseStage(label).stage;
  return stage === "group" ? "groups" : stage === "swiss" ? "swiss" : "bracket";
}

// noms de phase en double (à éviter : le rattachement des matchs se fait alors au type de l'étape)
export function duplicateNames(phases) {
  const seen = new Map();
  phases.forEach((p, i) => { const n = normalize(phaseName(p, i)); seen.set(n, (seen.get(n) || 0) + 1); });
  return [...new Set(phases.map((p, i) => phaseName(p, i)).filter((n) => seen.get(normalize(n)) > 1))];
}

// le nom de la phase est-il écrit dans l'étiquette de ses matchs ?
// oui s'il y a plusieurs phases du même type, ou pour un gauntlet (« Match 1 » seul ne dit rien)
export function needsPrefix(phases, i) {
  const p = phases[i];
  if (!p) return false;
  if (p.type === "bracket" && p.elimination === "gauntlet") return true;
  return phases.filter((x) => x.type === p.type).length > 1;
}

// retire de raw le préfixe dont la forme normalisée est name (espaces multiples, accents, casse ignorés)
function stripName(raw, name) {
  const text = raw.trimStart();
  let i = 0, j = 0;
  while (j < name.length && i < text.length) {
    if (name[j] === " ") { while (i < text.length && /\s/.test(text[i])) i += 1; j += 1; continue; }
    if (normalize(text[i]) !== name[j]) break;
    i += 1; j += 1;
  }
  return text.slice(i);
}

// phase d'un match : { index (null si aucune), inner (étiquette sans le nom de phase), prefixed }
// phaseId : identifiant enregistré sur le match ; prioritaire quand il désigne une phase existante,
// sinon (phase supprimée) le match n'est rattaché à aucune phase
export function matchPhaseOf(phases, label, phaseId = null) {
  if (phaseId) {
    const index = phases.findIndex((p) => p.id === phaseId);
    if (index < 0) return { index: null, inner: String(label || ""), prefixed: false, linked: false, lost: true };
    // ancien préfixe « Nom de phase — » encore présent : retiré s'il désigne bien cette phase
    const byName = matchPhaseByLabel(phases, label);
    const prefixed = byName.prefixed && byName.index === index;
    return { index, inner: prefixed ? byName.inner : String(label || ""), prefixed, linked: true };
  }
  return matchPhaseByLabel(phases, label);
}
function matchPhaseByLabel(phases, label) {
  const raw = String(label || "");
  const norm = normalize(raw);
  // phases dont le nom ouvre l'étiquette (le plus long l'emporte : « Phase 10 » avant « Phase 1 »)
  const found = [];
  phases.forEach((p, i) => {
    const name = normalize(phaseName(p, i));
    if (!name || !norm.startsWith(name)) return;
    const rest = norm.slice(name.length);
    if (rest && !/^\s*[—–\-:·|]/.test(rest)) return;
    found.push({ index: i, len: name.length, rest });
  });
  const longest = Math.max(0, ...found.map((f) => f.len));
  const tied = found.filter((f) => f.len === longest);
  // même nom pour deux phases (« Phase 2 » par défaut et une phase nommée « Phase 2 ») :
  // celle dont le type correspond à l'étape écrite, puis celle nommée explicitement
  const best = tied.find((f) => phases[f.index].type === labelType(f.rest.replace(/^\s*[—–\-:·|]\s*/, "")))
    || tied.find((f) => phases[f.index].name) || tied[0];
  if (best) {
    // retire le nom et le séparateur de l'étiquette d'origine (accents et casse conservés)
    const inner = stripName(raw, normalize(phaseName(phases[best.index], best.index))).replace(/^\s*[—–\-:·|]\s*/, "").trim();
    return { index: best.index, inner, prefixed: true };
  }
  const type = labelType(raw);
  const index = phases.findIndex((p) => p.type === type);
  return { index: index >= 0 ? index : null, inner: raw, prefixed: false };
}

// matchs de chaque phase (étiquette sans le nom de phase) et matchs rattachés à aucune
export function splitMatchesByPhase(t) {
  const phases = phasesOf(t);
  const byPhase = phases.map(() => []);
  const orphans = [];
  const lostMatches = []; // rattachés à une phase supprimée : affichés comme non classés
  (t.matches || []).forEach((m) => {
    const { index, inner, lost } = matchPhaseOf(phases, m.label, m.phaseId);
    if (lost) lostMatches.push(m);
    else if (index === null) orphans.push(m);
    else byPhase[index].push({ ...m, label: inner, fullLabel: m.label });
  });
  return { phases, byPhase, orphans, lostMatches };
}

// ---------- éditeur de match ----------
// rôles d'un match dans un groupe GSL
export const GSL_ROLES = ["gsl-opening", "gsl-winners", "gsl-elimination", "gsl-decider"];
export function gslRoleOf(label) {
  const s = normalize(label);
  if (/\b(ouverture|opening|initial)/.test(s)) return "gsl-opening";
  if (/\b(decisif|decider|barrage)/.test(s)) return "gsl-decider";
  if (/\b(gagnants?|winners?|vainqueurs?)\b/.test(s)) return "gsl-winners";
  if (/\b(elimination|perdants?|losers?)\b/.test(s)) return "gsl-elimination";
  return null;
}

function optionsForPhase(p) {
  if (p.type === "groups") return p.mode === "gsl" ? phaseOptions("gsl-only") : phaseOptions("groups-only");
  if (p.type === "swiss") return phaseOptions("swiss-only");
  if (p.elimination === "gauntlet") return phaseOptions("gauntlet-only");
  return phaseOptions(p.elimination).filter((o) => o.id !== "group" && (p.thirdPlace || o.id !== "third" || p.elimination === "auto"));
}

// menu « Phase » : un groupe d'options par phase du tournoi
//   [{ index, label (titre du groupe), options: [{ value "index|id", id, title, numbered }] }]
export function matchPhaseMenu(t) {
  if (!hasConfiguredPhases(t)) {
    const options = phaseOptions(bracketFormatOf(t)).concat(phaseOptions("swiss-only"));
    return [{ index: null, label: "", options: options.map((o) => ({ ...o, value: `|${o.id}` })) }];
  }
  const phases = phasesOf(t);
  return phases.map((p, i) => ({
    index: i, label: phaseHeading(p, i),
    options: optionsForPhase(p).map((o) => ({ ...o, value: `${i}|${o.id}` })),
  }));
}

// phase du menu correspondant à une étiquette : { value, index, id, n, pool }
export function resolveMatchPhase(t, label, phaseId = null) {
  if (!hasConfiguredPhases(t)) {
    const ph = phaseOf(label);
    return { ...ph, index: null, value: ph.id ? `|${ph.id}` : "" };
  }
  const phases = phasesOf(t);
  const { index, inner } = matchPhaseOf(phases, label, phaseId);
  if (index === null || !String(label || "").trim()) return { index, id: null, n: null, pool: "", value: "" };
  const p = phases[index];
  let ph;
  if (p.type === "bracket" && p.elimination === "gauntlet") {
    const n = normalize(inner).match(/(\d+)\s*$/);
    ph = { id: "gauntlet", n: n ? Number(n[1]) : null, pool: "" };
  } else if (p.type === "groups" && p.mode === "gsl") {
    const role = gslRoleOf(inner);
    const n = role === "gsl-opening" ? normalize(inner).match(/(\d+)\s*$/) : null;
    ph = { id: role, n: n ? Number(n[1]) : null, pool: poolLetter(inner) };
  } else {
    ph = phaseOf(inner);
  }
  const valid = optionsForPhase(p).some((o) => o.id === ph.id);
  return { ...ph, pool: ph.pool || "", index, value: valid ? `${index}|${ph.id}` : "" };
}

// étiquette produite par le menu : nom de phase (si nécessaire) + étape ;
// linkById : le match enregistrera l'identifiant de sa phase, le nom n'est alors plus utile
export function matchLabelFor(t, index, id, n, pool = "", linkById = false) {
  const inner = phaseLabel(id, n, pool);
  if (index === null || index === undefined || !hasConfiguredPhases(t)) return inner;
  const phases = phasesOf(t);
  if (linkById && phases[index]?.id) return inner;
  return needsPrefix(phases, index) ? `${phaseName(phases[index], index)} — ${inner}` : inner;
}
// identifiant de la phase n° index (null sans phases réglées ou phase pas encore enregistrée)
export function phaseIdAt(t, index) {
  if (index === null || index === undefined || !hasConfiguredPhases(t)) return null;
  return phasesOf(t)[index]?.id || null;
}

// matchs à rattacher par identifiant : phase actuelle de chaque match (d'après son id ou son
// étiquette) → identifiant de la même phase dans phaseIds (phases dans le même ordre, ids attribués).
// Renvoie les matchs modifiés seulement.
export function attachMatchesToPhases(t, phaseIds) {
  if (!hasConfiguredPhases(t)) return [];
  const phases = phasesOf(t);
  return (t.matches || []).flatMap((m) => {
    const { index } = matchPhaseOf(phases, m.label, m.phaseId);
    const id = index === null ? null : phaseIds[index];
    return id && id !== m.phaseId ? [{ ...m, phaseId: id }] : [];
  });
}

// poules proposées dans l'éditeur de match pour une phase (toutes sans phases réglées)
export function poolChoices(t, index = null) {
  if (!hasConfiguredPhases(t)) return POOL_LETTERS;
  const phases = phasesOf(t);
  const p = index !== null && index !== undefined ? phases[index] : phases.find((x) => x.type === "groups");
  if (!p || p.type !== "groups") return [];
  return p.pools > 1 ? POOL_LETTERS.slice(0, p.pools) : [];
}

// format (nombre de maps) d'un match d'après son étiquette : 1, 2, 3, 5, ou null si inconnu
export function bestOfFor(t, label, phaseId = null) {
  if (!hasConfiguredPhases(t) || !String(label || "").trim()) return null;
  const phases = phasesOf(t);
  const { index, inner } = matchPhaseOf(phases, label, phaseId);
  if (index === null) return null;
  const p = phases[index];
  if (p.type !== "bracket" || p.elimination === "gauntlet") return p.bestOf;
  const s = parseStage(inner);
  const multi = p.elimination === "double" || p.elimination === "triple";
  if (s.grand || (s.stage === "final" && (!s.side || !multi))) return p.finalBestOf;
  if (multi && s.stage === "final" && s.side === "lower") return p.lowerFinalBestOf;
  return p.bestOf;
}
// maps à prévoir pour un BoN : le nombre de maps gagnantes (2 pour un Bo3, 2 pour un Bo2)
export const mapsToWin = (bestOf) => (bestOf === 2 ? 2 : Math.ceil(bestOf / 2));
