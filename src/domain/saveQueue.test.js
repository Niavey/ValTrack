import { describe, it, expect } from "vitest";
import { saveKey, fullMatchKeys, parseSaveKey, recordFailure, recordSuccess, retryPlan } from "./saveQueue.js";

describe("file de sauvegarde par élément", () => {
  const p1 = saveKey.player("p1");
  const m1 = saveKey.match("t1", "m1");
  it("une sauvegarde réussie plus récente efface l'échec du même élément", () => {
    let f = recordFailure(new Map(), [p1, m1], { seq: 1, context: "x" });
    f = recordSuccess(f, [p1], 2);
    expect([...f.keys()]).toEqual([m1]);
  });
  it("une réussite plus ancienne n'efface pas un échec plus récent", () => {
    let f = recordFailure(new Map(), [p1], { seq: 5, context: "x" });
    f = recordSuccess(f, [p1], 3);
    expect(f.has(p1)).toBe(true);
  });
  it("le dernier échec remplace le précédent pour un même élément", () => {
    let f = recordFailure(new Map(), [p1], { seq: 1, context: "a" });
    f = recordFailure(f, [p1], { seq: 2, context: "b" });
    expect(f.size).toBe(1);
    expect(f.get(p1).context).toBe("b");
  });
  it("réécrit organisations et tournois avant équipes et matchs", () => {
    let f = recordFailure(new Map(), [m1], { seq: 1 });
    f = recordFailure(f, [saveKey.team("t1", "a")], { seq: 2 });
    f = recordFailure(f, [saveKey.tournament("t1")], { seq: 3 });
    f = recordFailure(f, [saveKey.org("o1")], { seq: 4 });
    expect(retryPlan(f).map((k) => parseSaveKey(k).kind)).toEqual(["org", "tournament", "team", "match"]);
    expect(parseSaveKey(m1).parts).toEqual(["t1", "m1"]);
  });
});

describe("écritures partielles d'un match", () => {
  it("changer l'ordre n'efface pas l'échec de la sauvegarde complète", () => {
    let f = recordFailure(new Map(), fullMatchKeys("t1", "m1"), { seq: 1 });
    f = recordSuccess(f, [saveKey.matchOrder("t1", "m1")], 2);
    expect(f.has(saveKey.match("t1", "m1"))).toBe(true);
    expect(f.has(saveKey.matchOrder("t1", "m1"))).toBe(false);
  });
  it("une sauvegarde complète réussie efface aussi l'échec d'un changement d'ordre", () => {
    let f = recordFailure(new Map(), [saveKey.matchOrder("t1", "m1")], { seq: 1 });
    f = recordSuccess(f, fullMatchKeys("t1", "m1"), 2);
    expect(f.size).toBe(0);
  });
});
