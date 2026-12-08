// Brouillon local de l'éditeur de match : la saisie en cours est copiée dans le navigateur
// (localStorage) pour survivre à une fermeture par erreur ou à une actualisation de la page.
// Il est supprimé dès que le match est enregistré.
const PREFIX = "valtrack:match-draft:";

export const draftKey = (tournamentId, matchId) => `${PREFIX}${tournamentId}:${matchId || "new"}`;

export function readDraft(key, storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(key);
    const draft = raw ? JSON.parse(raw) : null;
    return draft && draft.data && typeof draft.savedAt === "string" ? draft : null;
  } catch {
    return null;
  }
}

export function writeDraft(key, data, storage = globalThis.localStorage) {
  try { storage?.setItem(key, JSON.stringify({ savedAt: new Date().toISOString(), data })); } catch { /* stockage indisponible : pas de brouillon */ }
}

export function clearDraft(key, storage = globalThis.localStorage) {
  try { storage?.removeItem(key); } catch { /* rien à faire */ }
}
