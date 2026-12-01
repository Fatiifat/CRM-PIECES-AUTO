import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ajouterVehicule, creerClient, rechercherClients, supprimerVehicule } from "@/services/clients";
import { changerStatutCommande, creerCommande, passerEnCommande } from "@/services/commandes";
import { changerStatut, creerDevis, detailDevis } from "@/services/devis";
import { listerFactures, totauxFactures } from "@/services/factures";
import { creerProduit, trouverParCode } from "@/services/produits";
import { unClient, unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

const produit = (reference: string, tauxTva?: number, stock = 0) =>
  creerProduit({ reference, designation: "Pièce", prixAchatHT: 0, prixVenteHT: 1000, tauxTva }, stock);

describe("Produits", () => {
  it("retrouve une référence avec espaces", async () => {
    const p = await produit("ab  123");
    expect(p.reference).toBe("AB 123");
    expect((await trouverParCode(" ab 123 "))?.id).toBe(p.id);
  });

  it("refuse une TVA ou un stock initial invalide", async () => {
    await expect(produit("T-1", -50)).rejects.toThrow(/TVA invalide/);
    await expect(produit("T-2", NaN)).rejects.toThrow(/TVA invalide/);
    await expect(produit("T-3", 20, 1.5)).rejects.toThrow(/Stock initial/);
    expect((await produit("T-4", 0)).tauxTva).toBe(0);
  });
});

describe("Clients", () => {
  it("trouve un téléphone quels que soient les séparateurs", async () => {
    const c = await creerClient({ nom: "Test", telephone: "06 12.34-56 78" });
    await creerClient({ nom: "Autre", telephone: "0799999999" });
    for (const q of ["0612345678", "06 12 34", "06.12.34.56.78"]) {
      expect((await rechercherClients(q)).map((x) => x.id)).toEqual([c.id]);
    }
  });

  it("conserve un véhicule cité sur une commande, supprime les autres", async () => {
    const c = await unClient();
    const p = await unProduit("A", 5);
    const v = await ajouterVehicule(c.id, { marque: "Renault", modele: "Clio" });
    await creerCommande({ clientId: c.id, vehiculeId: v.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    await expect(supprimerVehicule(v.id)).rejects.toThrow(/ne peut pas être supprimé/);
    const libre = await ajouterVehicule(c.id, { marque: "Renault", modele: "Zoé" });
    await supprimerVehicule(libre.id);
    expect(await db.vehicule.count()).toBe(1);
  });
});

describe("Devis", () => {
  async function unDevis(date?: Date) {
    const c = await unClient();
    const p = await unProduit("A", 5);
    return creerDevis({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }], date });
  }

  it("périmé : ni accepté ni passé en commande", async () => {
    const d = await unDevis(new Date(2025, 0, 1));
    await expect(changerStatut(d.id, "ACCEPTE")).rejects.toThrow(/a expiré/);
    await expect(passerEnCommande(d.id)).rejects.toThrow(/a expiré/);
    expect(await db.commande.count()).toBe(0);
  });

  it("accepté à temps : peut être commandé après la date de validité", async () => {
    const d = await unDevis(new Date(2025, 0, 1));
    await changerStatut(d.id, "ACCEPTE", { date: new Date(2025, 0, 5) });
    await passerEnCommande(d.id);
    expect((await detailDevis(d.id))!.statut).toBe("COMMANDE");
  });

  it("commande annulée : le devis retrouve son statut et peut être recommandé", async () => {
    const d = await unDevis();
    const cmd = await passerEnCommande(d.id);
    await changerStatutCommande(cmd.id, "ANNULEE");
    const libere = (await detailDevis(d.id))!;
    expect(libere.statut).toBe("CREE");
    expect(libere.historique.at(-1)).toMatchObject({ ancien: "COMMANDE", nouveau: "CREE", commentaire: `Commande ${cmd.numero} annulée` });
    const nouvelle = await passerEnCommande(d.id);
    expect(nouvelle.numero).not.toBe(cmd.numero);
  });
});

describe("Factures", () => {
  it("totaux justes au-delà de la limite d'affichage", async () => {
    const c = await unClient();
    await db.facture.createMany({
      data: Array.from({ length: 205 }, (_, i) => ({
        numero: `FA-2026-${String(i + 1).padStart(6, "0")}`,
        clientId: c.id,
        clientNom: c.nom,
        dateEcheance: new Date(),
        totalHT: 100,
        totalTVA: 20,
        totalTTC: 120,
      })),
    });
    expect((await listerFactures()).length).toBe(200);
    expect(await totauxFactures()).toEqual({ nombre: 205, total: 24600, reste: 24600 });
  });
});
