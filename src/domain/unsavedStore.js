// Modifications non enregistrées, gardées dans le navigateur : si une sauvegarde a échoué et que
// la page est fermée ou rechargée, l'appli propose au prochain lancement de les renvoyer.
// Jamais renvoyées automatiquement : entre-temps, les données ont pu être modifiées depuis un
// autre appareil, et le renvoi écraserait ces versions plus récentes.
import { isEmptyBatch } from "./saveBatch.js";

export const UNSAVED_STORAGE_KEY = "valtrack:unsaved-v1";

const storage = () => {
  try { return typeof localStorage !== "undefined" ? localStorage : null; } catch { return null; }
};

// lot (versions actuelles des éléments en échec) ; un lot vide efface la copie
export function storeUnsaved(batch, now = new Date().toISOString()) {
  const s = storage();
  if (!s) return;
  try {
    if (!batch || isEmptyBatch(batch)) s.removeItem(UNSAVED_STORAGE_KEY);
    else s.setItem(UNSAVED_STORAGE_KEY, JSON.stringify({ savedAt: now, batch }));
  } catch (e) {
    console.warn("[ValTrack] Copie locale des modifications non enregistrées impossible :", e?.message || e);
  }
}

export function readUnsaved() {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(UNSAVED_STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data?.batch && !isEmptyBatch(data.batch) ? data : null;
  } catch { return null; }
}

export const clearUnsaved = () => storeUnsaved(null);

// résumé lisible : « 2 matchs, 1 joueur… » et quelques noms
export function summarizeUnsaved(batch, tournaments = []) {
  const tName = (id) => tournaments.find((t) => t.id === id)?.name || "tournoi";
  const items = [
    ...batch.matches.map(({ tournamentId, match }) => `Match ${match.label || ""} (${tName(tournamentId)})`.replace("Match  (", "Match (")),
    ...batch.matchUpdates.map(({ tournamentId }) => `Ordre ou phase d'un match (${tName(tournamentId)})`),
    ...batch.players.map((p) => `Joueur ${p.name}`),
    ...batch.tournaments.map((t) => `Tournoi ${t.name}`),
    ...batch.teams.map(({ team, tournamentId }) => `Équipe ${team.name} (${tName(tournamentId)})`),
    ...batch.organizations.map((o) => `Organisation ${o.name}`),
  ];
  return { count: items.length, items };
}
