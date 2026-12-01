import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resteAPayer } from "@/lib/montants";
import { creerAvoir, creerRemboursement, creerRetour, effectuerRemboursement, recevoirRetour, refuserRetour } from "@/services/apres-vente";
import { changerStatutCommande, creerCommande } from "@/services/commandes";
import { detailFacture, enregistrerPaiement, facturerCommande } from "@/services/factures";
import { unClient, unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

/** Commande de `quantite` pièces à 10 € HT (12 € TTC), facturée. */
async function commandeFacturee(quantite = 3) {
  const client = await unClient();
  const produit = await unProduit("REF-A", 10, 1000);
  const cmd = await creerCommande({ clientId: client.id, lignes: [{ produitId: produit.id, quantite }] });
  return { cmd, produit, f: await facturerCommande(cmd.id) };
}

const reste = async (id: string) => resteAPayer((await detailFacture(id))!);
const retour = (commandeId: string, n: number) => creerRetour({ origine: { commandeId }, motif: "x", quantites: { "REF-A": n } });

describe("Annulation d'une commande facturée", () => {
  it("refusée tant que les pièces ne sont pas revenues et la facture pas entièrement créditée", async () => {
    const { cmd, f } = await commandeFacturee();
    await expect(changerStatutCommande(cmd.id, "ANNULEE")).rejects.toThrow(/Commande facturée/);

    const r = await retour(cmd.id, 3);
    await recevoirRetour(r.id, { remettreEnStock: true });
    await expect(changerStatutCommande(cmd.id, "ANNULEE")).rejects.toThrow(/Commande facturée/);

    await creerAvoir({ retourId: r.id, montantTTC: f.totalTTC, motif: "x" });
    expect((await changerStatutCommande(cmd.id, "ANNULEE")).statut).toBe("ANNULEE");
  });
});

describe("Retours", () => {
  it("déduit les retours précédents, sauf les refusés", async () => {
    const { cmd } = await commandeFacturee();
    const r1 = await retour(cmd.id, 2);
    await expect(retour(cmd.id, 2)).rejects.toThrow(/plus que la quantité/);
    await refuserRetour(r1.id);
    await retour(cmd.id, 3);
    await expect(retour(cmd.id, 1)).rejects.toThrow(/plus que la quantité/);
  });

  it("refusé sur une commande non facturée", async () => {
    const client = await unClient();
    const p = await unProduit("REF-A", 10, 1000);
    const cmd = await creerCommande({ clientId: client.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    await expect(retour(cmd.id, 1)).rejects.toThrow(/pas facturée/);
  });

  it("deux lignes de même référence : quantité par ligne", async () => {
    const client = await unClient();
    const p = await unProduit("REF-A", 10, 1000);
    const cmd = await creerCommande({
      clientId: client.id,
      lignes: [
        { produitId: p.id, quantite: 1 },
        { produitId: p.id, quantite: 2 },
      ],
    });
    const f = await facturerCommande(cmd.id);
    const lignes = await db.ligneFacture.findMany({ where: { factureId: f.id } });
    const ligne = lignes.find((l) => l.quantite === 2)!;
    const r = await creerRetour({ origine: { factureId: f.id }, motif: "x", quantites: { [ligne.id]: 1 } });
    const rendues = await db.ligneRetour.findMany({ where: { retourId: r.id } });
    expect(rendues.map((l) => l.quantite)).toEqual([1]);
  });
});

describe("Avoirs", () => {
  it("diminue le reste à payer et solde la facture", async () => {
    const { f } = await commandeFacturee();
    await creerAvoir({ factureId: f.id, montantTTC: 1200, motif: "x" });
    expect(await reste(f.id)).toBe(2400);
    await expect(enregistrerPaiement(f.id, { montant: 3600, mode: "Espèces" })).rejects.toThrow("dépasse");
    const payee = await enregistrerPaiement(f.id, { montant: 2400, mode: "Espèces" });
    expect(payee.statutPaiement).toBe("PAYEE");
  });

  it("avoir total sur facture impayée : soldée", async () => {
    const { f } = await commandeFacturee();
    await creerAvoir({ factureId: f.id, montantTTC: 3600, motif: "x" });
    expect((await detailFacture(f.id))!.statutPaiement).toBe("PAYEE");
    expect(await reste(f.id)).toBe(0);
  });

  it("toujours rattaché à une facture, un seul par retour", async () => {
    await expect(creerAvoir({ montantTTC: 100, motif: "x" })).rejects.toThrow(/rattaché à une facture/);
    const { cmd } = await commandeFacturee();
    const r = await retour(cmd.id, 1);
    await recevoirRetour(r.id, { remettreEnStock: false });
    await creerAvoir({ retourId: r.id, montantTTC: 600, motif: "x" });
    await expect(creerAvoir({ retourId: r.id, montantTTC: 600, motif: "x" })).rejects.toThrow(/existe déjà/);
  });
});

describe("Remboursements", () => {
  it("refusé si le client n'a rien payé", async () => {
    const { f } = await commandeFacturee();
    const a = await creerAvoir({ factureId: f.id, montantTTC: 3600, motif: "x" });
    await expect(creerRemboursement({ avoirId: a.id, mode: "Espèces" })).rejects.toThrow(/Rien à rembourser/);
  });

  it("limité au trop-perçu, même avec plusieurs avoirs", async () => {
    const { f } = await commandeFacturee();
    await enregistrerPaiement(f.id, { montant: 1000, mode: "Espèces" });
    const a1 = await creerAvoir({ factureId: f.id, montantTTC: 2000, motif: "x" });
    await expect(creerRemboursement({ avoirId: a1.id, mode: "Espèces" })).rejects.toThrow(/Rien à rembourser/);
    const a2 = await creerAvoir({ factureId: f.id, montantTTC: 1600, motif: "x" });
    const rb = await creerRemboursement({ avoirId: a1.id, mode: "Espèces" });
    expect(rb.montant).toBe(1000);
    await expect(creerRemboursement({ avoirId: a2.id, mode: "Espèces" })).rejects.toThrow(/Rien à rembourser/);
    await effectuerRemboursement(rb.id);
    expect(await reste(f.id)).toBe(0);
  });

  it("un ancien remboursement préparé à tort ne peut pas être effectué", async () => {
    const { f } = await commandeFacturee();
    const a = await creerAvoir({ factureId: f.id, montantTTC: 1200, motif: "x" });
    const rb = await db.remboursement.create({
      data: { numero: "RB-TEST", clientId: f.clientId, avoirId: a.id, montant: 1200, mode: "Espèces" },
    });
    await expect(effectuerRemboursement(rb.id)).rejects.toThrow(/dépasse ce que le client a payé/);
  });
});
