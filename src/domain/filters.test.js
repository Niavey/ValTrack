import { describe, it, expect } from "vitest";
import { DEFAULT_DATA_FILTERS, filterTournamentScope, filterOptions } from "./filters.js";

const base = { ...DEFAULT_DATA_FILTERS, types: { ...DEFAULT_DATA_FILTERS.types } };
const t2024 = { id: "a", name: "Split 2024", type: "Split", date: "2024-03-01",
  teams: [{ id: "x1", name: "Old Name", organizationId: "org1", playerIds: [] }, { id: "y1", name: "Rival", playerIds: [] }],
  matches: [{ id: "m1", teamAId: "x1", teamBId: "y1" }] };
const t2025 = { id: "b", name: "Masters 2025", type: "Masters", date: "2025-06-01",
  teams: [{ id: "x2", name: "New Name", organizationId: "org1", playerIds: [] }, { id: "z2", name: "Other", playerIds: [] }],
  matches: [{ id: "m2", teamAId: "x2", teamBId: "z2" }] };

describe("filtres", () => {
  it("l'équipe est suivie par organisation, malgré le changement de nom", () => {
    const scope = filterTournamentScope([t2024, t2025], { ...base, team: "org1" });
    expect(scope.flatMap((t) => t.matches.map((m) => m.id))).toEqual(["m1", "m2"]);
  });
  it("options dépendantes : l'année limite les tournois et les équipes proposés", () => {
    const opts = filterOptions([t2024, t2025], { ...base, year: "2025" }, [{ id: "org1", name: "Org Officielle" }]);
    expect(opts.years).toEqual(["2025", "2024"]);
    expect(opts.tournamentOptions.map((t) => t.id)).toEqual(["b"]);
    expect(opts.teams.map((t) => t.name)).toEqual(["Org Officielle", "Other"]);
  });
  it("sans organisation, le nom affiché est le plus récent", () => {
    const opts = filterOptions([t2024, t2025], base);
    expect(opts.teams.find((t) => t.key === "org1").name).toBe("New Name");
  });
});
