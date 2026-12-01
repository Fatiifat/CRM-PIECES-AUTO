import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { creerAvoir, creerRemboursement, creerRetour, effectuerRemboursement, recevoirRetour, refuserRetour } from "@/services/apres-vente";
import { changerStatutCommande, creerCommande } from "@/services/commandes";
import { enregistrerPaiement, facturerCommande } from "@/services/factures";
import { lireJournal, PAR_PAGE, tracer } from "@/services/journal";
import { modifierProduit } from "@/services/produits";
import { authentifier, changerActif, changerRole, creerUtilisateur, ESSAIS_MAX, reinitialiserMotDePasse } from "@/services/utilisateurs";
import { unClient, unProduit, viderBase } from "./helpers";

beforeEach(async () => {
  await viderBase();
  await db.utilisateur.deleteMany();
});

const actions = async () => (await lireJournal()).entrees.map((e) => `${e.action} ${e.utilisateur}`).sort();

describe("Journal des actions", () => {
  it("trace toute la chaîne facture → paiement → retour → avoir → remboursement, avec la personne", async () => {
    const c = await unClient();
    const p = await unProduit("REF-A", 10, 1000);
    const cmd = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 2 }] });
    const f = await facturerCommande(cmd.id, { utilisateur: "Anna" });
    await enregistrerPaiement(f.id, { montant: 2400, mode: "Espèces", utilisateur: "Bob" });
    const refuse = await creerRetour({ origine: { factureId: f.id }, motif: "x", quantites: { "REF-A": 1 }, utilisateur: "Anna" });
    await refuserRetour(refuse.id, "Chloé");
    const r = await creerRetour({ origine: { factureId: f.id }, motif: "x", quantites: { "REF-A": 1 }, utilisateur: "Anna" });
    await recevoirRetour(r.id, { remettreEnStock: true, utilisateur: "Bob" });
    const a = await creerAvoir({ retourId: r.id, montantTTC: 1200, motif: "x", utilisateur: "Chloé" });
    const rb = await creerRemboursement({ avoirId: a.id, mode: "Espèces", utilisateur: "Chloé" });
    await effectuerRemboursement(rb.id, { utilisateur: "David" });
    expect(await actions()).toEqual([
      "AVOIR_CREE Chloé",
      "FACTURE_CREEE Anna",
      "PAIEMENT Bob",
      "REMBOURSEMENT_EFFECTUE David",
      "REMBOURSEMENT_PREPARE Chloé",
      "RETOUR_CREE Anna",
      "RETOUR_CREE Anna",
      "RETOUR_RECU Bob",
      "RETOUR_REFUSE Chloé",
    ]);
    const avoir = (await lireJournal({ action: "AVOIR_CREE" })).entrees[0];
    expect(avoir).toMatchObject({ reference: a.numero, montant: 1200 });
  });

  it("une action refusée ne laisse aucune trace", async () => {
    const c = await unClient();
    const p = await unProduit("REF-A", 1, 1000);
    const cmd = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 5 }] });
    await expect(facturerCommande(cmd.id, { utilisateur: "Anna" })).rejects.toThrow();
    await expect(creerAvoir({ montantTTC: 100, motif: "x", utilisateur: "Anna" })).rejects.toThrow();
    expect((await lireJournal()).total).toBe(0);
  });

  it("trace l'annulation, les remises et les prix baissés", async () => {
    const c = await unClient();
    const p = await unProduit("REF-A", 10, 1000);
    const a = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    await changerStatutCommande(a.id, "ANNULEE", { utilisateur: "Anna" });
    expect((await lireJournal({ action: "COMMANDE_ANNULEE" })).entrees[0]).toMatchObject({ utilisateur: "Anna", reference: a.numero });

    const b = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1, remisePct: 50, prixUnitaireHT: 800 }] });
    await facturerCommande(b.id, { utilisateur: "Bob" });
    const detail = (await lireJournal({ action: "FACTURE_CREEE" })).entrees[0].detail!;
    expect(detail).toContain("Remise 50 % sur REF-A");
    expect(detail).toContain("au lieu de");
  });

  it("trace un changement de prix, pas une simple modification de fiche", async () => {
    const p = await unProduit("REF-A", 1, 1000);
    const base = { reference: "REF-A", designation: "Autre nom", prixAchatHT: 2500, prixVenteHT: 1000, seuilAlerte: 2 };
    await modifierProduit(p.id, base, "Anna");
    expect((await lireJournal()).total).toBe(0);
    await modifierProduit(p.id, { ...base, prixVenteHT: 900 }, "Anna");
    expect((await lireJournal()).entrees[0]).toMatchObject({ action: "PRODUIT_PRIX", utilisateur: "Anna", reference: "REF-A" });
  });

  it("trace les comptes : création, rôle, désactivation, réinitialisation, blocage", async () => {
    const chef = await creerUtilisateur({ nom: "Chef", email: "chef@test.fr", motDePasse: "secret-chef", role: "ADMIN" });
    const v = await creerUtilisateur({ nom: "Karim", email: "k@test.fr", motDePasse: "secret-karim" }, "Chef");
    await changerRole(v.id, "ADMIN", chef.id, "Chef");
    await reinitialiserMotDePasse(v.id, "provisoire-1", "Chef");
    for (let i = 0; i < ESSAIS_MAX + 2; i++) await authentifier("k@test.fr", "faux");
    await changerActif(v.id, false, chef.id, "Chef");
    const l = (await lireJournal({ q: "Karim" })).entrees.map((e) => `${e.action} ${e.utilisateur}`).sort();
    expect(l).toEqual(["COMPTE_BLOQUE Système", "COMPTE_CREE Chef", "COMPTE_ETAT Chef", "COMPTE_ROLE Chef", "MOT_DE_PASSE Chef"]);
  });

  it("deux comptes ne peuvent pas porter le même nom", async () => {
    await creerUtilisateur({ nom: "Élodie", email: "e1@test.fr", motDePasse: "secret-1234" });
    await expect(creerUtilisateur({ nom: " élodie ", email: "e2@test.fr", motDePasse: "secret-1234" })).rejects.toThrow(/déjà ce nom/);
  });

  it("filtre par personne et par date, et pagine sans rien perdre", async () => {
    for (let i = 0; i < PAR_PAGE + 5; i++) await tracer(db, { utilisateur: i % 2 ? "Anna" : "Bob", action: "PAIEMENT", reference: `F${i}` });
    const p1 = await lireJournal();
    const p2 = await lireJournal({ page: 2 });
    expect([p1.total, p1.entrees.length, p2.entrees.length]).toEqual([PAR_PAGE + 5, PAR_PAGE, 5]);
    expect(new Set([...p1.entrees, ...p2.entrees].map((e) => e.id)).size).toBe(PAR_PAGE + 5);
    expect((await lireJournal({ utilisateur: "Anna" })).total).toBe(52);
    expect((await lireJournal({ au: "2020-01-01" })).total).toBe(0);
    expect((await lireJournal({ page: 99 })).page).toBe(2);
  });
});
