import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ECHECS_MAX_PAR_IP, adresseVisiteur, ipBloquee, noterEchecIp } from "@/lib/limite-connexion";
import { ajouterVehicule } from "@/services/clients";
import { changerStatutCommande, creerCommande } from "@/services/commandes";
import { facturerCommande } from "@/services/factures";
import { NOM_ANONYMISE, anonymiserClient, exporterClient } from "@/services/rgpd";
import { unClient, unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

async function clientAvecHistorique() {
  const c = await db.client.update({
    where: { id: (await unClient("Martin Sophie")).id },
    data: { email: "sophie@exemple.fr", adresse: "3 rue des Lilas", codePostal: "59200", notes: "Préfère être appelée le soir", entreprise: "Garage Martin" },
  });
  const v = await ajouterVehicule(c.id, { marque: "Renault", modele: "Clio", immatriculation: "ab123cd", vin: "VF1ABC" });
  const p = await unProduit("PLAQ-R", 5);
  const cmd = await creerCommande({ clientId: c.id, vehiculeId: v.id, modeRemise: "LIVRAISON", adresseLivraison: "3 rue des Lilas", notes: "Sonner fort", lignes: [{ produitId: p.id, quantite: 1 }] });
  return { c, cmd };
}

describe("RGPD : droits des clients", () => {
  it("export : toutes ses données, sans les prix d'achat ni les marges de la boutique", async () => {
    const { c, cmd } = await clientAvecHistorique();
    await facturerCommande(cmd.id);
    const e = await exporterClient(c.id);
    expect(e.client).toMatchObject({ nom: "MARTIN SOPHIE", email: "sophie@exemple.fr", telephone: "0612345678" });
    expect(e.vehicules).toEqual([{ marque: "Renault", modele: "Clio", annee: null, immatriculation: "AB-123-CD", vin: "VF1ABC" }]);
    expect(e.commandes[0]).toMatchObject({ numero: cmd.numero, adresseLivraison: "3 rue des Lilas" });
    expect(e.factures).toHaveLength(1);
    const texte = JSON.stringify(e);
    expect(texte).not.toMatch(/prixAchat|coefficient|provenance/);
    await expect(exporterClient("inconnu")).rejects.toThrow(/introuvable/);
  });

  it("anonymisation : refusée si commande en cours, puis efface tout sauf ce que la loi impose de garder", async () => {
    const { c, cmd } = await clientAvecHistorique();
    await expect(anonymiserClient(c.id, "Admin")).rejects.toThrow(/1 commande\(s\) en cours/);

    const f = await facturerCommande(cmd.id);
    await changerStatutCommande(cmd.id, "RETIREE");
    const anonyme = await anonymiserClient(c.id, "Admin", new Date("2026-12-05T10:00:00Z"));
    expect(anonyme).toMatchObject({ nom: `${NOM_ANONYMISE} 05/12/2026`, entreprise: null, telephone: null, email: null, adresse: null, codePostal: null, ville: null, notes: null });

    const v = await db.vehicule.findFirst({ where: { clientId: c.id } });
    expect(v).toMatchObject({ marque: "Renault", immatriculation: null, vin: null });
    const commande = await db.commande.findUnique({ where: { id: cmd.id } });
    expect(commande).toMatchObject({ adresseLivraison: null, notes: null, totalTTC: cmd.totalTTC });
    // Facture : conservée telle qu'émise (obligation légale de 10 ans)
    expect((await db.facture.findUnique({ where: { id: f.id } }))!.clientNom).toBe(f.clientNom);
    // Le journal ne contient pas le nom du client
    const j = await db.journalAction.findFirst({ where: { action: "CLIENT_ANONYMISE" } });
    expect(j).toMatchObject({ utilisateur: "Admin" });
    expect(JSON.stringify(j)).not.toMatch(/MARTIN|SOPHIE/);

    await expect(anonymiserClient(c.id)).rejects.toThrow(/déjà anonymisé/);
  });

  it("connexion : une adresse internet est bloquée après trop d'essais ratés, puis débloquée", () => {
    const ip = "203.0.113.7";
    const t0 = 1_000_000;
    for (let i = 0; i < ECHECS_MAX_PAR_IP - 1; i++) noterEchecIp(ip, t0);
    expect(ipBloquee(ip, t0)).toBe(false);
    noterEchecIp(ip, t0);
    expect(ipBloquee(ip, t0)).toBe(true);
    expect(ipBloquee("198.51.100.1", t0)).toBe(false); // les autres adresses ne sont pas touchées
    expect(ipBloquee(ip, t0 + 16 * 60_000)).toBe(false); // 15 minutes après : débloquée
    expect(adresseVisiteur(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(adresseVisiteur(new Headers())).toBe("local");
  });
});
