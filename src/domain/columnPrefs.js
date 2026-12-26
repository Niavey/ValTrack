// Réglage des colonnes d'un tableau (choisies et ordonnées par l'utilisateur, retenues sur l'appareil).
//   pref : { order: [clés dans l'ordre voulu], hidden: [clés masquées] } — null = colonnes d'origine
// Une colonne qui n'existe plus est ignorée ; une colonne nouvelle (ajoutée à l'appli après le réglage)
// apparaît, visible, juste après la colonne qui la précède dans l'ordre d'origine.
// locked : clés toujours visibles et en tête (ex. la première colonne : joueur, équipe, match…)

export function orderedKeys(defaultKeys, pref, locked = []) {
  const known = new Set(defaultKeys);
  let order = (pref?.order || defaultKeys).filter((k) => known.has(k));
  defaultKeys.forEach((key, i) => {
    if (order.includes(key)) return;
    const before = defaultKeys.slice(0, i).reverse().find((k) => order.includes(k));
    const at = before === undefined ? 0 : order.indexOf(before) + 1;
    order = [...order.slice(0, at), key, ...order.slice(at)];
  });
  const head = locked.filter((k) => known.has(k));
  return [...head, ...order.filter((k) => !head.includes(k))];
}

export function visibleKeys(defaultKeys, pref, locked = []) {
  const hidden = new Set((pref?.hidden || []).filter((k) => !locked.includes(k)));
  return orderedKeys(defaultKeys, pref, locked).filter((k) => !hidden.has(k));
}

// réglage identique aux colonnes d'origine → null (rien à retenir)
export function cleanPref(defaultKeys, pref, locked = []) {
  if (!pref) return null;
  const order = orderedKeys(defaultKeys, pref, locked);
  const hidden = (pref.hidden || []).filter((k) => defaultKeys.includes(k) && !locked.includes(k));
  const sameOrder = order.every((k, i) => k === defaultKeys[i]);
  return sameOrder && hidden.length === 0 ? null : { order, hidden };
}

// déplacer une colonne d'un cran (dir −1 : plus tôt, +1 : plus tard) ; les colonnes verrouillées ne bougent pas
export function moveKey(defaultKeys, pref, key, dir, locked = []) {
  const order = orderedKeys(defaultKeys, pref, locked);
  const i = order.indexOf(key), j = i + dir;
  if (i < 0 || locked.includes(key) || j < 0 || j >= order.length || locked.includes(order[j])) return pref;
  const next = [...order];
  [next[i], next[j]] = [next[j], next[i]];
  return cleanPref(defaultKeys, { order: next, hidden: pref?.hidden || [] }, locked);
}

export function toggleKey(defaultKeys, pref, key, locked = []) {
  if (locked.includes(key)) return pref;
  const hidden = new Set(pref?.hidden || []);
  if (hidden.has(key)) hidden.delete(key); else hidden.add(key);
  return cleanPref(defaultKeys, { order: orderedKeys(defaultKeys, pref, locked), hidden: [...hidden] }, locked);
}

// lecture / écriture sur l'appareil (stockage indisponible : colonnes d'origine, réglage non retenu)
const STORE = "vt-cols:";
export function readColumnPref(id) {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE + id) || "null");
    return raw && Array.isArray(raw.order) && Array.isArray(raw.hidden) ? raw : null;
  } catch { return null; }
}
export function writeColumnPref(id, pref) {
  try {
    if (pref) localStorage.setItem(STORE + id, JSON.stringify(pref));
    else localStorage.removeItem(STORE + id);
  } catch { /* réglage non retenu */ }
}
