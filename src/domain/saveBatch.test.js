import { describe, it, expect } from "vitest";
import { makeBatch, isEmptyBatch, batchKeys, retryBatch, splitBatch, emptyBatch } from "./saveBatch.js";
import { saveKey, recordFailure, recordSuccess, retryPlan } from "./saveQueue.js";
import { buildSavePayload, isMissingFunctionError } from "../valtrackDb.js";

const match = { id: "m1", label: "J1", teamAId: "a", teamBId: "b", appliedToStats: true, order: 2, mapScores: [{ a: 13, b: 5 }], stats: { p1: { rating: 1.2 }, p2: { rating: 0.9 } } };
const tournament = { id: "t1", name: "Masters", type: "Masters", date: "2026-02-01", format: {}, finished: true, winnerTeamId: "a", teams: [{ id: "a", name: "DRX", playerIds: ["p1"] }], matches: [match] };
const p1 = { id: "p1", name: "Zest", stats: { match: 3 }, trophies: [] };

describe("lot d'une action complète", () => {
  it("vide ou non", () => {
    expect(isEmptyBatch(makeBatch())).toBe(true);
    expect(isEmptyBatch(makeBatch({ players: [] }))).toBe(true);
    expect(isEmptyBatch(makeBatch({ players: [p1] }))).toBe(false);
  });
  it("clés couvertes : un match complet couvre aussi son ordre et son drapeau « appliqué »", () => {
    const keys = batchKeys(makeBatch({ players: [p1], matches: [{ tournamentId: "t1", match }], matchUpdates: [{ tournamentId: "t1", matchId: "m2", applied: true }] }));
    expect(keys).toEqual(["player:p1", "match:t1:m1", "matchOrder:t1:m1", "matchApplied:t1:m1", "matchPhase:t1:m1", "matchApplied:t1:m2"]);
  });
  it("lignes envoyées à valtrack_save", () => {
    const payload = buildSavePayload(makeBatch({
      players: [p1], tournaments: [tournament],
      teams: [{ tournamentId: "t1", team: tournament.teams[0] }],
      matches: [{ tournamentId: "t1", match }],
      matchUpdates: [{ tournamentId: "t1", matchId: "m3", applied: false }],
    }));
    expect(payload.players[0]).toMatchObject({ id: "p1", name: "Zest", stats: { match: 3 } });
    expect(payload.tournaments[0]).toMatchObject({ id: "t1", winner_team_id: "a", finished: true, tournament_date: "2026-02-01" });
    expect(payload.teams[0]).toMatchObject({ id: "a", tournament_id: "t1", player_ids: ["p1"] });
    expect(payload.matches[0].row).toMatchObject({ id: "m1", tournament_id: "t1", applied_to_stats: true });
    expect(payload.matches[0].stats.map((r) => [r.match_id, r.player_id])).toEqual([["m1", "p1"], ["m1", "p2"]]);
    // mise à jour partielle : seulement ce qui change
    expect(Object.keys(payload.match_updates[0]).sort()).toEqual(["applied_to_stats", "id", "updated_at"]);
    expect(payload.organizations).toEqual([]);
  });
  it("fonction absente (script pas exécuté) : on revient aux écritures séparées", () => {
    expect(isMissingFunctionError({ code: "PGRST202", message: "Could not find the function public.valtrack_save(payload)" })).toBe(true);
    expect(isMissingFunctionError({ code: "42501", message: "permission denied" })).toBe(false);
    expect(isMissingFunctionError(null)).toBe(false);
  });
});

describe("nouvelle tentative", () => {
  it("un seul lot avec la version actuelle de chaque élément en échec", () => {
    let failures = new Map();
    // un match et ses joueurs en échec, puis une version plus récente du joueur en échec aussi
    failures = recordFailure(failures, batchKeys(makeBatch({ players: [p1], matches: [{ tournamentId: "t1", match }] })), { seq: 1, context: "x" });
    failures = recordFailure(failures, [saveKey.setting("agents"), saveKey.player("gone")], { seq: 2, context: "y" });
    const current = { ...p1, stats: { match: 4 } };
    const { batch, deletedPlayerIds, others } = retryBatch(retryPlan(failures), { players: [current], tournaments: [tournament] });
    expect(batch.players).toEqual([current]);
    expect(batch.matches.map((m) => m.match.id)).toEqual(["m1"]);
    expect(batch.matchUpdates).toEqual([]); // ordre et drapeau couverts par le match complet
    expect(deletedPlayerIds).toEqual(["gone"]);
    expect(others).toEqual(["setting:agents"]);
  });
  it("mises à jour partielles seules : regroupées par match", () => {
    const keys = [saveKey.matchApplied("t1", "m1"), saveKey.matchOrder("t1", "m1")];
    const { batch } = retryBatch(keys, { tournaments: [tournament] });
    expect(batch.matchUpdates).toEqual([{ tournamentId: "t1", matchId: "m1", applied: true, order: 2 }]);
  });
  it("rattachement à une phase : seul l'identifiant de phase est envoyé, même en réessayant", () => {
    const linked = { ...tournament, matches: [{ ...match, phaseId: "ph1" }] };
    const sent = makeBatch({ tournaments: [linked], matchUpdates: [{ tournamentId: "t1", matchId: "m1", phaseId: "ph1" }] });
    const { batch } = retryBatch(batchKeys(sent), { tournaments: [linked] });
    [sent, batch].forEach((b) => {
      const payload = buildSavePayload(b);
      expect(payload.matches).toEqual([]);
      expect(payload.match_updates).toEqual([{ id: "m1", phase_id: "ph1", updated_at: expect.any(String) }]);
    });
  });
  it("la réussite d'un lot efface tous ses échecs", () => {
    const keys = batchKeys(makeBatch({ players: [p1], matches: [{ tournamentId: "t1", match }] }));
    const failures = recordFailure(new Map(), keys, { seq: 1 });
    expect(recordSuccess(failures, keys, 2).size).toBe(0);
  });
});

describe("lots découpés en paquets de mises à jour de matchs", () => {
  const ups = (n) => Array.from({ length: n }, (_, i) => ({ tournamentId: "t1", matchId: `m${i}`, phaseId: "p" }));
  it("petit lot : inchangé", () => {
    const b = makeBatch({ tournaments: [{ id: "t1" }], matchUpdates: ups(15) });
    expect(splitBatch(b)).toEqual([b]);
  });
  it("59 rattachements : 4 paquets, le tournoi et les joueurs dans le premier seulement", () => {
    const b = makeBatch({ tournaments: [{ id: "t1" }], players: [{ id: "p1" }], matchUpdates: ups(59) });
    const parts = splitBatch(b);
    expect(parts.map((p) => p.matchUpdates.length)).toEqual([15, 15, 15, 14]);
    expect(parts[0]).toMatchObject({ tournaments: [{ id: "t1" }], players: [{ id: "p1" }] });
    parts.slice(1).forEach((p) => expect({ ...p, matchUpdates: [] }).toEqual(emptyBatch()));
    expect(parts.flatMap((p) => p.matchUpdates)).toEqual(b.matchUpdates);
  });
  it("chaque paquet a ses propres clés : un échec ne concerne que ses matchs", () => {
    const parts = splitBatch(makeBatch({ tournaments: [{ id: "t1" }], matchUpdates: ups(20) }));
    const keys = parts.map(batchKeys);
    expect(keys[0]).toContain(saveKey.tournament("t1"));
    expect(keys[1]).toEqual(ups(20).slice(15).map((u) => saveKey.matchPhase("t1", u.matchId)));
  });
});
