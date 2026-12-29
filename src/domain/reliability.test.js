import { describe, it, expect } from "vitest";
import { validateMatch } from "./matchValidation.js";
import { parseLooseDate, tenureInTeam } from "./tenure.js";
import { buildTeamPage } from "./teamPage.js";
import { computeParticipation } from "./participation.js";
import { computeMvpMj } from "./records.js";
import { chronologicalTournaments, computePlayerElo, computeEloState, computeTeamElo, orgKeyOf, ELO_START } from "./elo.js";

const five = (p) => [1, 2, 3, 4, 5].map((n) => p + n);
const teamA = { id: "a", name: "DRX", playerIds: [...five("d"), "d6"] };
const teamB = { id: "b", name: "T1", playerIds: five("t") };
const map = (a, b, lineupA = five("d"), lineupB = five("t")) => ({ a, b, lineupA, lineupB });

describe("A1 · validation d'un match", () => {
  const base = { teamAId: "a", teamBId: "b", mapScores: [map(13, 8), map(13, 10)] };
  it("un match correct passe", () => {
    expect(validateMatch(base, { teamA, teamB })).toMatchObject({ ok: true, errors: [], warnings: [] });
  });
  it("bloque : score incomplet, égalité, équipes identiques", () => {
    expect(validateMatch({ ...base, mapScores: [map(13, "")] }, { teamA, teamB }).errors[0]).toMatch(/un seul des deux scores/);
    expect(validateMatch({ ...base, mapScores: [map(12, 12)] }, { teamA, teamB }).errors[0]).toMatch(/égalité/);
    expect(validateMatch({ ...base, teamBId: "a" }, { teamA, teamB }).errors[0]).toMatch(/identiques/);
  });
  it("bloque : vainqueur qui contredit le score", () => {
    expect(validateMatch({ ...base, winnerTeamId: "b" }, { teamA, teamB }).errors[0]).toMatch(/contredit/);
  });
  it("bloque : IGL qui n'a joué aucune map", () => {
    expect(validateMatch({ ...base, igl: { A: "d6" } }, { teamA, teamB }).errors[0]).toMatch(/IGL/);
    expect(validateMatch({ ...base, igl: { A: "d1" } }, { teamA, teamB }).ok).toBe(true);
  });
  it("confirmation : compo qui n'est pas en 5 contre 5", () => {
    const r = validateMatch({ ...base, mapScores: [map(13, 8, ["d1", "d2", "d3", "d4"])] }, { teamA, teamB });
    expect(r.ok).toBe(true);
    expect(r.warnings[0]).toMatch(/4 joueurs pour DRX/);
  });
  it("une map vide (ligne pas encore remplie) est ignorée", () => {
    expect(validateMatch({ ...base, mapScores: [map(13, 8), map("", "")] }, { teamA, teamB }).ok).toBe(true);
  });
});

describe("A2 · longévité au club", () => {
  it("lit les formats de date courants", () => {
    expect(parseLooseDate("2024-03-10")).toBe("2024-03-10");
    expect(parseLooseDate("Jan. 2024")).toBe("2024-01-01");
    expect(parseLooseDate("mars 2024", "end")).toBe("2024-03-31");
    expect(parseLooseDate("2024", "end")).toBe("2024-12-31");
    expect(parseLooseDate("")).toBe(null);
  });
  it("additionne les passages au lieu de prendre la 1re et la dernière date", () => {
    const player = { teamHistory: [
      { team: "DRX", since: "2020-01-01", until: "2021-01-01" },
      { team: "T1", since: "2021-01-01", until: "2024-01-01" },
      { team: "DRX", since: "2024-01-01", until: "2025-01-01" },
    ] };
    const t = tenureInTeam(player, new Set(["drx"]), "2026-01-01");
    expect(t.years).toBeCloseTo(2, 1);
    expect(t.stints).toBe(2);
  });
  it("un passage en cours compte jusqu'à aujourd'hui", () => {
    const player = { teamHistory: [{ team: "DRX", since: "2023-01-01", until: "" }] };
    expect(tenureInTeam(player, new Set(["drx"]), "2026-01-01").years).toBeCloseTo(3, 1);
  });
  it("page équipe : la durée sert aux Légendes", () => {
    const players = [...five("d"), ...five("t")].map((id) => ({ id, name: id, teamHistory: [] }));
    players[0].teamHistory = [
      { team: "DRX", since: "2020-01-01", until: "2021-01-01" },
      { team: "T1", since: "2021-01-01", until: "2024-01-01" },
      { team: "DRX", since: "2024-01-01", until: "" },
    ];
    const t = { id: "t", name: "Split", type: "Split", date: "2025-01-01", teams: [teamA, teamB], matches: [] };
    const page = buildTeamPage(orgKeyOf(teamA), [t], players, { today: "2026-01-01" });
    const d1 = page.members.find((m) => m.id === "d1");
    expect(d1.tenureYears).toBeCloseTo(3, 1); // 1 an + 2 ans, pas 6
  });
});

describe("A3 · bonus de tournoi pondéré par la participation", () => {
  it("un 6e joueur qui n'a joué aucune map ne prend rien, un titulaire prend tout", () => {
    const t = {
      id: "t", name: "Champions", type: "Champions", date: "2026-01-01", finished: true, winnerTeamId: "a",
      teams: [teamA, teamB],
      matches: [{ id: "m", teamAId: "a", teamBId: "b", mapScores: [map(13, 8), map(13, 10)] }],
    };
    const elo = computePlayerElo([t]);
    const fromMatch = elo.get("t1").elo; // perdant : pas de bonus
    expect(fromMatch).toBeLessThan(ELO_START);
    expect(elo.get("d6")?.elo ?? ELO_START).toBe(ELO_START); // remplaçant sans map : ni match ni bonus
    const d1History = elo.get("d1").history.find((h) => h.type === "trophy");
    expect(d1History.delta).toBe(100);
  });
});

describe("A4 · ordre chronologique", () => {
  it("un tournoi sans date passe après les tournois datés", () => {
    const list = chronologicalTournaments([{ id: "x", date: "" }, { id: "b", date: "2025-01-01" }, { id: "a", date: "2024-01-01" }]);
    expect(list.map((t) => t.id)).toEqual(["a", "b", "x"]);
  });
});

describe("A5 · Elo calculé une seule fois par état des données", () => {
  it("même tableau de tournois → même résultat, réutilisé", () => {
    const t = [{ id: "t", name: "S", date: "2026-01-01", teams: [teamA, teamB], matches: [{ id: "m", teamAId: "a", teamBId: "b", mapScores: [map(13, 8)] }] }];
    expect(computeEloState(t)).toBe(computeEloState(t));
    expect(computeTeamElo(t)).toBe(computeTeamElo(t));
    // un nouveau tableau (données modifiées) est recalculé
    expect(computeEloState([...t])).not.toBe(computeEloState(t));
    expect(computeEloState([...t]).players.get("d1").elo).toBe(computeEloState(t).players.get("d1").elo);
  });
});

describe("A6 · joueur dans aucune des deux équipes", () => {
  it("n'est plus compté chez l'équipe B", () => {
    const m = { mapScores: [{ a: 13, b: 5 }], stats: { d1: { kill: 1 }, intrus: { kill: 9 } } };
    const p = computeParticipation(m, teamA, teamB);
    expect(p.has("intrus")).toBe(false);
    expect(p.get("d1").side).toBe("A");
  });
  it("n'est ni MVP ni MJ", () => {
    // tous les titulaires ont un Rating (règle des 8 sur 10) ; l'intrus a le meilleur
    const low = Object.fromEntries([...five("d"), ...five("t")].map((id) => [id, { rating: 0.5 }]));
    const stats = { ...low, d1: { rating: 1.2 }, t1: { rating: 1.0 }, intrus: { rating: 2.5 } };
    expect(computeMvpMj(stats, teamA, teamB)).toMatchObject({ mvpId: "d1", mjId: "t1" });
  });
});
