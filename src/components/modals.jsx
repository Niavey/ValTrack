// Fenêtres de saisie : joueur, profil, connexion, import, équipe d'un tournoi.
import { useRef, useState } from "react";
import { Image as ImageIcon, Plus, Trash2, UserX, Loader2, Upload } from "lucide-react";
import { supabase } from "../supabaseClient";
import { ModalShell, Field } from "./ui.jsx";
import { focusNextInput } from "./uiHelpers.js";
import { normalizedTeamName } from "../domain/filters.js";
import { getLogo, COUNTRIES, uid, FORM_INPUT_FIELDS, computeDerived, emptyStats, DETAIL_STAT_FIELDS, resetAverageCounts, STAT_LABELS, MATCH_INPUT_FIELDS, applyMatchToStats, mapRow, currentTeam, isFreeAgent } from "../domain/stats.js";
import { CountryFlag, FreeAgentBadge } from "./common.jsx";

function TeamLogoUpload({ team, teamLogos, onSetLogo, size = "sm" }) {
  const ref = useRef(null);
  const logo = getLogo(teamLogos, team);
  const handleChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !team) return;
    onSetLogo(team, file);
    e.target.value = "";
  };
  return (
    <>
      <button
        type="button"
        className="vt-logo-upload"
        title={logo ? "Changer le logo" : "Ajouter un logo"}
        onClick={() => ref.current?.click()}
        disabled={!team}
        style={{ opacity: team ? 1 : 0.4, cursor: team ? "pointer" : "not-allowed" }}
      >
        {logo ? <img src={logo} className={size === "lg" ? "vt-logo-lg" : "vt-logo"} alt="" /> : <ImageIcon size={14} />}
      </button>
      <input ref={ref} type="file" accept="image/*" style={{ display: "none" }} onChange={handleChange} />
    </>
  );
}
function NationalitySelect({ value, onChange }) {
  const isKnown = !value || COUNTRIES.some((c) => c[0] === value);
  const [custom, setCustom] = useState(!isKnown);
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
      {!custom ? (
        <select className="vt-select" style={{ width: "100%" }} value={value} onChange={(e) => {
          if (e.target.value === "__custom") { setCustom(true); return; }
          onChange(e.target.value);
        }}>
          <option value="">— Non renseignée —</option>
          {COUNTRIES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          <option value="__custom">Autre (code ISO personnalisé)…</option>
        </select>
      ) : (
        <input
          className="vt-input vt-mono"
          style={{ width: "100%", textTransform: "uppercase" }}
          maxLength={2}
          placeholder="Code ISO, ex : FR"
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
        />
      )}
      {value && <CountryFlag code={value} style={{ width: 30, height: 20 }} />}
    </div>
  );
}
// ---------- player creation ----------
export function PlayerFormModal({ onClose, onSave }) {
  const [name, setName] = useState("");
  const [nationality, setNationality] = useState("");
  const [team, setTeam] = useState("");
  const [stats, setStats] = useState(emptyStats());
  const setField = (k) => (e) => setStats((s) => ({ ...s, [k]: e.target.value }));

  return (
    <ModalShell title="Nouveau joueur" onClose={onClose} wide>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Nom du joueur *">
          <input className="vt-input" style={{ width: "100%" }} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Équipe actuelle">
          <input className="vt-input" style={{ width: "100%" }} value={team} onChange={(e) => setTeam(e.target.value)} />
        </Field>
      </div>
      <Field label="Nationalité">
        <NationalitySelect value={nationality} onChange={setNationality} />
      </Field>

      <div className="vt-label" style={{ margin: "14px 0 8px" }}>Stats (facultatif à la création)</div>
      <div className="vt-input-flow" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {FORM_INPUT_FIELDS.map((f) => (
          <Field key={f.key} label={f.label}>
            <input type="number" step="any" className="vt-input vt-mono" style={{ width: "100%" }} value={stats[f.key]} onChange={setField(f.key)} onKeyDown={focusNextInput} />
          </Field>
        ))}
      </div>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4 }}>
        KD, KDA, KD Diff, FK Diff et Clutch % sont calculés automatiquement.
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button
          className="vt-btn vt-btn-primary vt-cut-sm"
          onClick={() => {
            if (!name.trim()) return;
            onSave({
              id: uid(), name: name.trim(), nationality,
              teamHistory: team.trim() ? [{ id: uid(), team: team.trim(), since: "" }] : [],
              trophies: [],
              stats: computeDerived(stats),
            });
          }}
        >
          Créer
        </button>
      </div>
    </ModalShell>
  );
}
// ---------- profile edit: name, nationality, team history ----------
export function ProfileEditModal({ player, teamLogos, onSetLogo, onClose, onSave }) {
  const [name, setName] = useState(player.name);
  const [nationality, setNationality] = useState(player.nationality || "");
  const [history, setHistory] = useState(player.teamHistory || []);
  const [newTeam, setNewTeam] = useState("");
  const [newSince, setNewSince] = useState("");

  const today = () => new Date().toISOString().slice(0, 10);
  // Transfert : l'équipe en cours est automatiquement clôturée, un joueur n'a qu'un club à la fois
  const withTransfer = (h, team, since) => [
    ...h.map((e) => (e.until ? e : { ...e, until: since || today() })),
    { id: uid(), team, since: since || today(), until: "" },
  ];
  const addEntry = () => {
    if (!newTeam.trim()) return;
    setHistory((h) => withTransfer(h, newTeam.trim(), newSince.trim()));
    setNewTeam(""); setNewSince("");
  };
  const releasePlayer = () => setHistory((h) => h.map((e) => (e.until ? e : { ...e, until: today() })));
  const freeAgent = history.length > 0 && Boolean(history[history.length - 1].until);
  const removeEntry = (id) => setHistory((h) => h.filter((e) => e.id !== id));
  const updateEntry = (id, field, value) => setHistory((h) => h.map((e) => (e.id === id ? { ...e, [field]: value } : e)));

  return (
    <ModalShell title={`Modifier le profil — ${player.name}`} onClose={onClose} wide>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Nom du joueur *">
          <input className="vt-input" style={{ width: "100%" }} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Nationalité">
          <NationalitySelect value={nationality} onChange={setNationality} />
        </Field>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, margin: "16px 0 8px", flexWrap: "wrap" }}>
        <div className="vt-label" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          Historique d'équipes {freeAgent && <FreeAgentBadge />}
        </div>
        {history.some((e) => !e.until) && (
          <button type="button" className="vt-btn vt-cut-sm" style={{ padding: "4px 9px", fontSize: 11 }} onClick={releasePlayer} title="Clôture son équipe actuelle aujourd'hui">
            <UserX size={12} /> Rendre agent libre
          </button>
        )}
      </div>
      {history.length === 0 && <div style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 10 }}>Aucune équipe enregistrée.</div>}
      {history.map((e, i) => {
        const isCurrent = i === history.length - 1 && !e.until;
        return (
          <div key={e.id} className="vt-panel vt-cut-sm" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", marginBottom: 6, gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <TeamLogoUpload team={e.team} teamLogos={teamLogos} onSetLogo={onSetLogo} />
              <span className="vt-display" style={{ fontWeight: 600 }}>{e.team}</span>
              {isCurrent && <span className="vt-label" style={{ color: "var(--red)" }}>Actuelle</span>}
              <input
                className="vt-input" style={{ width: 100, fontSize: 12, padding: "5px 8px" }}
                placeholder="Depuis" value={e.since} onChange={(ev) => updateEntry(e.id, "since", ev.target.value)}
              />
              <span style={{ color: "var(--text-dim)", fontSize: 12 }}>→</span>
              <input
                className="vt-input" style={{ width: 100, fontSize: 12, padding: "5px 8px" }}
                placeholder="Jusqu'à" value={e.until || ""} onChange={(ev) => updateEntry(e.id, "until", ev.target.value)}
              />
            </div>
            <button className="vt-btn vt-cut-sm" style={{ padding: "4px 8px" }} onClick={() => removeEntry(e.id)}><Trash2 size={12} /></button>
          </div>
        );
      })}

      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
        <TeamLogoUpload team={newTeam} teamLogos={teamLogos} onSetLogo={onSetLogo} />
        <input className="vt-input" style={{ flex: "2 1 160px" }} placeholder="Nom de l'équipe" value={newTeam} onChange={(e) => setNewTeam(e.target.value)} />
        <input className="vt-input" style={{ flex: "1 1 120px" }} placeholder="Depuis (ex : 2024, Jan. 2024)" value={newSince} onChange={(e) => setNewSince(e.target.value)} />
        <button className="vt-btn vt-cut-sm" onClick={addEntry}><Plus size={14} /> Transférer</button>
      </div>
      <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 6 }}>
        Ajouter une équipe = transfert : l'équipe actuelle est clôturée à la même date et le joueur
        quitte automatiquement le roster actif de son ancien club. « Rendre agent libre » clôture son
        équipe sans lui en donner une nouvelle. Les tournois déjà joués ne changent pas.
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button
          className="vt-btn vt-btn-primary vt-cut-sm"
          onClick={() => {
            if (!name.trim()) return;
            // if the user typed a team but never clicked "Ajouter", include it anyway
            const finalHistory = newTeam.trim() ? withTransfer(history, newTeam.trim(), newSince.trim()) : history;
            onSave({ ...player, name: name.trim(), nationality, teamHistory: finalHistory });
          }}
        >
          Enregistrer
        </button>
      </div>
    </ModalShell>
  );
}
// ---------- raw stats correction (overwrite every field) ----------
export function StatsCorrectionModal({ player, onClose, onSave }) {
  const [stats, setStats] = useState(player.stats);
  const setField = (k) => (e) => setStats((s) => ({ ...s, [k]: e.target.value }));
  return (
    <ModalShell title={`Corriger les valeurs — ${player.name}`} onClose={onClose} wide>
      <p style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 12 }}>
        Écrase directement chaque valeur — utile après un import ou pour corriger une erreur.
        KD, KDA, KD Diff, FK Diff et Clutch % sont recalculés automatiquement, pas besoin de les saisir.
      </p>
      <div className="vt-input-flow" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {FORM_INPUT_FIELDS.map((f) => (
          <Field key={f.key} label={f.label}>
            <input type="number" step="any" className="vt-input vt-mono" style={{ width: "100%" }} value={stats[f.key]} onChange={setField(f.key)} onKeyDown={focusNextInput} />
          </Field>
        ))}
      </div>
      <div className="vt-label" style={{ margin: "16px 0 8px" }}>Détail multi-kills & clutches</div>
      <div className="vt-input-flow" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {DETAIL_STAT_FIELDS.map((f) => (
          <Field key={f.key} label={f.label}>
            <input type="number" step="1" min="0" className="vt-input vt-mono" style={{ width: "100%" }} value={stats[f.key] ?? ""} onChange={setField(f.key)} onKeyDown={focusNextInput} />
          </Field>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button className="vt-btn vt-btn-primary vt-cut-sm" onClick={() => onSave({ ...player, stats: computeDerived(resetAverageCounts(stats, player.stats)) })}>Enregistrer</button>
      </div>
    </ModalShell>
  );
}
// ---------- add a match: enter raw numbers, totals/averages recomputed ----------
export function AddMatchModal({ player, onClose, onSave }) {
  const [form, setForm] = useState(Object.fromEntries(MATCH_INPUT_FIELDS.map((k) => [k, ""])));
  const setField = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const labels = STAT_LABELS;

  return (
    <ModalShell title={`Ajouter un match — ${player.name}`} onClose={onClose} wide>
      <p style={{ fontSize: 13, color: "var(--text-dim)", marginBottom: 12 }}>
        Entre les chiffres de ce match : les totaux (Kill, Death, Round…) s'additionnent, et
        ACS / Rating / KAST deviennent une moyenne pondérée par le nombre de matchs joués. KD, KDA,
        KD Diff, FK Diff et Clutch % sont recalculés automatiquement.
      </p>
      <div className="vt-input-flow" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {MATCH_INPUT_FIELDS.map((k) => (
          <Field key={k} label={labels[k]}>
            <input type="number" step="any" className="vt-input vt-mono" style={{ width: "100%" }} value={form[k]} onChange={setField(k)} onKeyDown={focusNextInput} />
          </Field>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button
          className="vt-btn vt-btn-primary vt-cut-sm"
          onClick={() => onSave({ ...player, prevStats: player.stats, stats: applyMatchToStats(player.stats, form) })}
        >
          Ajouter et recalculer
        </button>
      </div>
    </ModalShell>
  );
}
// État des sauvegardes vers Supabase (les modifications s'affichent avant d'être enregistrées)
export function SaveStatus({ pending, failed, saved, onRetry }) {
  const base = { fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" };
  if (failed > 0) {
    return (
      <span style={{ ...base, color: "var(--red)" }} title="Une ou plusieurs modifications n'ont pas pu être enregistrées dans Supabase">
        ⚠ Non enregistré
        <button className="vt-btn vt-cut-sm" style={{ padding: "4px 8px", fontSize: 10 }} onClick={onRetry}>Réessayer</button>
      </span>
    );
  }
  if (pending > 0) {
    return <span style={{ ...base, color: "var(--text-dim)" }}><Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} /> Sauvegarde…</span>;
  }
  if (saved) return <span style={{ ...base, color: "var(--green)" }} title="Toutes les modifications sont enregistrées dans Supabase">● Enregistré</span>;
  return null;
}
// ---------- connexion (Supabase Auth) ----------
export function LoginModal({ onClose }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (authError) setError(authError.message);
    else onClose();
  };

  return (
    <ModalShell title="Connexion" onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Email">
          <input type="email" className="vt-input" style={{ width: "100%" }} value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
        </Field>
        <Field label="Mot de passe">
          <input type="password" className="vt-input" style={{ width: "100%" }} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 10 }}>
          Le compte se crée dans Supabase (Authentication → Users). Une fois les règles de
          sécurité activées, seul un compte connecté peut modifier les données.
        </div>
        {error && <div style={{ color: "var(--red)", fontSize: 13, marginBottom: 10 }}>{error}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
          <button type="submit" className="vt-btn vt-btn-primary vt-cut-sm" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
        </div>
      </form>
    </ModalShell>
  );
}
export function ImportModal({ onClose, onImport }) {
  const [status, setStatus] = useState(null);
  const fileRef = useRef(null);

  const handleFile = async (file) => {
    if (!file) return;
    setStatus("parsing");
    const ext = file.name.split(".").pop().toLowerCase();

    if (ext === "csv") {
      // chargé seulement quand on importe : allège le premier affichage de l'appli
      const { default: Papa } = await import("papaparse");
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          const rows = results.data.map(mapRow).filter((r) => r.name);
          onImport(rows);
          setStatus({ ok: true, count: rows.length });
        },
        error: () => setStatus({ ok: false }),
      });
      return;
    }

    if (["ods", "xlsx", "xls"].includes(ext)) {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const XLSX = await import("xlsx");
          const wb = XLSX.read(e.target.result, { type: "array" });
          const sheet = wb.Sheets[wb.SheetNames[0]];
          const raw = XLSX.utils.sheet_to_json(sheet, { defval: "" });
          const rows = raw.map(mapRow).filter((r) => r.name);
          onImport(rows);
          setStatus({ ok: true, count: rows.length });
        } catch {
          setStatus({ ok: false });
        }
      };
      reader.onerror = () => setStatus({ ok: false });
      reader.readAsArrayBuffer(file);
      return;
    }

    setStatus({ ok: false, unsupported: true });
  };

  return (
    <ModalShell title="Importer un tableur" onClose={onClose} wide>
      <p style={{ color: "var(--text-dim)", fontSize: 14, marginBottom: 14, lineHeight: 1.5 }}>
        Fichier .ods, .xlsx ou .csv avec <strong>une ligne par joueur</strong>. Colonnes reconnues,
        dans n'importe quel ordre : Joueur, Équipe, Nationalité, Match, Maps, Round, Rating, ACS,
        KDA, KD, Kill, Death, Assist, KAST, FK, FD, KD Diff, FK Diff, Clutch, Clutch Attempt,
        Clutch %. Si un joueur existe déjà (même nom), ses valeurs sont écrasées par celles du
        fichier, et un changement d'équipe est ajouté à son historique.
      </p>
      <div
        className="vt-cut-sm"
        style={{ border: "1px dashed var(--line)", padding: 28, textAlign: "center", cursor: "pointer" }}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files?.[0]); }}
      >
        <Upload size={22} style={{ marginBottom: 8, color: "var(--steel)" }} />
        <div className="vt-label">Glisse ton fichier .ods, .xlsx ou .csv ici, ou clique pour parcourir</div>
        <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.ods" style={{ display: "none" }} onChange={(e) => handleFile(e.target.files?.[0])} />
      </div>
      {status === "parsing" && <div style={{ marginTop: 12, color: "var(--text-dim)", fontSize: 13 }}>Lecture du fichier…</div>}
      {status?.ok && <div style={{ marginTop: 12, color: "var(--steel)", fontSize: 13 }}>{status.count} joueur(s) importé(s)/mis à jour.</div>}
      {status?.ok === false && !status.unsupported && <div style={{ marginTop: 12, color: "var(--red)", fontSize: 13 }}>Le fichier n'a pas pu être lu.</div>}
      {status?.unsupported && <div style={{ marginTop: 12, color: "var(--red)", fontSize: 13 }}>Format non reconnu — utilise un .ods, .xlsx ou .csv.</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 18 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Fermer</button>
      </div>
    </ModalShell>
  );
}
// ==================== tournaments ====================

export function TeamModal({ team, players, organizations = [], organizationsEnabled = false, teamIglEnabled = false, suggestIgl, suggestRoster, isCurrentTournament = false, onClose, onSave, onCreatePlayer }) {
  const isEdit = !!team;
  const [name, setName] = useState(team?.name || "");
  // "auto" = l'organisation qui porte ce nom (créée si elle n'existe pas encore)
  const [orgChoice, setOrgChoice] = useState(team?.organizationId || "auto");
  const sortedOrgs = [...organizations].sort((a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" }));
  const autoOrg = organizations.find((o) => normalizedTeamName(o.name) === normalizedTeamName(name));

  const save = () => {
    if (!name.trim()) return;
    const base = {
      id: team?.id || uid(), name: name.trim(), playerIds: selectedIds, eliminated: team?.eliminated || false,
      iglId: iglChoice && selectedIds.includes(iglChoice) ? iglChoice : null,
    };
    const extra = { freeAgentIds: freeAgentIds.filter((id) => departed.includes(id)), clubNames };
    if (!organizationsEnabled) { onSave({ ...base, organizationId: team?.organizationId || null }, null, extra); return; }
    if (orgChoice !== "auto") { onSave({ ...base, organizationId: orgChoice }, null, extra); return; }
    if (autoOrg) { onSave({ ...base, organizationId: autoOrg.id }, null, extra); return; }
    const created = { id: "org_" + uid(), name: name.trim(), rosterOverride: null };
    onSave({ ...base, organizationId: created.id }, created, extra);
  };
  const [playerIds, setPlayerIds] = useState(team?.playerIds || []);
  // Nouvelle équipe : tant que la sélection n'a pas été touchée, on reprend le roster actif de
  // l'équipe existante (même organisation ou même nom).
  const [touched, setTouched] = useState(Boolean(team));
  const suggestion = !touched && suggestRoster && name.trim()
    ? suggestRoster(name.trim(), orgChoice !== "auto" ? orgChoice : null)
    : null;
  const selectedIds = touched ? playerIds : (suggestion?.ids || []);
  // Tournoi actuel : joueurs du roster actuel de l'équipe qui ne sont pas inscrits. On propose
  // (décoché par défaut) de les rendre agents libres : ne pas jouer un tournoi ne veut pas
  // forcément dire avoir quitté l'équipe.
  const baseline = isEdit ? (team?.playerIds || []) : (suggestRoster && name.trim() ? suggestRoster(name.trim(), orgChoice !== "auto" ? orgChoice : null).ids : []);
  const clubNames = new Set([normalizedTeamName(name), ...(suggestRoster && name.trim() ? [normalizedTeamName(suggestRoster(name.trim(), orgChoice !== "auto" ? orgChoice : null).teamName)] : [])]);
  const departed = isCurrentTournament
    ? baseline.filter((id) => !selectedIds.includes(id) && clubNames.has(normalizedTeamName(currentTeam(players.find((p) => p.id === id) || {}))))
    : [];
  const [freeAgentIds, setFreeAgentIds] = useState([]);
  // IGL pour tout le tournoi ("" = aucun) ; une nouvelle équipe reprend le dernier IGL connu du club
  const [iglId, setIglId] = useState(team ? team.iglId || "" : null);
  const suggestedIgl = iglId === null && suggestIgl && name.trim() ? suggestIgl(name.trim(), orgChoice !== "auto" ? orgChoice : null) : null;
  const iglChoice = iglId === null ? (suggestedIgl && selectedIds.includes(suggestedIgl) ? suggestedIgl : "") : iglId;
  const [search, setSearch] = useState("");
  const [newPlayerName, setNewPlayerName] = useState("");

  const toggle = (id) => {
    setPlayerIds(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);
    setTouched(true);
  };

  const createAndAdd = () => {
    if (!newPlayerName.trim()) return;
    const p = onCreatePlayer(newPlayerName.trim());
    setPlayerIds([...selectedIds, p.id]);
    setTouched(true);
    setNewPlayerName("");
  };

  const filtered = players.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <ModalShell title={isEdit ? `Modifier l'équipe — ${team.name}` : "Nouvelle équipe"} onClose={onClose} wide>
      <Field label="Nom de l'équipe *">
        <input className="vt-input" style={{ width: "100%" }} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
      {organizationsEnabled && (
        <Field label="Organisation">
          <select className="vt-select" style={{ width: "100%" }} value={orgChoice} onChange={(e) => setOrgChoice(e.target.value)}>
            <option value="auto">{autoOrg ? `Automatique : ${autoOrg.name}` : "Automatique : nouvelle organisation avec ce nom"}</option>
            {sortedOrgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4 }}>
            Choisis une organisation existante si l'équipe a changé de nom : elle garde alors son historique.
          </div>
        </Field>
      )}

      <div className="vt-label" style={{ margin: "14px 0 8px" }}>Créer un nouveau joueur et l'ajouter</div>
      <div style={{ display: "flex", gap: 8 }}>
        <input className="vt-input" style={{ flex: 1 }} placeholder="Nom du joueur" value={newPlayerName} onChange={(e) => setNewPlayerName(e.target.value)} />
        <button className="vt-btn vt-cut-sm" onClick={createAndAdd}><Plus size={14} /> Créer</button>
      </div>

      <div className="vt-label" style={{ margin: "16px 0 8px" }}>Composition ({selectedIds.length} joueur{selectedIds.length > 1 ? "s" : ""})</div>
      {suggestion?.ids.length > 0 && (
        <div style={{ fontSize: 12, color: "var(--steel)", marginBottom: 8 }}>
          Roster actif de {suggestion.teamName} repris automatiquement — coche ou décoche pour l'ajuster.
        </div>
      )}
      {departed.length > 0 && (
        <div className="vt-panel vt-cut-sm" style={{ padding: 10, marginBottom: 8, fontSize: 13 }}>
          <span className="vt-label">Pas inscrits à ce tournoi</span>
          {departed.map((id) => (
            <label key={id} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, cursor: "pointer" }}>
              <input type="checkbox" checked={freeAgentIds.includes(id)}
                onChange={() => setFreeAgentIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))} />
              <span>{players.find((p) => p.id === id)?.name || "?"} a quitté l'équipe → <strong>agent libre</strong></span>
            </label>
          ))}
          <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 6 }}>
            Laisse décoché si le joueur fait toujours partie de l'équipe (remplaçant non inscrit, absent…).
          </div>
        </div>
      )}
      {isCurrentTournament && (
        <div style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 8 }}>
          Tournoi le plus récent : les joueurs cochés seront rattachés à cette équipe sur leur profil
          (transfert automatique s'ils étaient ailleurs ou agents libres).
        </div>
      )}
      <input className="vt-input" style={{ width: "100%", marginBottom: 8 }} placeholder="Rechercher un joueur…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="vt-panel vt-cut-sm vt-scroll" style={{ maxHeight: 220, overflowY: "auto" }}>
        {filtered.length === 0 && <div style={{ padding: 14, color: "var(--text-dim)", fontSize: 13 }}>Aucun joueur.</div>}
        {filtered.map((p) => (
          <label key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderBottom: "1px solid var(--line)", cursor: "pointer" }}>
            <input type="checkbox" checked={selectedIds.includes(p.id)} onChange={() => toggle(p.id)} />
            <span className="vt-display" style={{ fontSize: 14 }}>{p.name}</span>
            {currentTeam(p) ? <span style={{ fontSize: 12, color: "var(--text-dim)" }}>({currentTeam(p)})</span> : isFreeAgent(p) && <span style={{ fontSize: 12, color: "var(--gold)" }}>(agent libre)</span>}
          </label>
        ))}
      </div>

      <div style={{ marginTop: 16 }}>
        <Field label="IGL du tournoi">
          {teamIglEnabled ? (
            <>
              <select className="vt-select" style={{ width: "100%", color: iglChoice ? undefined : "var(--text-dim)" }} value={iglChoice} onChange={(e) => setIglId(e.target.value)}>
                <option value="">— Aucun (à cocher match par match) —</option>
                {selectedIds.map((id) => <option key={id} value={id}>{players.find((p) => p.id === id)?.name || "?"}</option>)}
              </select>
              <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 4 }}>
                Compte comme IGL dans chaque match de ce tournoi où l'IGL de l'équipe n'est pas coché
                (et seulement s'il a joué le match). Un IGL choisi dans un match reste prioritaire.
                {iglId === null && suggestedIgl && iglChoice === suggestedIgl && <> Repris du dernier IGL connu du club.</>}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
              Disponible après le script SQL <span className="vt-mono">supabase/etape-igl-tournoi.sql</span> (à exécuter une fois dans Supabase, puis recharger la page).
            </div>
          )}
        </Field>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
        <button className="vt-btn vt-cut-sm" onClick={onClose}>Annuler</button>
        <button
          className="vt-btn vt-btn-primary vt-cut-sm"
          onClick={save}
        >
          {isEdit ? "Enregistrer" : "Créer l'équipe"}
        </button>
      </div>
    </ModalShell>
  );
}
