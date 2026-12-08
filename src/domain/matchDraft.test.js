import { describe, it, expect } from "vitest";
import { draftKey, readDraft, writeDraft, clearDraft } from "./matchDraft.js";

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };

describe("brouillon de match", () => {
  it("écrit, relit et supprime un brouillon", () => {
    const s = memory();
    const key = draftKey("t1", null);
    expect(key).toBe("valtrack:match-draft:t1:new");
    writeDraft(key, { label: "J1" }, s);
    expect(readDraft(key, s).data).toEqual({ label: "J1" });
    clearDraft(key, s);
    expect(readDraft(key, s)).toBe(null);
  });
  it("ignore un stockage illisible ou indisponible", () => {
    const s = memory();
    s.setItem("k", "{pas du json");
    expect(readDraft("k", s)).toBe(null);
    const broken = { getItem: () => { throw new Error("bloqué"); }, setItem: () => { throw new Error("plein"); } };
    expect(readDraft("k", broken)).toBe(null);
    expect(() => writeDraft("k", {}, broken)).not.toThrow();
  });
});
