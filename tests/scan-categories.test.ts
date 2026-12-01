import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { compterParCategorie, creerProduit, modifierProduit, rechercherProduits, trouverParCode } from "@/services/produits";
import { entreeStockParReference } from "@/services/stock";
import { viderBase } from "./helpers";

beforeEach(viderBase);

const base = { prixAchatHT: 1000, prixVenteHT: 2000 };

describe("Scan code-barres", () => {
  it("retrouve un produit par code-barres (espaces ignorés) ou par référence exacte", async () => {
    const p = await creerProduit({ ...base, reference: "PLAQ-1", designation: "Plaquettes", codeBarre: " 3276 4257 40165 " });
    expect(p.codeBarre).toBe("3276425740165");
    expect((await trouverParCode("3276425740165"))?.id).toBe(p.id);
    expect((await trouverParCode("plaq-1"))?.id).toBe(p.id);
    expect(await trouverParCode("0000000000000")).toBeNull();
  });

  it("refuse un code-barres déjà attribué à un autre produit", async () => {
    await creerProduit({ ...base, reference: "A-1", designation: "A", codeBarre: "111" });
    await expect(creerProduit({ ...base, reference: "B-1", designation: "B", codeBarre: "111" })).rejects.toThrow(
      "déjà attribué à A-1",
    );
    const b = await creerProduit({ ...base, reference: "B-1", designation: "B" });
    await expect(modifierProduit(b.id, { ...base, reference: "B-1", designation: "B", codeBarre: "111" })).rejects.toThrow(
      "déjà attribué",
    );
  });

  it("entrée de stock en scannant le code-barres", async () => {
    await creerProduit({ ...base, reference: "FILT-9", designation: "Filtre", codeBarre: "4011558063605" });
    await entreeStockParReference({ reference: "4011558063605", quantite: 1 });
    await entreeStockParReference({ reference: "4011558063605", quantite: 1 });
    expect((await db.produit.findUniqueOrThrow({ where: { reference: "FILT-9" } })).stock).toBe(2);
    expect(await db.mouvementStock.count({ where: { type: "ENTREE" } })).toBe(2);
  });
});

describe("Familles de pièces", () => {
  it("classe, filtre et compte par famille", async () => {
    await creerProduit({ ...base, reference: "F-1", designation: "Plaquettes", categorie: "Freinage" });
    await creerProduit({ ...base, reference: "F-2", designation: "Disque", categorie: "Freinage" });
    await creerProduit({ ...base, reference: "H-1", designation: "Filtre", categorie: "Filtration" });
    await creerProduit({ ...base, reference: "X-1", designation: "Divers" });

    expect((await rechercherProduits("", { categorie: "Freinage" })).map((p) => p.reference)).toEqual(["F-1", "F-2"]);
    expect((await rechercherProduits("", { categorie: "AUCUNE" })).map((p) => p.reference)).toEqual(["X-1"]);

    const c = await compterParCategorie();
    expect(c.total).toBe(4);
    expect(c.sansCategorie).toBe(1);
    expect(c.categories.find((x) => x.nom === "Freinage")?.nombre).toBe(2);
  });

  it("refuse une famille inconnue", async () => {
    await expect(creerProduit({ ...base, reference: "Z-1", designation: "Z", categorie: "Pneus volants" })).rejects.toThrow(
      "Famille inconnue",
    );
  });

  it("trie par stock et recherche par véhicule compatible", async () => {
    await creerProduit({ ...base, reference: "K-1", designation: "Kit distri", compatibilite: "Clio III 1.5 dCi" }, 5);
    await creerProduit({ ...base, reference: "K-2", designation: "Courroie", compatibilite: "Golf V" }, 1);
    expect((await rechercherProduits("", { tri: "stock" })).map((p) => p.reference)).toEqual(["K-2", "K-1"]);
    expect((await rechercherProduits("clio")).map((p) => p.reference)).toEqual(["K-1"]);
  });
});
