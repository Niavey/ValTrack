// Adresses des pages (dans le « # » de l'URL, pour fonctionner sur n'importe quel hébergement) :
//   #/classement · #/joueur/<id> · #/tournois · #/tournoi/<id> · #/records
//   #/equipes · #/equipe/<clé> · #/agents · #/agent/<nom> · #/maps · #/map/<nom>
//   #/match/<id> · #/donnees[/<tournoi>] (qualité des données) · #/classement-historique
// Actualiser garde la page, le bouton « précédent » du navigateur fonctionne, et on peut
// mettre une page en favori.

const LISTS = {
  leaderboard: "classement", tournaments: "tournois", records: "records",
  teams: "equipes", agents: "agents", maps: "maps", quality: "donnees", eloHistory: "classement-historique",
};
const DETAILS = {
  player: ["joueur", "id"], tournament: ["tournoi", "id"], team: ["equipe", "key"],
  agent: ["agent", "agent"], map: ["map", "map"], match: ["match", "id"],
};

export function viewToHash(view) {
  if (view?.name === "quality" && view.id) return `#/${LISTS.quality}/${encodeURIComponent(view.id)}`;
  if (LISTS[view?.name]) return `#/${LISTS[view.name]}`;
  const detail = DETAILS[view?.name];
  if (detail) return `#/${detail[0]}/${encodeURIComponent(view[detail[1]] ?? "")}`;
  return "#/classement";
}

export function hashToView(hash) {
  const parts = String(hash || "").replace(/^#\/?/, "").split("/").filter(Boolean);
  if (!parts.length) return null;
  const [segment, rawValue] = parts;
  const list = Object.entries(LISTS).find(([, s]) => s === segment);
  if (list && parts.length === 1) return { name: list[0] };
  // #/donnees/<id> : qualité des données d'un seul tournoi
  if (list && list[0] === "quality" && rawValue) {
    let id = rawValue;
    try { id = decodeURIComponent(rawValue); } catch { /* prise telle quelle */ }
    return { name: "quality", id };
  }
  const detail = Object.entries(DETAILS).find(([, [s]]) => s === segment);
  if (detail && rawValue) {
    let value = rawValue;
    try { value = decodeURIComponent(rawValue); } catch { /* adresse mal encodée : prise telle quelle */ }
    return { name: detail[0], [detail[1][1]]: value };
  }
  return null;
}
