import { num } from "./stats.js";
import { isPlayedMap } from "./participation.js";
import { matchWinnerTeamId, isDraw, isWalkover, isForfeit } from "./elo.js";
import { sortTournamentMatches } from "./matchOrder.js";

// Phase finale (bracket) d'un tournoi, déduite de l'étiquette des matchs :
//   « Quart de finale 2 », « Demi-finale 1 », « Finale », « Petite finale »,
//   « Upper — Demi-finale », « Lower round 2 », « Grande finale »…
// Rien n'est stocké : renommer un match suffit à le placer ailleurs dans l'arbre.
// Le format choisi sur le tournoi (format.bracket) décide quels tableaux existent.

export const BRACKET_FORMATS = [
  ["auto", "Automatique (d'après les étiquettes)"],
  ["single", "Simple élimination"],
  ["double", "Double élimination"],
  ["triple", "Avec middle bracket (haut, milieu, bas)"],
];
export const BRACKET_FORMAT_TAG = { single: "Simple élim.", double: "Double élim.", triple: "Middle bracket" };
// ancien champ doubleElim → format de phase finale
export function bracketFormatOf(t) {
  const f = t?.format?.bracket;
  if (BRACKET_FORMATS.some(([id]) => id === f)) return f;
  return t?.format?.doubleElim ? "double" : "auto";
}

// étapes de l'arbre, dans l'ordre (round = tour numéroté, surtout dans le bas de tableau)
export const STAGES = {
  r16: { order: 1, label: "Huitièmes de finale", one: "Huitième de finale" },
  qf: { order: 2, label: "Quarts de finale", one: "Quart de finale" },
  sf: { order: 3, label: "Demi-finales", one: "Demi-finale" },
  final: { order: 4, label: "Finale", one: "Finale" },
};

export const SECTION_TITLES = { upper: "Haut de tableau", middle: "Milieu de tableau", lower: "Bas de tableau" };

const normalize = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[_—–-]+/g, " ").replace(/\s+/g, " ").trim();

// { stage: "group" | "r16" | "qf" | "sf" | "final" | "third" | "round", side: "upper" | "middle" | "lower" | null,
//   grand: true pour la grande finale, round: n° de tour (stage "round"), index: n° du match }
export function parseStage(label) {
  const s = normalize(label);
  const last = s.match(/(\d+)\s*$/);
  const index = last ? Number(last[1]) : null;
  const side = /\b(lower|losers?|lb|bas de tableau|tableau perdant|perdants?)\b/.test(s) ? "lower"
    : /\b(middle|mid|mb|milieu de tableau|milieu)\b/.test(s) ? "middle"
    : /\b(upper|winners?|ub|haut de tableau|tableau gagnant|gagnants?)\b/.test(s) ? "upper" : null;
  const base = { side, grand: false, round: null, index };
  // phase suisse (« Suisse — Ronde 2 », « Swiss R3 »)
  if (/\b(suisse|swiss)\b/.test(s)) {
    const r = s.match(/\b(?:ronde|round|tour|r)\s?(\d+)\b/);
    return { ...base, side: null, stage: "swiss", round: r ? Number(r[1]) : null };
  }
  if (/petite finale|\b3e place|\b3eme place|troisieme place|3rd place|third place|\bbronze\b/.test(s)) return { ...base, stage: "third" };
  if (/grande? finale|grand final/.test(s)) return { ...base, stage: "final", grand: true };
  if (/huitieme|\b8e de finale|\b8emes? de finale|round of 16|\br16\b|1\/8/.test(s)) return { ...base, stage: "r16" };
  if (/quart|quarter|\bqf\d*\b|1\/4/.test(s)) return { ...base, stage: "qf" };
  if (/demi|semi|\bsf\d*\b|1\/2/.test(s)) return { ...base, stage: "sf" };
  if (/\bfinale?s?\b/.test(s)) return { ...base, stage: "final" };
  // tour numéroté d'un tableau (« Lower round 2 », « UB R1 », « Tour 3 » en bas de tableau)
  const round = s.match(/\b(?:round|tour|r)\s?(\d+)\b/);
  if (side && round) return { ...base, stage: "round", round: Number(round[1]), index: null };
  return { ...base, stage: "group" };
}

export function stageLabel(p) {
  if (!p || p.stage === "group") return "Phase de groupes";
  if (p.stage === "third") return "Match pour la 3e place";
  if (p.stage === "swiss") return `Phase suisse${p.round ? ` · Ronde ${p.round}` : ""}`;
  const sideLabel = SECTION_TITLES[p.side] || "";
  const name = p.grand ? "Grande finale" : p.stage === "round" ? `Tour ${p.round}` : STAGES[p.stage].one;
  return sideLabel && !p.grand ? `${sideLabel} · ${name}` : name;
}

function matchBox(t, m) {
  const teamA = t.teams.find((x) => x.id === m.teamAId);
  const teamB = t.teams.find((x) => x.id === m.teamBId);
  let a = 0, b = 0;
  (m.mapScores || []).filter(isPlayedMap).forEach((map) => { if (num(map.a) > num(map.b)) a += 1; else b += 1; });
  const winnerId = matchWinnerTeamId(m);
  const walkover = isWalkover(m);
  const side = (team, score, id) => ({ id: team?.id || null, name: team?.name || "?", score: walkover ? (winnerId === id ? "V" : "FF") : score, winner: Boolean(winnerId) && winnerId === id });
  return {
    matchId: m.id, label: m.label, date: m.date || t.date || "",
    teamA: side(teamA, a, m.teamAId), teamB: side(teamB, b, m.teamBId),
    outcome: isDraw(m) ? "draw" : walkover ? "walkover" : isForfeit(m) ? "abandon" : null,
  };
}

// Arbre d'un tournoi :
//   sections : tableaux (haut, milieu, bas), chacun avec ses colonnes de gauche à droite,
//              les liaisons « le vainqueur de ce match rejoue dans tel match » et la position
//              verticale de chaque match (en cases) pour dessiner l'arbre
//   la grande finale est la dernière colonne du haut de tableau ; third : 3e place
// format : celui d'une phase d'élimination (sinon le format de phase finale du tournoi)
// opts.phaseWinner : vainqueur = celui du dernier match (finale ou grande finale), pour une phase
// qui n'est pas la dernière du tournoi ; sinon le vainqueur du tournoi une fois terminé
export function buildBracket(t, formatOverride = null, opts = {}) {
  const format = formatOverride && BRACKET_FORMATS.some(([id]) => id === formatOverride) ? formatOverride : bracketFormatOf(t);
  const cols = { upper: new Map(), middle: new Map(), lower: new Map() };
  const third = [];
  const grand = [];
  // tableau où ranger un match selon le format choisi
  const sectionOf = (side) => {
    if (format === "single") return "upper";
    if (format === "double" && side === "middle") return "lower";
    return side || "upper";
  };
  sortTournamentMatches(t.matches || [], t.date).forEach((m, order) => {
    const p = parseStage(m.label);
    if (p.stage === "group" || p.stage === "swiss") return;
    const box = { ...matchBox(t, m), index: p.index, order };
    if (p.stage === "third") { third.push(box); return; }
    if (p.grand) { grand.push(box); return; }
    const sec = sectionOf(p.side);
    const key = p.stage === "round" ? `round${p.round}` : p.stage;
    // tour numéroté : avant les étapes nommées
    const rank = p.stage === "round" ? p.round / 100 : STAGES[p.stage].order;
    if (!cols[sec].has(key)) cols[sec].set(key, { key, rank, title: p.stage === "round" ? `Tour ${p.round}` : STAGES[p.stage].label, matches: [] });
    cols[sec].get(key).matches.push(box);
  });
  const sorted = (map) => [...map.values()].sort((a, b) => a.rank - b.rank);
  const upper = sorted(cols.upper);
  const others = ["middle", "lower"].filter((k) => cols[k].size);
  const multi = others.length > 0 || format === "double" || format === "triple";
  if (grand.length) {
    if (multi) upper.push({ key: "grand", rank: 99, title: "Grande finale", matches: grand });
    else {
      const final = upper.find((c) => c.key === "final");
      if (final) final.matches.push(...grand);
      else upper.push({ key: "final", rank: STAGES.final.order, title: "Finale", matches: grand });
    }
  }
  const sections = [["upper", upper], ...others.map((k) => [k, sorted(cols[k])])]
    .filter(([, c]) => c.length)
    .map(([key, columns]) => layoutSection({ key, title: multi ? SECTION_TITLES[key] : "", columns }));
  let champion = t.finished && !opts.phaseWinner ? t.teams.find((x) => x.id === t.winnerTeamId) || null : null;
  if (opts.phaseWinner) {
    const lastCol = multi ? upper.find((c) => c.key === "grand") : upper.find((c) => c.key === "final");
    const last = lastCol?.matches[lastCol.matches.length - 1];
    const w = last && [last.teamA, last.teamB].find((x) => x.winner);
    champion = w ? { id: w.id, name: w.name } : null;
  }
  const count = sections.reduce((s, sec) => s + sec.columns.reduce((n, c) => n + c.matches.length, 0), 0) + third.length;
  return { format, sections, third, champion: champion ? { id: champion.id, name: champion.name } : null, count };
}

const winnerOf = (box) => (box.teamA.winner ? box.teamA.id : box.teamB.winner ? box.teamB.id : null);

// Liaisons et disposition d'un tableau.
//   links : { from, to, slot } — le vainqueur de « from » rejoue dans « to », ligne A ou B
//   pos   : matchId → { col, y } — y en cases ; un match est centré entre ceux qui l'alimentent
export function layoutSection(section) {
  const columns = section.columns.map((c) => ({ ...c, matches: [...c.matches] }));
  const links = [];
  const target = new Map();
  columns.forEach((col, ci) => col.matches.forEach((box) => {
    const w = winnerOf(box);
    if (!w) return;
    for (let cj = ci + 1; cj < columns.length; cj += 1) {
      const next = columns[cj].matches.find((x) => x.teamA.id === w || x.teamB.id === w);
      if (next) {
        const link = { from: box.matchId, to: next.matchId, slot: next.teamA.id === w ? "A" : "B" };
        links.push(link); target.set(box.matchId, link); break;
      }
    }
  }));
  // ordre des matchs : de droite à gauche, chaque match est placé à côté de celui où son vainqueur rejoue
  const rankIn = new Map();
  for (let ci = columns.length - 1; ci >= 0; ci -= 1) {
    const col = columns[ci];
    col.matches.sort((a, b) => {
      const ta = target.get(a.matchId), tb = target.get(b.matchId);
      const ra = ta ? rankIn.get(ta.to) : Infinity, rb = tb ? rankIn.get(tb.to) : Infinity;
      if (ra !== rb) return ra - rb;
      if (ta && tb && ta.slot !== tb.slot) return ta.slot < tb.slot ? -1 : 1;
      if (ci === columns.length - 1 && (a.index ?? 999) !== (b.index ?? 999)) return (a.index ?? 999) - (b.index ?? 999);
      return a.order - b.order;
    });
    col.matches.forEach((box, i) => rankIn.set(box.matchId, i));
  }
  // hauteur : de gauche à droite, centré sur les matchs qui l'alimentent, sans chevauchement
  const pos = {};
  const feeders = new Map();
  links.forEach((l) => feeders.set(l.to, [...(feeders.get(l.to) || []), l.from]));
  columns.forEach((col, ci) => {
    let prev = -1;
    col.matches.forEach((box) => {
      const ys = (feeders.get(box.matchId) || []).map((id) => pos[id]?.y).filter((y) => y !== undefined);
      const wanted = ys.length ? ys.reduce((s, y) => s + y, 0) / ys.length : prev + 1;
      const y = Math.max(wanted, prev + 1);
      pos[box.matchId] = { col: ci, y };
      prev = y;
    });
  });
  const height = Math.max(1, ...Object.values(pos).map((p) => p.y + 1));
  return { ...section, columns, links, pos, height };
}

// ---------- choix de la phase dans l'éditeur de match ----------
// id → { title (menu), numbered: "round" (n° de tour, obligatoire) | "match" (n° du match, facultatif) | null, make(n) }
const PHASES = {
  group: { title: "Phase de groupes", numbered: "match", make: (n, pool) => `${pool ? `Poule ${pool}` : "Groupe"}${n ? ` — J${n}` : ""}` },
  swiss: { title: "Phase suisse · Ronde", numbered: "round", make: (n) => `Suisse — Ronde ${n || 1}` },
  "gsl-opening": { title: "Groupe GSL · Match d'ouverture", numbered: "match", make: (n, pool) => `${pool ? `Groupe ${pool}` : "Groupe"} — Ouverture${n ? ` ${n}` : ""}` },
  "gsl-winners": { title: "Groupe GSL · Match des gagnants", numbered: null, make: (n, pool) => `${pool ? `Groupe ${pool}` : "Groupe"} — Match des gagnants` },
  "gsl-elimination": { title: "Groupe GSL · Match d'élimination", numbered: null, make: (n, pool) => `${pool ? `Groupe ${pool}` : "Groupe"} — Match d'élimination` },
  "gsl-decider": { title: "Groupe GSL · Match décisif", numbered: null, make: (n, pool) => `${pool ? `Groupe ${pool}` : "Groupe"} — Match décisif` },
  gauntlet: { title: "Gauntlet · Match", numbered: "match", make: (n) => `Match ${n || 1}` },
  r16: { title: "Huitièmes de finale", numbered: "match", make: (n) => `Huitième de finale${n ? ` ${n}` : ""}` },
  qf: { title: "Quarts de finale", numbered: "match", make: (n) => `Quart de finale${n ? ` ${n}` : ""}` },
  sf: { title: "Demi-finales", numbered: "match", make: (n) => `Demi-finale${n ? ` ${n}` : ""}` },
  final: { title: "Finale", numbered: null, make: () => "Finale" },
  third: { title: "Petite finale (3e place)", numbered: null, make: () => "Petite finale" },
  "upper-round": { title: "Haut de tableau · Tour", numbered: "round", make: (n) => `Upper Round ${n || 1}` },
  "upper-sf": { title: "Haut de tableau · Demi-finales", numbered: "match", make: (n) => `Upper Semifinal${n ? ` ${n}` : ""}` },
  "upper-final": { title: "Haut de tableau · Finale", numbered: null, make: () => "Upper Final" },
  "middle-round": { title: "Milieu de tableau · Tour", numbered: "round", make: (n) => `Middle Round ${n || 1}` },
  "middle-final": { title: "Milieu de tableau · Finale", numbered: null, make: () => "Middle Final" },
  "lower-round": { title: "Bas de tableau · Tour", numbered: "round", make: (n) => `Lower Round ${n || 1}` },
  "lower-final": { title: "Bas de tableau · Finale", numbered: null, make: () => "Lower Final" },
  grand: { title: "Grande finale", numbered: null, make: () => "Grande finale" },
};
const SINGLE_PHASES = ["group", "r16", "qf", "sf", "final", "third"];
const DOUBLE_PHASES = ["group", "upper-round", "upper-sf", "upper-final", "lower-round", "lower-final", "grand", "third"];
const TRIPLE_PHASES = ["group", "upper-round", "upper-sf", "upper-final", "middle-round", "middle-final", "lower-round", "lower-final", "grand", "third"];
const AUTO_PHASES = ["group", "r16", "qf", "sf", "final", "third", "upper-round", "upper-sf", "upper-final", "middle-round", "middle-final", "lower-round", "lower-final", "grand"];

// phases proposées dans le menu selon le format du tournoi : [{ id, title, numbered }]
export function phaseOptions(format) {
  if (format === "groups-only") return [{ id: "group", title: PHASES.group.title, numbered: PHASES.group.numbered }];
  if (format === "swiss-only") return [{ id: "swiss", title: PHASES.swiss.title, numbered: PHASES.swiss.numbered }];
  if (format === "gsl-only") return ["gsl-opening", "gsl-winners", "gsl-elimination", "gsl-decider"].map((id) => ({ id, title: PHASES[id].title, numbered: PHASES[id].numbered }));
  if (format === "gauntlet-only") return [{ id: "gauntlet", title: PHASES.gauntlet.title, numbered: PHASES.gauntlet.numbered }];
  const ids = format === "single" ? SINGLE_PHASES : format === "double" ? DOUBLE_PHASES : format === "triple" ? TRIPLE_PHASES : AUTO_PHASES;
  return ids.map((id) => ({ id, title: PHASES[id].title, numbered: PHASES[id].numbered }));
}

// étiquette produite par une phase et un numéro
export function phaseLabel(id, n, pool = "") {
  const num = Number(n) > 0 ? Math.floor(Number(n)) : null;
  return PHASES[id] ? PHASES[id].make(num, pool) : "";
}

// lettre de poule écrite dans l'étiquette (« Poule A », « Groupe B », « Group C ») ; "" si aucune
export const GROUP_WORDS = /\b(poules?|groupes?|groups?|pools?)\b/;
export function poolLetter(label) {
  const m = normalize(label).match(/\b(?:poules?|groupes?|groups?|pools?)\s+([a-h])\b/);
  return m ? m[1].toUpperCase() : "";
}

// phase du menu correspondant à une étiquette : { id, n } — id null si aucune phase du menu ne correspond
export function phaseOf(label) {
  const p = parseStage(label);
  if (p.stage === "group") {
    const day = normalize(label).match(/\bj(?:our)?\s?(\d+)\b/);
    return { id: "group", n: day ? Number(day[1]) : null, pool: poolLetter(label) };
  }
  if (p.stage === "third") return { id: "third", n: null };
  if (p.stage === "swiss") return { id: "swiss", n: p.round };
  if (p.grand) return { id: "grand", n: null };
  if (p.side) {
    if (p.stage === "round") return { id: `${p.side}-round`, n: p.round };
    if (p.stage === "final") return { id: `${p.side}-final`, n: null };
    if (p.stage === "sf" && p.side === "upper") return { id: "upper-sf", n: p.index };
    return { id: null, n: null };
  }
  if (p.stage === "round") return { id: null, n: null };
  return { id: p.stage, n: p.stage === "final" ? null : p.index };
}
