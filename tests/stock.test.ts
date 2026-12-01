import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { creerProduit, modifierProduit, rechercherProduits } from "@/services/produits";
import { ajusterStock, appliquerInventaire, entreeStock, entreeStockParReference, resumeStock } from "@/services/stock";
import { unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

describe("Produits et stock", () => {
  it("refuse une référence en double", async () => {
    await unProduit("FILT-001", 0);
    await expect(unProduit("filt-001", 0)).rejects.toThrow("existe déjà");
  });

  it("trace le stock initial dans le journal", async () => {
    const p = await unProduit("PLAQ-100", 5);
    const mouvements = await db.mouvementStock.findMany({ where: { produitId: p.id } });
    expect(mouvements).toHaveLength(1);
    expect(mouvements[0]).toMatchObject({ type: "ENTREE", quantite: 5, stockApres: 5 });
  });

  it("la modification de fiche ne touche pas au stock", async () => {
    const p = await unProduit("DISQ-200", 4);
    await modifierProduit(p.id, {
      reference: "DISQ-200",
      designation: "Disque modifié",
      prixAchatHT: 1000,
      prixVenteHT: 2000,
    });
    expect((await db.produit.findUnique({ where: { id: p.id } }))?.stock).toBe(4);
  });

  it("entrée de marchandise : augmente le stock et crée un mouvement", async () => {
    const p = await unProduit("BOUG-300", 2);
    await entreeStock({ produitId: p.id, quantite: 10, motif: "Livraison fournisseur" });
    expect((await db.produit.findUnique({ where: { id: p.id } }))?.stock).toBe(12);
    const dernier = await db.mouvementStock.findFirst({ where: { produitId: p.id }, orderBy: { date: "desc" } });
    expect(dernier).toMatchObject({ type: "ENTREE", quantite: 10, stockApres: 12 });
  });

  it("entrée par référence (saisie comptoir)", async () => {
    await unProduit("AMORT-1", 0);
    await entreeStockParReference({ reference: " amort-1 ", quantite: 3 });
    expect((await db.produit.findUnique({ where: { reference: "AMORT-1" } }))?.stock).toBe(3);
    await expect(entreeStockParReference({ reference: "INCONNU", quantite: 1 })).rejects.toThrow("Référence ou code-barres inconnu");
  });

  it("refuse une quantité nulle, négative ou décimale", async () => {
    const p = await unProduit("X-1", 0);
    await expect(entreeStock({ produitId: p.id, quantite: 0 })).rejects.toThrow();
    await expect(entreeStock({ produitId: p.id, quantite: -2 })).rejects.toThrow();
    await expect(entreeStock({ produitId: p.id, quantite: 1.5 })).rejects.toThrow();
  });

  it("ajustement d'inventaire : enregistre l'écart signé", async () => {
    const p = await unProduit("COUR-400", 10);
    const m = await ajusterStock({ produitId: p.id, stockCompte: 7 });
    expect(m).toMatchObject({ type: "AJUSTEMENT", quantite: -3, stockApres: 7 });
    expect(await ajusterStock({ produitId: p.id, stockCompte: 7 })).toBeNull(); // aucun écart
  });

  it("inventaire ponctuel : applique tout ou rien", async () => {
    const a = await unProduit("A-1", 5);
    const b = await unProduit("B-1", 5);
    expect(
      await appliquerInventaire([
        { produitId: a.id, stockCompte: 6 },
        { produitId: b.id, stockCompte: 5 },
      ]),
    ).toBe(1);
    // Une valeur invalide annule tout l'inventaire
    await expect(
      appliquerInventaire([
        { produitId: a.id, stockCompte: 1 },
        { produitId: b.id, stockCompte: -1 },
      ]),
    ).rejects.toThrow();
    expect((await db.produit.findUnique({ where: { id: a.id } }))?.stock).toBe(6);
  });

  it("liste les produits en alerte (stock <= seuil)", async () => {
    await unProduit("OK-1", 10, 1000, 2);
    await unProduit("BAS-1", 2, 1000, 2);
    await unProduit("RUPT-1", 0, 1000, 1);
    const alertes = await rechercherProduits("", { alerte: true });
    expect(alertes.map((p) => p.reference)).toEqual(["BAS-1", "RUPT-1"]);
    const r = await resumeStock();
    expect(r).toMatchObject({ nbProduits: 3, nbPieces: 12, nbAlertes: 2, nbRuptures: 1 });
  });

  it("recherche rapide par référence ou désignation", async () => {
    await creerProduit({ reference: "KIT-DIST-9", designation: "Kit distribution Clio", prixAchatHT: 0, prixVenteHT: 1 });
    expect(await rechercherProduits("dist-9")).toHaveLength(1);
    expect(await rechercherProduits("clio")).toHaveLength(1);
  });
});
