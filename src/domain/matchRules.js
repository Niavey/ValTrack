import { num } from "./stats.js";
import { canonicalAgent } from "./valorant.js";

// Règles de cohérence d'un match, partagées par la page Qualité des données (matchs déjà
// enregistrés) et par la validation avant enregistrement (matchValidation.js).

const filled = (v) => v !== "" && v !== undefined && v !== null;

// Score de map possible au Valorant : 13 contre 11 ou moins, ou prolongation gagnée de 2 rounds
export function isValidValorantScore(a, b) {
  const hi = Math.max(num(a), num(b)), lo = Math.min(num(a), num(b));
  return (hi === 13 && lo <= 11) || (hi > 13 && lo >= 12 && hi - lo === 2);
}

// played : maps jouées (compos résolues) ; bans : [{ side, map }] ; stats : { playerId: {...} }
// → [{ kind, detail }]
export function coherenceIssues({ played = [], bans = [], stats = {} }) {
  const issues = [];
  const add = (kind, detail) => issues.push({ kind, detail });
  const playedNames = played.map((map) => map.map).filter(Boolean);

  const bannedPlayed = [...new Set(bans.map((b) => b.map).filter((name) => name && playedNames.includes(name)))];
  if (bannedPlayed.length) add("bannedPlayed", `${bannedPlayed.join(", ")} bannie puis jouée`);

  const repeated = [...new Set(playedNames.filter((name, i) => playedNames.indexOf(name) !== i))];
  if (repeated.length) add("duplicateMap", `${repeated.join(", ")} jouée deux fois`);

  const badScores = played.filter((map) => !isValidValorantScore(map.a, map.b));
  if (badScores.length) add("impossibleScore", badScores.map((map) => `${map.map || "map"} ${map.a}-${map.b}`).join(", "));

  const bothSides = new Set();
  const dupAgents = new Set();
  played.forEach((map) => {
    if (!Array.isArray(map.lineupA) || !Array.isArray(map.lineupB)) return;
    map.lineupA.filter((id) => map.lineupB.includes(id)).forEach((id) => bothSides.add(id));
    [map.lineupA, map.lineupB].forEach((lineup) => {
      const agents = lineup.map((id) => canonicalAgent(map.agents?.[id])).filter(Boolean);
      agents.filter((a, i) => agents.indexOf(a) !== i).forEach((a) => dupAgents.add(`${a}${map.map ? ` (${map.map})` : ""}`));
    });
  });
  if (bothSides.size) add("playerBothSides", `${bothSides.size} joueur${bothSides.size > 1 ? "s" : ""} dans les deux équipes`);
  if (dupAgents.size) add("duplicateAgent", `agent en double dans une équipe : ${[...dupAgents].join(", ")}`);

  const outOfRange = [];
  Object.values(stats || {}).forEach((r) => {
    if (filled(r?.rating) && (num(r.rating) < 0 || num(r.rating) > 3.5)) outOfRange.push(`Rating ${r.rating}`);
    if (filled(r?.kast) && (num(r.kast) < 0 || num(r.kast) > 100)) outOfRange.push(`KAST ${r.kast}`);
  });
  if (outOfRange.length) add("statOutOfRange", outOfRange.join(", "));
  return issues;
}
