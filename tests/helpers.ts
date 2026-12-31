import { db } from "@/lib/db";
import { creerClient } from "@/services/clients";
import { creerProduit } from "@/services/produits";

export async function viderBase() {
  await db.journalAction.deleteMany();
  await db.mouvementCaisse.deleteMany();
  await db.remboursement.deleteMany();
  await db.avoir.deleteMany();
  await db.ligneRetour.deleteMany();
  await db.retour.deleteMany();
  await db.ligneFacture.deleteMany();
  await db.facture.deleteMany();
  await db.noteSuivi.deleteMany();
  await db.historiqueStatut.deleteMany();
  await db.ligneDevis.deleteMany();
  await db.devis.deleteMany();
  await db.ligneCommande.deleteMany();
  await db.commande.deleteMany();
  await db.mouvementStock.deleteMany();
  await db.produit.deleteMany();
  await db.vehicule.deleteMany();
  await db.client.deleteMany();
  await db.articleFournisseur.deleteMany();
  await db.pieceConfirmee.deleteMany();
  await db.reglageFournisseur.deleteMany();
}

/** Client de test : réutilisé s'il existe déjà (la création refuse les doublons). */
export async function unClient(nom = "Dupont Jean") {
  return (
    (await db.client.findFirst({ where: { nom: nom.toUpperCase() } })) ??
    creerClient({ nom, telephone: "0612345678", ville: "Lille" })
  );
}

export function unProduit(reference: string, stock: number, prixVenteHT = 5000, seuilAlerte = 2) {
  return creerProduit(
    { reference, designation: `Pièce ${reference}`, prixAchatHT: 2500, prixVenteHT, seuilAlerte },
    stock,
    "test",
  );
}
