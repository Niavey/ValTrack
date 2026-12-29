// Feuille de style globale de l'application.

// ---------- style block (design system) ----------
export const Styles = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Inter:wght@400;500;600&display=swap');

    .vt-root {
      --void: #0A0E13;
      --panel: #10161E;
      --panel-raised: #171F29;
      --line: rgba(255,255,255,0.08);
      --red: #FF4655;
      --red-dim: rgba(255,70,85,0.14);
      --gold: #E8B95E;
      --silver: #B9C4CE;
      --bronze: #C77B4B;
      --steel: #7FA1C4;
      --text: #ECEFF3;
      --text-dim: #8792A0;
      --green: #4ADE80;
      font-family: 'Inter', sans-serif;
      background: var(--void);
      color: var(--text);
      min-height: 100vh;
      background-image:
        linear-gradient(rgba(255,255,255,0.012) 1px, transparent 1px),
        linear-gradient(90deg, rgba(255,255,255,0.012) 1px, transparent 1px);
      background-size: 40px 40px;
    }
    .vt-display { font-family: 'Rajdhani', sans-serif; letter-spacing: 0.01em; }
    .vt-mono { font-family: 'JetBrains Mono', monospace; }

    .vt-cut {
      clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px);
    }
    /* angles coupés réservés aux grands panneaux (.vt-cut) : petits cadres et boutons droits */
    .vt-cut-sm { border-radius: 2px; }
    .vt-panel {
      background: var(--panel);
      border: 1px solid var(--line);
    }
    .vt-btn {
      font-family: 'Rajdhani', sans-serif;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      font-size: 13px;
      padding: 9px 16px;
      background: var(--panel-raised);
      border: 1px solid var(--line);
      color: var(--text);
      cursor: pointer;
      transition: border-color .15s ease, color .15s ease;
      display: inline-flex; align-items: center; gap: 8px;
    }
    .vt-btn:hover { border-color: var(--steel); color: #fff; }
    .vt-btn-primary {
      background: var(--red);
      border-color: var(--red);
      color: #180508;
    }
    .vt-btn-primary:hover { border-color: var(--red); color: #180508; filter: brightness(1.08); }
    .vt-input, .vt-select {
      background: var(--void);
      border: 1px solid var(--line);
      color: var(--text);
      padding: 8px 12px;
      font-family: 'Inter', sans-serif;
      font-size: 14px;
      outline: none;
    }
    .vt-input:focus, .vt-select:focus { border-color: var(--steel); }
    .vt-label {
      font-family: 'Rajdhani', sans-serif;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      font-size: 11px;
      color: var(--text-dim);
    }
    /* titre de section d'une page : plus grand, sans majuscules forcées */
    .vt-section {
      font-family: 'Rajdhani', sans-serif;
      font-weight: 700;
      font-size: 17px;
      letter-spacing: 0.01em;
      color: var(--text);
    }
    .vt-th {
      font-family: 'Rajdhani', sans-serif;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      font-size: 12px;
      color: var(--text-dim);
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
    }
    .vt-th:hover { color: var(--text); }
    .vt-row:hover { background: rgba(255,255,255,0.03); }
    .vt-score-link:hover { box-shadow: inset 0 0 0 1px var(--steel); filter: brightness(1.3); }
    .vt-link { background: none; border: none; padding: 0; font: inherit; color: inherit; cursor: pointer; text-decoration: underline; text-decoration-color: rgba(255,255,255,0.25); text-underline-offset: 2px; }
    .vt-link:hover { color: var(--text); text-decoration-color: var(--steel); }
    /* classement : en-tête et colonnes # / Joueur toujours visibles pendant le défilement */
    .vt-board thead th { position: sticky; top: 0; z-index: 2; background: var(--panel); border-bottom: 1px solid var(--line); }
    .vt-board tbody td { border-bottom: 1px solid var(--line); }
    .vt-board .vt-stick { position: sticky; z-index: 1; background: var(--panel); }
    .vt-board thead .vt-stick { z-index: 3; }
    .vt-board .vt-stick-0 { left: 0; min-width: 56px; }
    .vt-board .vt-stick-1 { left: 56px; min-width: 200px; box-shadow: 1px 0 0 var(--line); }
    .vt-board .vt-row:hover td.vt-stick { background: #141b24; }
    /* tableaux communs (DataTable) : en-tête et première colonne fixes pendant le défilement */
    .vt-dt thead th { position: sticky; top: 0; z-index: 2; background: var(--panel); border-bottom: 1px solid var(--line); }
    .vt-dt tbody td { border-bottom: 1px solid var(--line); }
    .vt-dt .vt-dt-first { position: sticky; left: 0; z-index: 1; background: var(--panel); box-shadow: 1px 0 0 var(--line); }
    .vt-dt thead .vt-dt-first { z-index: 3; }
    .vt-dt .vt-row:hover td.vt-dt-first { background: #141b24; }
    /* lignes légèrement alternées */
    .vt-dt tbody tr:nth-child(even) td, .vt-board tbody tr:nth-child(even) td { background-color: rgba(255,255,255,0.018); }
    .vt-dt tbody tr:nth-child(even) td.vt-dt-first, .vt-board tbody tr:nth-child(even) td.vt-stick { background-color: #131a23; }
    /* densité compacte (réglage de l'appareil) */
    .vt-compact .vt-dt tbody td { padding-top: 4px !important; padding-bottom: 4px !important; }
    .vt-compact .vt-board tbody td { padding-top: 6px !important; padding-bottom: 6px !important; }
    .vt-compact .vt-dt thead th, .vt-compact .vt-board thead th { padding-top: 7px !important; padding-bottom: 7px !important; }
    /* barre latérale (ordinateur) ; menu horizontal sur petit écran */
    .vt-sidebar { display: none; }
    @media (min-width: 1100px) {
      .vt-shell { padding-left: 224px; }
      .vt-sidebar {
        display: flex; flex-direction: column; gap: 2px;
        position: fixed; left: 0; top: 0; bottom: 0; width: 224px; z-index: 30;
        background: rgba(10,14,19,0.96); border-right: 1px solid var(--line);
        padding: 22px 12px 16px; overflow-y: auto;
      }
      .vt-nav, .vt-brand-top { display: none !important; }
    }
    .vt-side-group { font-family: 'Rajdhani', sans-serif; text-transform: uppercase; letter-spacing: 0.1em; font-size: 10px; color: var(--text-dim); padding: 14px 10px 4px; }
    .vt-side-link {
      display: flex; align-items: center; gap: 10px; width: 100%; text-align: left;
      background: none; border: none; border-left: 2px solid transparent; color: var(--text-dim);
      font-family: 'Rajdhani', sans-serif; font-weight: 600; font-size: 15px; letter-spacing: 0.02em;
      padding: 7px 10px; cursor: pointer;
    }
    .vt-side-link:hover { color: var(--text); background: rgba(255,255,255,0.03); }
    .vt-side-link[aria-current="page"] { color: var(--text); border-left-color: var(--red); background: var(--panel-raised); }
    /* barre de filtres qui reste visible en haut pendant le défilement */
    .vt-sticky-filters { position: sticky; top: 0; z-index: 20; background: rgba(10,14,19,0.94); backdrop-filter: blur(4px); padding: 8px 0; }
    /* comparateur : quatre espaces empilés sur ordinateur, en onglets sur petit écran */
    .vt-cmp-tabs { display: none; }
    @media (max-width: 899px) {
      .vt-cmp-tabs { display: flex; }
      .vt-cmp-space:not(.active) { display: none; }
      .vt-cmp-title { display: none; }
    }
    .vt-chip {
      display: inline-flex; align-items: center; gap: 6px; font-size: 12px; padding: 3px 4px 3px 9px;
      background: var(--panel-raised); border: 1px solid var(--line); border-radius: 999px; color: var(--text);
    }
    .vt-chip button { background: none; border: none; color: var(--text-dim); cursor: pointer; padding: 0 2px; display: inline-flex; }
    .vt-chip button:hover { color: var(--text); }
    .vt-ping {
      width: 7px; height: 7px; border-radius: 50%;
      background: var(--red);
      box-shadow: 0 0 0 0 rgba(255,70,85,0.6);
      animation: vt-pulse 1.8s infinite;
    }
    @keyframes vt-pulse {
      0% { box-shadow: 0 0 0 0 rgba(255,70,85,0.55); }
      70% { box-shadow: 0 0 0 8px rgba(255,70,85,0); }
      100% { box-shadow: 0 0 0 0 rgba(255,70,85,0); }
    }
    @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    .vt-medal-1 { color: var(--gold); }
    .vt-medal-2 { color: var(--silver); }
    .vt-medal-3 { color: var(--bronze); }
    .vt-scroll::-webkit-scrollbar { height: 6px; width: 6px; }
    .vt-scroll::-webkit-scrollbar-thumb { background: var(--line); }
    @media (max-width: 560px) { .vt-hide-sm { display: none !important; } }
    .vt-overlay {
      position: fixed; inset: 0; background: rgba(6,8,11,0.75);
      display: flex; align-items: center; justify-content: center;
      z-index: 50; padding: 16px;
      backdrop-filter: blur(2px);
    }
    .vt-flag-row {
      position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
      font-size: 40px; line-height: 1; opacity: 0.16; pointer-events: none;
      -webkit-mask-image: radial-gradient(circle, black 0%, transparent 72%);
      mask-image: radial-gradient(circle, black 0%, transparent 72%);
    }
    .vt-flag-header {
      position: absolute; right: -6px; top: 50%; transform: translateY(-50%);
      font-size: 128px; line-height: 1; opacity: 0.14; pointer-events: none;
      -webkit-mask-image: radial-gradient(circle, black 0%, transparent 70%);
      mask-image: radial-gradient(circle, black 0%, transparent 70%);
    }
    .vt-logo { width: 20px; height: 20px; object-fit: contain; border-radius: 3px; flex-shrink: 0; }
    .vt-logo-lg { width: 40px; height: 40px; object-fit: contain; border-radius: 5px; flex-shrink: 0; background: var(--panel-raised); border: 1px solid var(--line); }
    .vt-logo-upload {
      display: inline-flex; align-items: center; justify-content: center;
      width: 28px; height: 28px; cursor: pointer; color: var(--text-dim);
      background: var(--panel-raised); border: 1px solid var(--line); flex-shrink: 0;
    }
    .vt-logo-upload:hover { color: var(--text); border-color: var(--steel); }
    .vt-trophy-pill {
      display: inline-flex; align-items: center; gap: 6px;
      background: var(--red-dim); border: 1px solid var(--gold); padding: 6px 10px;
    }
  `}</style>
);
