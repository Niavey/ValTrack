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
        linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px),
        linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px);
      background-size: 32px 32px;
    }
    .vt-display { font-family: 'Rajdhani', sans-serif; letter-spacing: 0.01em; }
    .vt-mono { font-family: 'JetBrains Mono', monospace; }

    .vt-cut {
      clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px);
    }
    .vt-cut-sm {
      clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px);
    }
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
