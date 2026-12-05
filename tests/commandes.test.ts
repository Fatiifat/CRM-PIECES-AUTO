import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { etatPiece } from "@/lib/piece";
import {
  alertesCommande,
  changerStatutCommande,
  creerCommande,
  detailCommande,
  dupliquerCommande,
  planifierLivraison,
  relierLigne,
  signatureLignes,
  changerDateCommande,
  livraisons,
  terminerLivraison,
} from "@/services/commandes";
import { enregistrerPaiement, facturerCommande } from "@/services/factures";
import {
  creerAvoir,
  creerRemboursement,
  creerRetour,
  effectuerRemboursement,
  journalCaisse,
  recevoirRetour,
} from "@/services/apres-vente";
import { unClient, unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

describe("Commandes", () => {
  it("numérote au format CMD-AAAAMM-NNNN, continu par mois", async () => {
    const c = await unClient();
    const p = await unProduit("REF-A", 10);
    const nov = new Date(2026, 10, 5);
    const a = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }], date: nov });
    const b = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 2 }], date: nov });
    const dec = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 3 }], date: new Date(2026, 11, 1) });
    expect([a.numero, b.numero, dec.numero]).toEqual(["CMD-202611-0001", "CMD-202611-0002", "CMD-202612-0001"]);
  });

  it("détecte un doublon (même client, mêmes lignes, < 30 j) sans bloquer la saisie", async () => {
    const c = await unClient();
    const p = await unProduit("REF-A", 10);
    const q = await unProduit("REF-B", 10);
    const a = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 2 }, { produitId: q.id, quantite: 1 }] });
    // Mêmes lignes dans un autre ordre → doublon
    const b = await creerCommande({ clientId: c.id, lignes: [{ produitId: q.id, quantite: 1 }, { produitId: p.id, quantite: 2 }] });
    expect(b.dupliqueDeId).toBe(a.id);
    // Quantité différente → pas de doublon
    const d = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 3 }] });
    expect(d.dupliqueDeId).toBeNull();
    // Autre client → pas de doublon
    const autre = await unClient("Martin Paul");
    const e = await creerCommande({ clientId: autre.id, lignes: [{ produitId: p.id, quantite: 2 }, { produitId: q.id, quantite: 1 }] });
    expect(e.dupliqueDeId).toBeNull();

    const detail = await detailCommande(b.id);
    expect(alertesCommande(detail!).map((x) => x.texte)).toContain(`Dupliqué de ${a.numero}`);
  });

  it("ignore les commandes de plus de 30 jours et les commandes annulées", async () => {
    const c = await unClient();
    const p = await unProduit("REF-A", 10);
    await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }], date: new Date(Date.now() - 40 * 86400000) });
    const annulee = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    await changerStatutCommande(annulee.id, "ANNULEE");
    const n = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    expect(n.dupliqueDeId).toBeNull();
  });

  it("dupliquer porte l'alerte « Dupliqué de »", async () => {
    const c = await unClient();
    const p = await unProduit("REF-A", 10);
    const a = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    const copie = await dupliquerCommande(a.id);
    expect(copie.dupliqueDeId).toBe(a.id);
    expect(copie.numero).not.toBe(a.numero);
  });

  it("signale une référence inconnue (API) et bloque la facture tant qu'elle n'est pas reliée", async () => {
    const c = await unClient();
    const p = await unProduit("REF-A", 10, 1000);
    const cmd = await creerCommande({
      clientId: c.id,
      source: "API",
      lignes: [{ reference: "ref-a", designation: "Pièce web", quantite: 2, prixUnitaireHT: 1000 }],
    });
    let d = await detailCommande(cmd.id);
    expect(alertesCommande(d!).some((a) => a.texte.includes("Référence inconnue"))).toBe(true);
    await expect(facturerCommande(cmd.id)).rejects.toThrow(/Références inconnues/);

    await relierLigne(d!.lignes[0].id, "REF-A");
    d = await detailCommande(cmd.id);
    expect(d!.lignes[0].produitId).toBe(p.id);
    const f = await facturerCommande(cmd.id);
    expect(f.commandeId).toBe(cmd.id);
    expect((await db.produit.findUnique({ where: { id: p.id } }))!.stock).toBe(8);
  });

  it("livraison réservée aux clients pro (entreprise renseignée)", async () => {
    const c = await unClient();
    const p = await unProduit("REF-A", 10);
    await expect(creerCommande({ clientId: c.id, modeRemise: "LIVRAISON", lignes: [{ produitId: p.id, quantite: 1 }] })).rejects.toThrow(/clients pro/);
    await db.client.update({ where: { id: c.id }, data: { entreprise: "Garage Dupont" } });
    const cmd = await creerCommande({ clientId: c.id, modeRemise: "LIVRAISON", adresseLivraison: "1 rue X", lignes: [{ produitId: p.id, quantite: 1 }] });
    expect(cmd.modeRemise).toBe("LIVRAISON");
  });

  it("enchaîne les statuts et refuse les passages interdits", async () => {
    const c = await unClient();
    await db.client.update({ where: { id: c.id }, data: { entreprise: "Garage Dupont" } });
    const p = await unProduit("REF-A", 10);
    const cmd = await creerCommande({
      clientId: c.id,
      modeRemise: "LIVRAISON",
      adresseLivraison: "1 rue X, Lille",
      lignes: [{ produitId: p.id, quantite: 1 }],
    });
    await expect(changerStatutCommande(cmd.id, "LIVREE")).rejects.toThrow(/Passage impossible/);
    const prep = await changerStatutCommande(cmd.id, "EN_PREPARATION");
    expect(prep.dateEnvoiPreparation).not.toBeNull();
    await changerStatutCommande(cmd.id, "PRETE");

    const jour = new Date(2026, 10, 21, 9);
    const planifiee = await planifierLivraison(cmd.id, { livreur: "Karim", date: jour });
    expect(planifiee.statut).toBe("EN_LIVRAISON");
    expect(planifiee.ordreTournee).toBe(1);

    await expect(changerStatutCommande(cmd.id, "ECHEC_LIVRAISON")).rejects.toThrow(/motif/);
    await changerStatutCommande(cmd.id, "ECHEC_LIVRAISON", { motif: "Client absent" });
    const replan = await planifierLivraison(cmd.id, { livreur: "Karim", date: jour });
    expect(replan.ordreTournee).toBe(1); // ne se compte pas lui-même
    const livree = await changerStatutCommande(cmd.id, "LIVREE");
    expect(livree.dateLivraison).not.toBeNull();
    expect(livree.motifEchec).toBeNull();
  });

  it("page Livraisons : « Livrée » / « Pas livrée » en un clic, à n'importe quelle étape", async () => {
    const c = await unClient();
    await db.client.update({ where: { id: c.id }, data: { entreprise: "Garage Dupont" } });
    const p = await unProduit("REF-L", 10);
    const nouvelle = () => creerCommande({ clientId: c.id, modeRemise: "LIVRAISON", adresseLivraison: "1 rue X", lignes: [{ produitId: p.id, quantite: 1 }] });
    const cmd = await nouvelle();
    expect((await livraisons(new Date(0))).aLivrer.map((x) => x.id)).toEqual([cmd.id]); // listée dès sa création

    // « Pas livrée » sans raison choisie : enregistrée quand même, la commande reste à livrer
    const ratee = await terminerLivraison(cmd.id, { livree: false, utilisateur: "Karim" });
    expect(ratee).toMatchObject({ statut: "ECHEC_LIVRAISON", motifEchec: "Raison non précisée" });
    expect((await livraisons(new Date(0))).aLivrer.map((x) => x.id)).toEqual([cmd.id]);

    const ok = await terminerLivraison(cmd.id, { livree: true, utilisateur: "Julie" });
    expect(ok.statut).toBe("LIVREE");
    const l = await livraisons(new Date(0));
    expect(l.aLivrer).toHaveLength(0);
    expect(l.livrees.map((x) => [x.id, x.livreur])).toEqual([[cmd.id, "Julie"]]);

    // Directement « Livrée » depuis une commande toute neuve : les étapes sont passées et tracées
    const directe = await nouvelle();
    expect((await terminerLivraison(directe.id, { livree: true, utilisateur: "Karim" })).statut).toBe("LIVREE");
    const retrait = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    await expect(terminerLivraison(retrait.id, { livree: true, utilisateur: "Karim" })).rejects.toThrow(/pas à livrer/);
  });

  it("remis en main propre à tout moment avant la remise, même pour une commande à livrer", async () => {
    const c = await unClient();
    await db.client.update({ where: { id: c.id }, data: { entreprise: "Garage Dupont" } });
    const p = await unProduit("REF-M", 10);
    const comptoir = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    const remise = await changerStatutCommande(comptoir.id, "RETIREE"); // directement depuis « Nouvelle »
    expect(remise.dateLivraison).not.toBeNull();
    const aLivrer = await creerCommande({ clientId: c.id, modeRemise: "LIVRAISON", adresseLivraison: "1 rue X", lignes: [{ produitId: p.id, quantite: 1 }] });
    await changerStatutCommande(aLivrer.id, "EN_PREPARATION");
    expect((await changerStatutCommande(aLivrer.id, "RETIREE")).statut).toBe("RETIREE");
    await expect(changerStatutCommande(aLivrer.id, "ANNULEE")).rejects.toThrow(/Passage impossible/);
  });

  it("date de livraison de la pièce : saisie, modifiée, conservée à la livraison", async () => {
    const c = await unClient();
    await db.client.update({ where: { id: c.id }, data: { entreprise: "Garage Dupont" } });
    const p = await unProduit("REF-D", 10);
    const jeudi = new Date("2026-12-10T12:00:00");
    const cmd = await creerCommande({ clientId: c.id, modeRemise: "LIVRAISON", adresseLivraison: "1 rue X", datePrevue: jeudi, lignes: [{ produitId: p.id, quantite: 1 }] });
    expect(cmd.dateLivraisonPrevue).toEqual(jeudi);
    const vendredi = new Date("2026-12-11T12:00:00");
    expect((await changerDateCommande(cmd.id, "dateLivraisonPrevue", vendredi, "Admin")).dateLivraisonPrevue).toEqual(vendredi);
    // Pièce pas en stock : arrivée prévue, en retard une fois la date passée, puis arrivée réelle
    const mardi = new Date("2026-12-08T12:00:00");
    const avecPrevue = await changerDateCommande(cmd.id, "dateArriveePrevue", mardi);
    expect(etatPiece(avecPrevue, new Date("2026-12-07T10:00:00"))).toEqual({ texte: "Prévue le 08/12/2026", ton: "ambre" });
    expect(etatPiece(avecPrevue, new Date("2026-12-09T10:00:00"))?.ton).toBe("rouge");
    expect(etatPiece({ ...avecPrevue, dateArriveePrevue: null, lignes: [{ provenance: "STOCK" }] })?.texte).toBe("En stock");
    expect(etatPiece({ ...avecPrevue, dateArriveePrevue: null, lignes: [{ provenance: "SAFA" }] })?.texte).toBe("Date d'arrivée à saisir");
    // Arrivée de la pièce en magasin : mise, puis annulée, puis remise
    const mercredi = new Date("2026-12-09T12:00:00");
    expect((await changerDateCommande(cmd.id, "dateArriveePiece", mercredi)).dateArriveePiece).toEqual(mercredi);
    expect((await changerDateCommande(cmd.id, "dateArriveePiece", null)).dateArriveePiece).toBeNull();
    await changerDateCommande(cmd.id, "dateArriveePiece", mercredi);
    await expect(changerDateCommande(cmd.id, "statut" as never, mercredi)).rejects.toThrow(/inconnue/);
    await changerStatutCommande(cmd.id, "EN_PREPARATION");
    await changerStatutCommande(cmd.id, "PRETE");
    const livree = await terminerLivraison(cmd.id, { livree: true, utilisateur: "Karim" });
    expect(livree.dateLivraisonPrevue).toEqual(vendredi);
    expect(livree.dateArriveePiece).toEqual(mercredi);
    expect(etatPiece(livree)).toEqual({ texte: "Arrivée le 09/12/2026", ton: "vert" });
    await expect(changerDateCommande(cmd.id, "dateLivraisonPrevue", null)).rejects.toThrow(/terminée/);
  });

  it("signature de lignes : insensible à l'ordre, cumule une même référence", () => {
    expect(
      signatureLignes([
        { reference: "b", quantite: 1 },
        { reference: "A", quantite: 1 },
        { reference: "a", quantite: 2 },
      ]),
    ).toBe("A×3|B×1");
  });
});

describe("Après-vente et caisse", () => {
  it("paiement → caisse ; retour → stock → avoir → remboursement → sortie de caisse", async () => {
    const c = await unClient();
    const p = await unProduit("REF-A", 10, 1000); // 10 € HT, TVA 20 %
    const cmd = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 3 }] });
    const f = await facturerCommande(cmd.id);
    expect(f.totalTTC).toBe(3600);

    await enregistrerPaiement(f.id, { montant: 3600, mode: "Espèces" });
    let caisse = await journalCaisse(new Date());
    expect(caisse.totalEntrees).toBe(3600);
    expect(caisse.soldeEspeces).toBe(3600);

    const r = await creerRetour({ origine: { commandeId: cmd.id }, motif: "Erreur de pièce", quantites: { "REF-A": 1 } });
    expect(r.factureId).toBe(f.id);
    await expect(creerRetour({ origine: { commandeId: cmd.id }, motif: "x", quantites: { "REF-A": 9 } })).rejects.toThrow(
      /plus que la quantité/,
    );
    await expect(creerAvoir({ retourId: r.id, montantTTC: 1200, motif: "x" })).rejects.toThrow(/Réceptionnez/);

    await recevoirRetour(r.id, { remettreEnStock: true });
    expect((await db.produit.findUnique({ where: { id: p.id } }))!.stock).toBe(8);

    const avoir = await creerAvoir({ retourId: r.id, montantTTC: 1200, motif: "Retour" });
    expect(avoir.numero).toMatch(/^AV-\d{4}-000001$/);
    await expect(creerAvoir({ factureId: f.id, montantTTC: 2500, motif: "trop" })).rejects.toThrow(/dépasserait/);

    const rb = await creerRemboursement({ avoirId: avoir.id, mode: "Espèces" });
    expect(rb.montant).toBe(1200);
    await effectuerRemboursement(rb.id);
    expect((await db.avoir.findUnique({ where: { id: avoir.id } }))!.statut).toBe("REMBOURSE");
    await expect(effectuerRemboursement(rb.id)).rejects.toThrow(/déjà effectué/);

    caisse = await journalCaisse(new Date());
    expect(caisse.totalSorties).toBe(1200);
    expect(caisse.soldeEspeces).toBe(2400);
  });
});

describe("Commande avec pièce fournisseur", () => {
  it("pas d'alerte de stock ni de sortie de stock pour une ligne NPS", async () => {
    const c = await unClient();
    const p = await unProduit("NPS-1", 0, 2000);
    const cmd = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 2, provenance: "NPS" }] });
    const detail = await detailCommande(cmd.id);
    expect(alertesCommande(detail!).some((a) => a.texte.startsWith("Stock insuffisant"))).toBe(false);
    await facturerCommande(cmd.id);
    expect((await db.produit.findUniqueOrThrow({ where: { id: p.id } })).stock).toBe(0);
  });
});

describe("Devis → commande → facture", () => {
  it("le bouton « Passer en commande » copie les lignes et trace le statut du devis", async () => {
    const { creerDevis, detailDevis } = await import("@/services/devis");
    const { passerEnCommande } = await import("@/services/commandes");
    const c = await unClient();
    const p = await unProduit("PEC-1", 5, 1000);
    const devis = await creerDevis({
      clientId: c.id,
      lignes: [
        { produitId: p.id, quantite: 2, remisePct: 10 },
        { reference: "SAFA-77", designation: "Rotule", prixUnitaireHT: 2500, quantite: 1, provenance: "SAFA" },
      ],
    });
    const cmd = await passerEnCommande(devis.id, { utilisateur: "Vendeur" });
    expect(cmd.totalTTC).toBe(devis.totalTTC);
    const d = await detailDevis(devis.id);
    expect(d!.statut).toBe("COMMANDE");
    expect(d!.historique.at(-1)).toMatchObject({ ancien: "CREE", nouveau: "COMMANDE", commentaire: `Commande ${cmd.numero}` });
    const lignes = await db.ligneCommande.findMany({ where: { commandeId: cmd.id }, orderBy: { reference: "asc" } });
    expect(lignes.map((l) => [l.reference, l.provenance, l.remisePct])).toEqual([
      ["PEC-1", "STOCK", 10],
      ["SAFA-77", "SAFA", 0],
    ]);
    await expect(passerEnCommande(devis.id)).rejects.toThrow("déjà passé en commande");

    const facture = await facturerCommande(cmd.id);
    expect(facture.totalTTC).toBe(devis.totalTTC);
    expect((await db.produit.findUniqueOrThrow({ where: { id: p.id } })).stock).toBe(3);
  });
});
