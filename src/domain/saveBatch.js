import { saveKey, fullMatchKeys, parseSaveKey } from "./saveQueue.js";
import { dataIndex, byId } from "./dataIndex.js";

// Lot d'écritures d'une action complète (enregistrer un match, terminer un tournoi, inscrire
// une équipe…). Le lot est envoyé d'un coup à Supabase (fonction valtrack_save) et écrit dans
// une seule transaction : soit tout est enregistré, soit rien.
//   organizations, players, tournaments : objets de l'appli
//   teams   : [{ tournamentId, team }]
//   matches : [{ tournamentId, match }] — match complet, stats comprises
//   matchUpdates : [{ tournamentId, matchId, applied?, order?, phaseId? }] — mises à jour partielles
export const emptyBatch = () => ({ organizations: [], players: [], tournaments: [], teams: [], matches: [], matchUpdates: [] });

export function makeBatch(parts = {}) {
  const b = emptyBatch();
  Object.keys(b).forEach((k) => { if (parts[k]) b[k] = [...parts[k]]; });
  return b;
}

export const isEmptyBatch = (b) => Object.values(b).every((list) => !list.length);

// Clés de suivi des échecs couvertes par le lot (une réussite les efface toutes)
export function batchKeys(b) {
  const keys = [
    ...b.organizations.map((o) => saveKey.org(o.id)),
    ...b.players.map((p) => saveKey.player(p.id)),
    ...b.tournaments.map((t) => saveKey.tournament(t.id)),
    ...b.teams.map(({ tournamentId, team }) => saveKey.team(tournamentId, team.id)),
    ...b.matches.flatMap(({ tournamentId, match }) => fullMatchKeys(tournamentId, match.id)),
    ...b.matchUpdates.flatMap(({ tournamentId, matchId, applied, order, phaseId }) => [
      ...(applied !== undefined ? [saveKey.matchApplied(tournamentId, matchId)] : []),
      ...(order !== undefined ? [saveKey.matchOrder(tournamentId, matchId)] : []),
      ...(phaseId !== undefined ? [saveKey.matchPhase(tournamentId, matchId)] : []),
    ]),
  ];
  return [...new Set(keys)];
}

const BATCH_KINDS = new Set(["org", "player", "tournament", "team", "match", "matchOrder", "matchApplied", "matchPhase"]);

// Nouvelle tentative : un seul lot avec la version ACTUELLE de chaque élément en échec.
// Renvoie aussi les joueurs supprimés depuis (à supprimer à part) et les autres clés
// (réglages, logos…) qui gardent leur propre écriture.
export function retryBatch(keys, { players = [], tournaments = [], organizations = [] }) {
  const batch = emptyBatch();
  const deletedPlayerIds = [];
  const others = [];
  const failed = new Set(keys);
  const updates = new Map();
  keys.forEach((key) => {
    const { kind, parts } = parseSaveKey(key);
    if (!BATCH_KINDS.has(kind)) { others.push(key); return; }
    const t = dataIndex(tournaments).tournament(parts[0]);
    if (kind === "player") {
      const p = byId(players).get(parts[0]);
      if (p) batch.players.push(p); else deletedPlayerIds.push(parts[0]);
    } else if (kind === "org") {
      const org = organizations.find((o) => o.id === parts[0]);
      if (org) batch.organizations.push(org);
    } else if (kind === "tournament") {
      if (t) batch.tournaments.push(t);
    } else if (kind === "team") {
      const team = t?.teams.find((x) => x.id === parts[1]);
      if (team) batch.teams.push({ tournamentId: t.id, team });
    } else if (kind === "match") {
      const match = t?.matches.find((x) => x.id === parts[1]);
      if (match) batch.matches.push({ tournamentId: t.id, match });
    } else {
      // déjà couvert si la sauvegarde complète du même match est rejouée
      if (failed.has(saveKey.match(parts[0], parts[1]))) return;
      const match = t?.matches.find((x) => x.id === parts[1]);
      if (!match) return;
      const u = updates.get(match.id) || { tournamentId: t.id, matchId: match.id };
      if (kind === "matchApplied") u.applied = Boolean(match.appliedToStats);
      if (kind === "matchOrder") u.order = match.order;
      if (kind === "matchPhase") u.phaseId = match.phaseId || null;
      updates.set(match.id, u);
    }
  });
  batch.matchUpdates = [...updates.values()];
  return { batch, deletedPlayerIds, others };
}

// Mises à jour partielles de matchs envoyées au plus par paquets de cette taille : un gros lot
// (ex. rattacher 59 matchs à leurs phases) dépassait le délai d'une requête Supabase.
export const MATCH_UPDATES_PER_BATCH = 15;

// Découpe un lot : le premier garde tout le reste (tournoi, joueurs, matchs complets…) et le
// premier paquet de mises à jour ; les suivants ne contiennent qu'un paquet chacun. Chaque lot
// est suivi à part : en cas d'échec, « Réessayer » ne renvoie que les paquets non enregistrés.
export function splitBatch(batch, size = MATCH_UPDATES_PER_BATCH) {
  const updates = batch.matchUpdates;
  if (updates.length <= size) return [batch];
  const out = [{ ...batch, matchUpdates: updates.slice(0, size) }];
  for (let i = size; i < updates.length; i += size) out.push({ ...emptyBatch(), matchUpdates: updates.slice(i, i + size) });
  return out;
}
