// Recherche de texte : insensible à la casse et aux accents (« sayf » trouve « Säyf »), avec une
// tolérance d'une faute de frappe (lettre en trop, en moins, remplacée ou inversée) à partir de
// 4 lettres tapées.

export const searchKey = (v) => String(v || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

// distance d'édition (avec inversion de deux lettres voisines), arrêtée au-delà de max
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2 = new Array(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      rowMin = Math.min(rowMin, v);
    }
    prev2.splice(0, prev2.length, ...prev);
    prev = cur;
    if (rowMin > max) return max + 1;
  }
  return prev[b.length];
}

// score d'un texte déjà normalisé (searchKey) pour une recherche normalisée :
// 0 commence par · 1 un mot commence par · 2 contient · 3 une faute de frappe · null sinon
export function matchScore(key, q) {
  if (!q) return null;
  if (key.startsWith(q)) return 0;
  const words = key.split(/[\s\-_.]+/).filter(Boolean);
  if (words.some((w) => w.startsWith(q))) return 1;
  if (key.includes(q)) return 2;
  if (q.length >= 4) {
    // début de mot à une faute près (même longueur ± 1), ou mot entier à une faute près
    const close = [key, ...words].some((w) => [q.length - 1, q.length, q.length + 1].some((n) => n > 0 && editDistance(w.slice(0, n), q, 1) <= 1));
    if (close) return 3;
  }
  return null;
}

// filtre une liste : textOf(item) → texte ; tri par score puis texte le plus court
export function searchItems(items, query, textOf, limit = Infinity) {
  const q = searchKey(query);
  if (!q) return items;
  return items
    .map((item) => {
      const key = item.__searchKey ?? searchKey(textOf(item));
      return { item, key, score: matchScore(key, q) };
    })
    .filter((r) => r.score !== null)
    .sort((a, b) => a.score - b.score || a.key.length - b.key.length)
    .slice(0, limit)
    .map((r) => r.item);
}
