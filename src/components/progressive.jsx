// Ligne « Afficher plus » des tableaux à affichage progressif (voir progressiveRows.js).
import { useEffect, useRef } from "react";

// ligne de fin de tableau : charge la suite dès qu'elle devient visible, sinon au clic
export function MoreRows({ remaining, step, onMore, colSpan }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!remaining || typeof IntersectionObserver === "undefined" || !ref.current) return undefined;
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) onMore(); }, { rootMargin: "400px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [remaining, onMore]);
  if (!remaining) return null;
  return (
    <tr ref={ref}>
      <td colSpan={colSpan} style={{ padding: 0 }}>
        <button type="button" className="vt-btn" onClick={onMore}
          style={{ width: "100%", border: "none", padding: "9px 0", fontSize: 12 }}>
          Afficher {Math.min(step, remaining)} lignes de plus ({remaining} restantes)
        </button>
      </td>
    </tr>
  );
}
