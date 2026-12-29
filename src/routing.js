// Adresses des pages (dans le « # » de l'URL, pour fonctionner sur n'importe quel hébergement) :
//   #/accueil (page d'ouverture) · #/classement · #/joueur/<id> · #/tournois · #/tournoi/<id> · #/records
//   #/equipes · #/equipe/<clé> · #/agents · #/agent/<nom> · #/maps · #/map/<nom>
//   #/match/<id> · #/donnees[/<tournoi>] (qualité des données) · #/classement-historique
//   #/comparer/<joueur>[/<joueur>] (comparateur de joueurs) · #/igl · #/igl/<joueur> · #/scouting · #/rosters
// Actualiser garde la page, le bouton « précédent » du navigateur fonctionne, et on peut
// mettre une page en favori.
//
// Onglet d'une page de détail en 3e segment (absent = onglet par défaut) :
//   #/joueur/<id>/matchs · #/equipe/<clé>/histoire · #/tournoi/<id>/agents
// Période (lot P) en paramètre : #/agents?periode=year:2026 · #/equipe/<clé>/joueurs?periode=roster
// Phase choisie dans l'onglet Phases d'un tournoi : #/tournoi/<id>/phases?phase=<identifiant>

const LISTS = {
  home: "accueil", leaderboard: "classement", tournaments: "tournois", records: "records",
  teams: "equipes", agents: "agents", maps: "maps", quality: "donnees", eloHistory: "classement-historique",
  igl: "igl", scouting: "scouting", rosters: "rosters",
};
const DETAILS = {
  player: ["joueur", "id"], tournament: ["tournoi", "id"], team: ["equipe", "key"],
  agent: ["agent", "agent"], map: ["map", "map"], match: ["match", "id"],
  iglPlayer: ["igl", "id"],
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
export const PERIOD_PAGES = new Set(["agents", "maps", "player", "team", "compare", "igl", "iglPlayer"]);

export const defaultTab = (name) => PAGE_TABS[name]?.[0][0] || null;
export const tabLabel = (name, tab) => PAGE_TABS[name]?.find(([id]) => id === tab)?.[2] || "";


export function viewToHash(view) {
  let hash = "#/accueil";
  if (view?.name === "quality" && view.id) hash = `#/${LISTS.quality}/${encodeURIComponent(view.id)}`;
  else if (view?.name === "compare") hash = view.a ? `#/comparer/${encodeURIComponent(view.a)}${view.b ? `/${encodeURIComponent(view.b)}` : ""}` : "#/comparer";
  else if (LISTS[view?.name]) hash = `#/${LISTS[view.name]}`;
  else if (DETAILS[view?.name]) {
    const detail = DETAILS[view.name];
    hash = `#/${detail[0]}/${encodeURIComponent(view[detail[1]] ?? "")}`;
    const tab = PAGE_TABS[view.name]?.find(([id]) => id === view.tab);
    if (tab && tab[0] !== defaultTab(view.name)) hash += `/${tab[1]}`;
  }
  // une période contient des « : » : on les garde lisibles dans l'adresse
  const enc = (v) => encodeURIComponent(v).replace(/%3A/gi, ":");
  const query = [];
  if (PERIOD_PAGES.has(view?.name) && view.period && view.period !== "all") query.push(`periode=${enc(view.period)}`);
  if (view?.name === "tournament" && view.tab === "bracket" && view.phase) query.push(`phase=${enc(view.phase)}`);
  return query.length ? `${hash}?${query.join("&")}` : hash;
}

// Clé de la page sans onglet ni période : change seulement quand on change vraiment de page
export const pageKey = (view) => viewToHash({ ...view, tab: undefined, period: undefined, phase: undefined });

const decode = (v) => {
  try { return decodeURIComponent(v); } catch { return v; } // adresse mal encodée : prise telle quelle
};

export function hashToView(hash) {
  const [path, queryString = ""] = String(hash || "").replace(/^#\/?/, "").split("?");
  const view = pathToView(path);
  if (!view) return null;
  const period = new URLSearchParams(queryString).get("periode");
  if (period && PERIOD_PAGES.has(view.name)) view.period = period;
  const phase = new URLSearchParams(queryString).get("phase");
  if (phase && view.name === "tournament" && view.tab === "bracket") view.phase = phase;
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
  // #/comparer[/<a>[/<b>]] : comparateur de joueurs (sans joueur : choix des deux)
  if (segment === "comparer" && !rawValue) return { name: "compare" };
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

// Retour sur une page de l'historique : l'adresse ne contient que la page, l'onglet, la période et la
// phase ; l'état de page (filtres, tris… rangés dans la page sous d'autres clés) vient de l'entrée
// d'historique gardée en mémoire, si c'est bien la même page.
export function restoredView(stored, fromHash) {
  if (!stored || pageKey(stored) !== pageKey(fromHash)) return fromHash;
  // onglet, période et phase : toujours ceux de l'adresse
  const { tab: _tab, period: _period, phase: _phase, ...pageState } = stored;
  return { ...pageState, ...fromHash };
}
