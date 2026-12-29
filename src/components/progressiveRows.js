// Affichage progressif des grands tableaux : les 100 premières lignes, puis la suite quand on
// descend (ou au clic). Le tri, l'export et la recherche portent toujours sur TOUTES les lignes ;
// seul le rendu est découpé (un tableau de 600 joueurs ne construit plus 600 lignes d'un coup).
// pageKey : nombre de lignes affichées retenu dans la page (retour arrière au même endroit).
import { useCallback, useState } from "react";
import { usePageState } from "./context.jsx";

export const PROGRESSIVE_STEP = 100;

export function useProgressiveRows(rows, pageKey = null, step = PROGRESSIVE_STEP) {
  const [localLimit, setLocalLimit] = useState(step);
  const [pageLimit, setPageLimit] = usePageState(`rows:${pageKey}`, step);
  const [limit, setLimit] = pageKey ? [pageLimit, setPageLimit] : [localLimit, setLocalLimit];
  const visible = rows.length > limit ? rows.slice(0, limit) : rows;
  const remaining = rows.length - visible.length;
  const more = useCallback(() => setLimit((n) => n + step), [setLimit, step]);
  return { visible, remaining, more, step };
}

