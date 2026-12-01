import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { changerStatut, creerDevis } from "@/services/devis";
import { convertirEnFacture, enregistrerPaiement } from "@/services/factures";
import { unClient, unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

async function devisAccepte(lignes: { ref: string; stock: number; quantite: number }[]) {
  const client = await unClient();
  const produits = [];
  for (const l of lignes) produits.push(await unProduit(l.ref, l.stock, 1000));
  const devis = await creerDevis({
    clientId: client.id,
    lignes: produits.map((p, i) => ({ produitId: p.id, quantite: lignes[i].quantite })),
  });
  await changerStatut(devis.id, "ACCEPTE");
  return { client, produits, devis };
}

const stockDe = async (id: string) => (await db.produit.findUniqueOrThrow({ where: { id } })).stock;

describe("Conversion devis → facture", () => {
  it("décrémente le stock et trace une sortie par produit", async () => {
    const { devis, produits } = await devisAccepte([
      { ref: "F-1", stock: 10, quantite: 3 },
      { ref: "F-2", stock: 5, quantite: 5 },
    ]);
    const facture = await convertirEnFacture(devis.id, { utilisateur: "Vendeur" });

    expect(await stockDe(produits[0].id)).toBe(7);
    expect(await stockDe(produits[1].id)).toBe(0);

    const sorties = await db.mouvementStock.findMany({ where: { type: "SORTIE" }, orderBy: { stockApres: "desc" } });
    expect(sorties).toHaveLength(2);
    expect(sorties[0]).toMatchObject({ produitId: produits[0].id, quantite: -3, stockApres: 7 });
    expect(sorties[0].motif).toBe(`Facture ${facture.numero}`);
  });

  it("cumule les quantités d'un même produit sur plusieurs lignes", async () => {
    const client = await unClient();
    const p = await unProduit("DBL-1", 4, 1000);
    const devis = await creerDevis({
      clientId: client.id,
      lignes: [
        { produitId: p.id, quantite: 2 },
        { produitId: p.id, quantite: 2 },
      ],
    });
    await changerStatut(devis.id, "ACCEPTE");
    await convertirEnFacture(devis.id);
    expect(await stockDe(p.id)).toBe(0);
  });

  it("copie les lignes et totaux, et passe le devis en FACTURE (tracé)", async () => {
    const { devis } = await devisAccepte([{ ref: "C-1", stock: 2, quantite: 2 }]);
    const facture = await convertirEnFacture(devis.id);
    expect(facture).toMatchObject({ totalHT: 2000, totalTVA: 400, totalTTC: 2400, statutPaiement: "NON_PAYEE" });
    expect(await db.ligneFacture.count({ where: { factureId: facture.id } })).toBe(1);

    const d = await db.devis.findUniqueOrThrow({ where: { id: devis.id } });
    expect(d.statut).toBe("FACTURE");
    const h = await db.historiqueStatut.findFirst({ where: { devisId: devis.id, nouveau: "FACTURE" } });
    expect(h).toMatchObject({ ancien: "ACCEPTE" });
  });

  it("stock insuffisant : refuse et ne modifie RIEN (ni stock, ni numéro, ni statut)", async () => {
    const { devis, produits } = await devisAccepte([
      { ref: "OK-1", stock: 10, quantite: 1 },
      { ref: "MANQ-1", stock: 1, quantite: 3 },
    ]);
    await expect(convertirEnFacture(devis.id)).rejects.toThrow("Stock insuffisant : MANQ-1 (dispo 1, demandé 3)");

    expect(await stockDe(produits[0].id)).toBe(10);
    expect(await stockDe(produits[1].id)).toBe(1);
    expect(await db.facture.count()).toBe(0);
    expect(await db.mouvementStock.count({ where: { type: "SORTIE" } })).toBe(0);
    expect((await db.devis.findUniqueOrThrow({ where: { id: devis.id } })).statut).toBe("ACCEPTE");
  });

  it("refuse un devis non accepté et une double facturation", async () => {
    const client = await unClient();
    const p = await unProduit("N-1", 10);
    const devis = await creerDevis({ clientId: client.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    await expect(convertirEnFacture(devis.id)).rejects.toThrow("Seul un devis accepté");

    await changerStatut(devis.id, "ACCEPTE");
    await convertirEnFacture(devis.id);
    await expect(convertirEnFacture(devis.id)).rejects.toThrow("déjà facturé");
    expect(await stockDe(p.id)).toBe(9); // décrémenté une seule fois
  });

  it("numérotation continue des factures, sans trou après un échec", async () => {
    const a = await devisAccepte([{ ref: "NA-1", stock: 5, quantite: 1 }]);
    const fa1 = await convertirEnFacture(a.devis.id);

    const b = await devisAccepte([{ ref: "NB-1", stock: 0, quantite: 1 }]);
    await expect(convertirEnFacture(b.devis.id)).rejects.toThrow("Stock insuffisant");

    const c = await devisAccepte([{ ref: "NC-1", stock: 5, quantite: 1 }]);
    const fa2 = await convertirEnFacture(c.devis.id);

    expect(fa1.numero).toMatch(/^FA-\d{4}-000001$/);
    expect(fa2.numero).toMatch(/^FA-\d{4}-000002$/);
  });
});

describe("Paiement des factures", () => {
  it("paiement partiel puis solde", async () => {
    const { devis } = await devisAccepte([{ ref: "PAY-1", stock: 5, quantite: 1 }]); // 12,00 TTC
    const f = await convertirEnFacture(devis.id);

    const p1 = await enregistrerPaiement(f.id, { montant: 500, mode: "Espèces" });
    expect(p1).toMatchObject({ montantPaye: 500, statutPaiement: "PARTIELLE" });

    await expect(enregistrerPaiement(f.id, { montant: 800, mode: "Espèces" })).rejects.toThrow("dépasse");

    const p2 = await enregistrerPaiement(f.id, { montant: 700, mode: "Carte bancaire" });
    expect(p2).toMatchObject({ montantPaye: 1200, statutPaiement: "PAYEE", modePaiement: "Carte bancaire" });

    await expect(enregistrerPaiement(f.id, { montant: 1, mode: "Espèces" })).rejects.toThrow("déjà entièrement payée");
  });
});

describe("Provenance des pièces (stock magasin ou fournisseur)", () => {
  it("une pièce commandée chez un fournisseur ne bloque pas la facture et ne sort pas du stock", async () => {
    const client = await unClient();
    const enStock = await unProduit("STK-1", 5, 1000);
    const fournisseur = await unProduit("SAFA-1", 0, 3000); // 0 en magasin : commandée chez Safa
    const devis = await creerDevis({
      clientId: client.id,
      lignes: [
        { produitId: enStock.id, quantite: 2 },
        { produitId: fournisseur.id, quantite: 1, provenance: "SAFA" },
      ],
    });
    await changerStatut(devis.id, "ACCEPTE");
    const facture = await convertirEnFacture(devis.id);

    expect(await stockDe(enStock.id)).toBe(3);
    expect(await stockDe(fournisseur.id)).toBe(0);
    expect(await db.mouvementStock.count({ where: { produitId: fournisseur.id, type: "SORTIE" } })).toBe(0);
    const lignes = await db.ligneFacture.findMany({ where: { factureId: facture.id }, orderBy: { reference: "asc" } });
    expect(lignes.map((l) => l.provenance)).toEqual(["SAFA", "STOCK"]);
  });

  it("par défaut la ligne vient du stock magasin, et une provenance inconnue est refusée", async () => {
    const client = await unClient();
    const p = await unProduit("DEF-1", 1, 1000);
    const devis = await creerDevis({ clientId: client.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    expect((await db.ligneDevis.findFirstOrThrow({ where: { devisId: devis.id } })).provenance).toBe("STOCK");
    await expect(
      creerDevis({ clientId: client.id, lignes: [{ produitId: p.id, quantite: 1, provenance: "INCONNU" }] }),
    ).rejects.toThrow("Provenance inconnue");
  });
});

describe("Pièce hors catalogue", () => {
  it("se saisit avec sa référence fournisseur et se facture sans toucher au stock", async () => {
    const client = await unClient();
    const p = await unProduit("CAT-1", 3, 1000);
    const devis = await creerDevis({
      clientId: client.id,
      lignes: [
        { produitId: p.id, quantite: 1 },
        { reference: " dca-998877 ", designation: "Cardan avant gauche", prixUnitaireHT: 8900, quantite: 1, provenance: "DCA" },
      ],
    });
    expect(devis.totalHT).toBe(9900);
    await changerStatut(devis.id, "ACCEPTE");
    const facture = await convertirEnFacture(devis.id);
    const lignes = await db.ligneFacture.findMany({ where: { factureId: facture.id }, orderBy: { reference: "asc" } });
    expect(lignes[1]).toMatchObject({ produitId: null, reference: "DCA-998877", designation: "Cardan avant gauche", provenance: "DCA", tauxTva: 20 });
    expect(await stockDe(p.id)).toBe(2);
  });

  it("une pièce hors catalogue doit avoir un fournisseur et un prix", async () => {
    const client = await unClient();
    await expect(
      creerDevis({ clientId: client.id, lignes: [{ reference: "X-1", prixUnitaireHT: 100, quantite: 1 }] }),
    ).rejects.toThrow("pas au catalogue");
    await expect(
      creerDevis({ clientId: client.id, lignes: [{ reference: "X-1", quantite: 1, provenance: "SAFA" }] }),
    ).rejects.toThrow("Prix invalide");
  });
});
