import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { DESIGNATION_MANQUANTE, familleDepuisDesignation, importerStock, preparerImport } from "@/services/import-stock";
import { unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

describe("Import du stock magasin", () => {
  it("prend le prix net comme prix d'achat et de vente, et regroupe les doublons", () => {
    const p = preparerImport([
      { n: 2, reference: "apl11149", quantite: "1", designation: "ROTULE DE DIRECTION - APLUS", prixNet: "5.0999999999999996" },
      { n: 3, reference: "TEC1", designation: "PLAQUETTE DE FREIN", prixNet: "58.378" },
      { n: 4, reference: "TEC1", quantite: "1" },
      { n: 5, reference: "X9", quantite: "2" },
    ]);
    expect(p).toHaveLength(3);
    expect(p[0]).toMatchObject({ reference: "APL11149", prixHT: 510, quantite: 1, categorie: "Suspension et direction", alertes: [] });
    expect(p[1]).toMatchObject({ prixHT: 5838, quantite: 1, designation: "PLAQUETTE DE FREIN", lignes: [3, 4] });
    expect(p[1].alertes[0]).toContain("regroupées");
    expect(p[2]).toMatchObject({ designation: DESIGNATION_MANQUANTE, prixHT: 0, quantite: 2, categorie: null });
    expect(p[2].alertes).toEqual(["Désignation manquante", "Prix net manquant"]);
  });

  it("devine la famille d'après la désignation", () => {
    expect(familleDepuisDesignation("FILTRE HUILE PURFLUX")).toBe("Filtration");
    expect(familleDepuisDesignation("HUILE GUTTMANN 5W30 5L")).toBe("Huiles et liquides");
    expect(familleDepuisDesignation("LAMPE NEOLUX H7 - PX26D")).toBe("Éclairage");
    expect(familleDepuisDesignation("21/5W 12V BAY15D")).toBe("Éclairage");
    expect(familleDepuisDesignation("W21W 12V")).toBe("Éclairage");
    expect(familleDepuisDesignation("CLK H7 MINI UNV1")).toBe("Éclairage");
    expect(familleDepuisDesignation("DEMARREUR VL / 1.4HDI")).toBe("Batteries et démarrage");
    expect(familleDepuisDesignation("KIT COMPLET TECHNIKIT")).toBeNull();
  });

  it("crée les pièces avec un stock tracé et ne touche pas aux pièces existantes", async () => {
    const existante = await unProduit("APL1", 3);
    const r = await importerStock(
      preparerImport([
        { n: 2, reference: "APL1", quantite: "9", designation: "AUTRE", prixNet: "1" },
        { n: 3, reference: "NEW1", quantite: "4", designation: "FILTRE A AIR", prixNet: "7.5" },
        { n: 4, reference: "NEW2", designation: "BOUGIE", prixNet: "2" },
      ]),
    );
    expect(r).toMatchObject({ crees: ["NEW1", "NEW2"], dejaPresentes: ["APL1"], erreurs: [] });
    expect(await db.produit.findUnique({ where: { id: existante.id } })).toMatchObject({ stock: 3 });
    const n1 = await db.produit.findUniqueOrThrow({ where: { reference: "NEW1" }, include: { mouvements: true } });
    expect(n1).toMatchObject({ stock: 4, prixAchatHT: 750, prixVenteHT: 750, categorie: "Filtration" });
    expect(n1.mouvements).toMatchObject([{ type: "ENTREE", quantite: 4, motif: "Stock initial", utilisateur: "Import Excel" }]);
    expect(await db.produit.findUniqueOrThrow({ where: { reference: "NEW2" } })).toMatchObject({ stock: 0 });
  });
});
