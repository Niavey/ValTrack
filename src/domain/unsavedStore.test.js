import { describe, it, expect, beforeEach } from "vitest";
import { storeUnsaved, readUnsaved, clearUnsaved, summarizeUnsaved, UNSAVED_STORAGE_KEY } from "./unsavedStore.js";
import { makeBatch } from "./saveBatch.js";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

describe("modifications non enregistrées", () => {
  beforeEach(() => mem.clear());
  it("gardées, relues, puis effacées ; un lot vide efface", () => {
    const batch = makeBatch({ players: [{ id: "p1", name: "Kairo" }], matches: [{ tournamentId: "t1", match: { id: "m1", label: "Finale" } }] });
    storeUnsaved(batch, "2026-12-30T10:00:00Z");
    expect(readUnsaved()).toEqual({ savedAt: "2026-12-30T10:00:00Z", batch });
    storeUnsaved(makeBatch({}));
    expect(readUnsaved()).toBe(null);
    storeUnsaved(batch); clearUnsaved();
    expect(mem.has(UNSAVED_STORAGE_KEY)).toBe(false);
  });
  it("copie illisible : ignorée", () => {
    mem.set(UNSAVED_STORAGE_KEY, "{pas du json");
    expect(readUnsaved()).toBe(null);
  });
  it("résumé lisible", () => {
    const batch = makeBatch({ players: [{ id: "p1", name: "Kairo" }], matches: [{ tournamentId: "t1", match: { id: "m1", label: "Finale" } }] });
    expect(summarizeUnsaved(batch, [{ id: "t1", name: "Masters" }])).toEqual({ count: 2, items: ["Match Finale (Masters)", "Joueur Kairo"] });
  });
});
