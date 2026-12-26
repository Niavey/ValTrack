// Adresses des pages (dans le « # » de l'URL, pour fonctionner sur n'importe quel hébergement) :
//   #/accueil (page d'ouverture) · #/classement · #/joueur/<id> · #/tournois · #/tournoi/<id> · #/records
//   #/equipes · #/equipe/<clé> · #/agents · #/agent/<nom> · #/maps · #/map/<nom>
//   #/match/<id> · #/donnees[/<tournoi>] (qualité des données) · #/classement-historique
//   #/comparer/<joueur>[/<joueur>] (comparateur de joueurs)
// Actualiser garde la page, le bouton « précédent » du navigateur fonctionne, et on peut
// mettre une page en favori.
//
// Onglet d'une page de détail en 3e segment (absent = onglet par défaut) :
//   #/joueur/<id>/matchs · #/equipe/<clé>/histoire · #/tournoi/<id>/agents
// Période (lot P) en paramètre : #/agents?periode=year:2026 · #/equipe/<clé>/joueurs?periode=roster

const LISTS = {
  home: "accueil", leaderboard: "classement", tournaments: "tournois", records: "records",
  teams: "equipes", agents: "agents", maps: "maps", quality: "donnees", eloHistory: "classement-historique",
};
const DETAILS = {
  player: ["joueur", "id"], tournament: ["tournoi", "id"], team: ["equipe", "key"],
  agent: ["agent", "agent"], map: ["map", "map"], match: ["match", "id"],
};

// Onglets de chaque page : [id interne, segment d'adresse, libellé] — le premier est l'onglet par défaut
export const PAGE_TABS = {
  player: [["profile", "profil", "Profil"], ["performance", "performances", "Performances"], ["matches", "matchs", "Matchs"], ["records", "records", "Records"]],
  team: [["overview", "apercu", "Aperçu"], ["players", "joueurs", "Joueurs"], ["performance", "performances", "Performances"], ["matches", "matchs", "Matchs"], ["history", "histoire", "Histoire"], ["best", "meilleurs-5", "Meilleurs 5"]],
  tournament: [["overview", "apercu", "Aperçu"], ["matches", "matchs", "Matchs"], ["bracket", "phases", "Phases"], ["players", "joueurs", "Joueurs"], ["teams", "equipes", "Équipes"], ["agents", "agents", "Agents"], ["maps", "maps", "Maps"], ["records", "records", "Records"]],
};
// anciennes adresses d'onglets encore acceptées
const TAB_ALIASES = { "phase-finale": "phases" };
// Pages qui ont une période d'analyse
export const PERIOD_PAGES = new Set(["agents", "maps", "player", "team", "compare"]);

export const defaultTab = (name) => PAGE_TABS[name]?.[0][0] || null;
export const tabLabel = (name, tab) => PAGE_TABS[name]?.find(([id]) => id === tab)?.[2] || "";

// une période contient des « : » : on les garde lisibles dans l'adresse
const encodePeriod = (v) => encodeURIComponent(v).replace(/%3A/gi, ":");

export function viewToHash(view) {
  let hash = "#/accueil";
  if (view?.name === "quality" && view.id) hash = `#/${LISTS.quality}/${encodeURIComponent(view.id)}`;
  else if (view?.name === "compare" && view.a) hash = `#/comparer/${encodeURIComponent(view.a)}${view.b ? `/${encodeURIComponent(view.b)}` : ""}`;
  else if (LISTS[view?.name]) hash = `#/${LISTS[view.name]}`;
  else if (DETAILS[view?.name]) {
    const detail = DETAILS[view.name];
    hash = `#/${detail[0]}/${encodeURIComponent(view[detail[1]] ?? "")}`;
    const tab = PAGE_TABS[view.name]?.find(([id]) => id === view.tab);
    if (tab && tab[0] !== defaultTab(view.name)) hash += `/${tab[1]}`;
  }
  if (PERIOD_PAGES.has(view?.name) && view.period && view.period !== "all") hash += `?periode=${encodePeriod(view.period)}`;
  return hash;
}

// Clé de la page sans onglet ni période : change seulement quand on change vraiment de page
export const pageKey = (view) => viewToHash({ ...view, tab: undefined, period: undefined });

const decode = (v) => {
  try { return decodeURIComponent(v); } catch { return v; } // adresse mal encodée : prise telle quelle
};

export function hashToView(hash) {
  const [path, queryString = ""] = String(hash || "").replace(/^#\/?/, "").split("?");
  const view = pathToView(path);
  if (!view) return null;
  const period = new URLSearchParams(queryString).get("periode");
  if (period && PERIOD_PAGES.has(view.name)) view.period = period;
  return view;
}

function pathToView(path) {
  const parts = path.split("/").filter(Boolean);
  if (!parts.length) return null;
  const [segment, rawValue, rawTab] = parts;
  const list = Object.entries(LISTS).find(([, s]) => s === segment);
  if (list && parts.length === 1) return { name: list[0] };
  // #/donnees/<id> : qualité des données d'un seul tournoi
  if (list && list[0] === "quality" && rawValue) {
    let id = rawValue;
    try { id = decodeURIComponent(rawValue); } catch { /* prise telle quelle */ }
    return { name: "quality", id };
  }
  // #/comparer/<a>[/<b>] : comparateur de joueurs
  if (segment === "comparer" && rawValue) return { name: "compare", a: decode(rawValue), ...(rawTab ? { b: decode(rawTab) } : {}) };
  const detail = Object.entries(DETAILS).find(([, [s]]) => s === segment);
  if (detail && rawValue) {
    const view = { name: detail[0], [detail[1][1]]: decode(rawValue) };
    // onglet inconnu : onglet par défaut
    const slug = TAB_ALIASES[decode(rawTab || "")] || decode(rawTab || "");
    const tab = PAGE_TABS[detail[0]]?.find(([, s]) => s === slug);
    if (tab && tab[0] !== defaultTab(detail[0])) view.tab = tab[0];
    return view;
  }
  return null;
}
