// Pays (ou région) d'une équipe d'après la nationalité de ses joueurs :
// - un seul joueur de nationalité connue : son pays ;
// - le pays le plus représenté, s'il compte au moins 2 joueurs et plus que tous les autres
//   (2 Russes + 3 joueurs de 3 pays différents → Russie) ;
// - sinon la région commune (Europe, Asie du Sud-Est…), puis le continent (Asie, Amériques),
//   et « International » si les joueurs viennent de plusieurs continents.
// Résultat : { kind: "country", code, label } | { kind: "region", id, label, flag } | null
import { countryLabel } from "./stats.js";

// région → [continent, libellé, drapeau flag-icons (null : icône globe)]
export const REGIONS = {
  europe: ["europe", "Europe", "eu"],
  mena: ["mena", "Moyen-Orient et Afrique du Nord", "arab"],
  sea: ["asia", "Asie du Sud-Est", "asean"],
  eastasia: ["asia", "Asie de l'Est", null],
  southasia: ["asia", "Asie du Sud", null],
  northamerica: ["americas", "Amérique du Nord", null],
  southamerica: ["americas", "Amérique du Sud", null],
  oceania: ["oceania", "Océanie", null],
};
export const CONTINENTS = {
  europe: ["Europe", "eu"],
  mena: ["Moyen-Orient et Afrique du Nord", "arab"],
  asia: ["Asie", null],
  americas: ["Amériques", null],
  oceania: ["Océanie", null],
};
export const INTERNATIONAL = { kind: "region", id: "international", label: "International", flag: "un" };

const REGION_OF = {};
const assign = (region, codes) => codes.split(" ").forEach((c) => { REGION_OF[c] = region; });
assign("europe", "FR BE CH GB WL DE ES IT PT NL SE DK NO FI PL TR RU KZ UA AT CZ SK HU RO BG GR HR RS IS IE IL LU EE LV LT BY SI BA MK AL ME MT CY GE AM AZ MD");
assign("mena", "MA DZ TN EG SA AE QA KW BH OM JO LB IQ IR LY");
assign("sea", "SG TH PH ID VN MY KH MM LA BN");
assign("eastasia", "KR JP CN TW HK MO MN");
assign("southasia", "IN PK BD LK NP");
assign("northamerica", "US CA MX");
assign("southamerica", "BR AR CL CO PE UY VE EC BO PY");
assign("oceania", "AU NZ");
export const regionOf = (code) => REGION_OF[String(code || "").toUpperCase()] || null;

export function teamNation(team, playersById) {
  const codes = (team?.playerIds || []).map((id) => playersById.get(id)?.nationality).filter(Boolean).map((c) => String(c).toUpperCase());
  if (!codes.length) return null;
  const country = (code) => ({ kind: "country", code, label: countryLabel(code) });
  if (codes.length === 1) return country(codes[0]);
  const counts = new Map();
  codes.forEach((c) => counts.set(c, (counts.get(c) || 0) + 1));
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (sorted[0][1] >= 2 && (sorted.length === 1 || sorted[0][1] > sorted[1][1])) return country(sorted[0][0]);
  const regions = new Set(codes.map(regionOf));
  if (regions.has(null)) return INTERNATIONAL;
  if (regions.size === 1) {
    const id = [...regions][0];
    return { kind: "region", id, label: REGIONS[id][1], flag: REGIONS[id][2] };
  }
  const continents = new Set([...regions].map((r) => REGIONS[r][0]));
  if (continents.size === 1) {
    const id = [...continents][0];
    return { kind: "region", id, label: CONTINENTS[id][0], flag: CONTINENTS[id][1] };
  }
  return INTERNATIONAL;
}

// Pays d'une équipe d'après une liste de joueurs (roster actuel, effectif d'un tournoi…)
export const nationOfPlayers = (playerIds, playersById) => teamNation({ playerIds }, playersById);

// ---------- filtre par pays ou région ----------
// clés : "c:FR" (pays) ou "r:europe" (région, continent ou International)
const regionKeyOf = (nation) => {
  if (!nation) return null;
  if (nation.kind === "region") return `r:${nation.id}`;
  const region = regionOf(nation.code);
  return region ? `r:${region}` : null;
};
// continent d'une région (une région de continent, ex. « asia », est son propre continent)
const continentOf = (id) => REGIONS[id]?.[0] || (CONTINENTS[id] ? id : null);
// choix proposés d'après les équipes affichées : régions puis pays, chacun avec son nombre d'équipes
export function nationFilterOptions(nations) {
  const regions = new Map(), countries = new Map();
  nations.filter(Boolean).forEach((n) => {
    const rk = regionKeyOf(n);
    // la région, et le continent quand il en regroupe plusieurs (Asie, Amériques)
    const keys = rk ? [rk, `r:${continentOf(rk.slice(2))}`].filter((k, i, all) => k !== "r:null" && all.indexOf(k) === i) : [];
    keys.forEach((k) => {
      const id = k.slice(2);
      const label = REGIONS[id]?.[1] || CONTINENTS[id]?.[0] || (id === INTERNATIONAL.id ? INTERNATIONAL.label : id);
      const e = regions.get(k) || { key: k, label, count: 0 };
      e.count += 1; regions.set(k, e);
    });
    if (n.kind === "country") {
      const ck = `c:${n.code}`;
      const e = countries.get(ck) || { key: ck, label: n.label, count: 0 };
      e.count += 1; countries.set(ck, e);
    }
  });
  const byLabel = (a, b) => a.label.localeCompare(b.label, "fr");
  return { regions: [...regions.values()].sort(byLabel), countries: [...countries.values()].sort(byLabel) };
}
// l'équipe correspond-elle au filtre ? (pas de filtre : oui ; pas de pays connu : non)
export function matchesNation(nation, key) {
  if (!key) return true;
  if (!nation) return false;
  if (key.startsWith("c:")) return nation.kind === "country" && nation.code === key.slice(2);
  const rk = regionKeyOf(nation);
  return rk === key || (rk !== null && `r:${continentOf(rk.slice(2))}` === key);
}
