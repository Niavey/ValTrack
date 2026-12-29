import { describe, it, expect } from "vitest";
import { csvCell, toCsv, exportFileName, buildBackup } from "./exports.js";

describe("cellules CSV", () => {
  it("nombres à la française, vides, booléens, listes", () => {
    expect(csvCell(1.25)).toBe("1,25");
    expect(csvCell(0.1 + 0.2)).toBe("0,3");
    expect(csvCell(-7)).toBe("-7");
    expect(csvCell(NaN)).toBe("");
    expect(csvCell(null)).toBe("");
    expect(csvCell("")).toBe("");
    expect(csvCell(true)).toBe("oui");
    expect(csvCell(["Jett", "Raze"])).toBe("Jett, Raze");
  });
  it("échappement des séparateurs, guillemets, retours à la ligne", () => {
    expect(csvCell("Poule A; J1")).toBe('"Poule A; J1"');
    expect(csvCell('Le "boss"')).toBe('"Le ""boss"""');
    expect(csvCell("deux\nlignes")).toBe('"deux\nlignes"');
    expect(csvCell("Équipe é")).toBe("Équipe é");
  });
  it("une cellule qui ressemble à une formule n'est pas exécutée", () => {
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("+33")).toBe("'+33");
    expect(csvCell("-0,7")).toBe("-0,7");
  });
});

describe("fichier CSV", () => {
  it("en-tête, lignes, séparateur point-virgule, BOM UTF-8", () => {
    const csv = toCsv([{ label: "Joueur", value: (r) => r.name }, { label: "Rating", value: (r) => r.rating }],
      [{ name: "Kairo", rating: 1.28 }, { name: "Vexa", rating: null }]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual(["Joueur;Rating", "Kairo;1,28", "Vexa;", ""]);
  });
  it("nom de fichier lisible et daté", () => {
    expect(exportFileName("Classement — Split 1 2026", "csv", new Date("2026-12-26T10:00:00Z"))).toBe("valtrack-classement-split-1-2026-2026-12-26.csv");
    expect(exportFileName("", "json", new Date("2026-01-02T00:00:00Z"))).toBe("valtrack-export-2026-01-02.json");
  });
});

describe("sauvegarde complète", () => {
  it("toutes les données, avec un résumé", () => {
    const b = buildBackup({ players: [{ id: "p" }], tournaments: [{ id: "t", matches: [{ id: "m1" }, { id: "m2" }] }], teamLogos: { x: "url" } }, new Date("2026-12-26T00:00:00Z"));
    expect(b).toMatchObject({ app: "ValTrack", version: 1, exportedAt: "2026-12-26T00:00:00.000Z", counts: { players: 1, tournaments: 1, matches: 2, organizations: 0 } });
    expect(b.data.teamLogos).toEqual({ x: "url" });
    expect(JSON.parse(JSON.stringify(b)).data.tournaments[0].matches).toHaveLength(2);
  });
});

describe("stats de joueur exportées", async () => {
  const { statExportValue } = await import("./exports.js");
  it("arrondi comme à l'écran, pourcentages en 0–100", () => {
    expect(statExportValue(1.2345, { decimals: 2 })).toBe(1.23);
    expect(statExportValue(0.734, { key: "kast", decimals: 0, suffix: "%" })).toBe(73);
    // clutch % calculé, déjà sur 100 : 1 % reste 1 %
    expect(statExportValue(1, { key: "clutchPct", decimals: 0, suffix: "%" })).toBe(1);
    expect(statExportValue("71,5", { decimals: 1, suffix: "%" })).toBe(71.5);
    expect(statExportValue("", { decimals: 0 })).toBe(null);
  });
});
