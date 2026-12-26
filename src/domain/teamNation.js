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
