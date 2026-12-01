// Données de démarrage : un compte administrateur + quelques produits et un client de démo.
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  await db.utilisateur.upsert({
    where: { email: "admin@boutique.fr" },
    update: { role: "ADMIN" },
    create: { email: "admin@boutique.fr", nom: "Admin", role: "ADMIN", motDePasse: await bcrypt.hash("admin123", 10) },
  });

  if ((await db.produit.count()) === 0) {
    const produits = [
      ["FILT-HU7008Z", "Filtre à huile", "Mann", "A1-1", 450, 990, 12, 4],
      ["PLAQ-P85020", "Plaquettes de frein avant", "Brembo", "B2-3", 1890, 3990, 6, 2],
      ["DISQ-09A82710", "Disque de frein avant (unité)", "Brembo", "B2-4", 2400, 4890, 4, 2],
      ["BOUG-FR7DC", "Bougie d'allumage", "Bosch", "A2-1", 320, 690, 24, 8],
      ["KIT-DIST-530", "Kit distribution + pompe à eau", "INA", "C1-1", 9800, 18900, 1, 1],
      ["BATT-S4E08", "Batterie 12V 72Ah 680A", "Varta", "D1-1", 7200, 12900, 3, 2],
      ["ESSU-AR600", "Balai essuie-glace 600 mm", "Valeo", "A3-2", 650, 1490, 0, 3],
      ["HUIL-5W30-5L", "Huile moteur 5W30 5 L", "Total", "E1-1", 2100, 3990, 10, 4],
    ] as const;
    for (const [reference, designation, marque, emplacement, achat, vente, stock, seuil] of produits) {
      const p = await db.produit.create({
        data: { reference, designation, marque, emplacement, prixAchatHT: achat, prixVenteHT: vente, stock, seuilAlerte: seuil },
      });
      if (stock > 0) {
        await db.mouvementStock.create({
          data: { produitId: p.id, type: "ENTREE", quantite: stock, stockApres: stock, motif: "Stock initial", utilisateur: "Admin" },
        });
      }
    }
  }

  // Familles, codes-barres et compatibilités des produits de démo (sans toucher au stock)
  const complements: Record<string, { categorie: string; codeBarre: string; compatibilite?: string }> = {
    "FILT-HU7008Z": { categorie: "Filtration", codeBarre: "4011558063603", compatibilite: "Peugeot 208, 308, Citroën C3 1.2 PureTech" },
    "PLAQ-P85020": { categorie: "Freinage", codeBarre: "8020584050200", compatibilite: "VW Golf V/VI, Audi A3 8P" },
    "DISQ-09A82710": { categorie: "Freinage", codeBarre: "8020584078600", compatibilite: "VW Golf V/VI, Audi A3 8P" },
    "BOUG-FR7DC": { categorie: "Allumage et préchauffage", codeBarre: "4047024155909", compatibilite: "Renault Clio II, Kangoo 1.2" },
    "KIT-DIST-530": { categorie: "Distribution et courroies", codeBarre: "4005108530240", compatibilite: "Renault Clio III, Mégane II 1.5 dCi" },
    "BATT-S4E08": { categorie: "Batteries et démarrage", codeBarre: "4016987119525" },
    "ESSU-AR600": { categorie: "Essuie-glaces", codeBarre: "3276425740167" },
    "HUIL-5W30-5L": { categorie: "Huiles et liquides", codeBarre: "3425901028422" },
  };
  for (const [reference, data] of Object.entries(complements)) {
    await db.produit.updateMany({ where: { reference, categorie: null }, data });
  }

  if ((await db.client.count()) === 0) {
    await db.client.create({
      data: {
        nom: "DUPONT JEAN",
        telephone: "0612345678",
        adresse: "5 rue des Lilas",
        codePostal: "59000",
        ville: "Lille",
        vehicules: { create: { marque: "Peugeot", modele: "308 1.6 HDi", annee: 2016, immatriculation: "EF-456-GH" } },
      },
    });
  }

  // Prix d'achat de TEST chez chaque fournisseur (à remplacer par les vrais tarifs ou l'API fournisseur).
  // Écart de quelques % autour du prix d'achat, pour que le « meilleur prix » change selon la pièce.
  const ECARTS: Record<string, number[]> = {
    SAFA: [0, 3, -2, 5],
    AUTOPARTNER: [-3, 1, 4, -1],
    NPS: [4, -4, 0, 2],
    DCA: [2, 0, -5, 3],
  };
  const produits = await db.produit.findMany({ orderBy: { reference: "asc" } });
  for (const [i, p] of produits.entries()) {
    const base = p.prixAchatHT > 0 ? p.prixAchatHT : Math.round(p.prixVenteHT * 0.6);
    for (const [fournisseur, ecarts] of Object.entries(ECARTS)) {
      const prixAchatHT = Math.round(base * (1 + ecarts[i % ecarts.length] / 100));
      await db.prixFournisseur.upsert({
        where: { produitId_fournisseur: { produitId: p.id, fournisseur } },
        create: { produitId: p.id, fournisseur, prixAchatHT },
        update: {},
      });
    }
  }

  console.log("Base initialisée. Connexion : admin@boutique.fr / admin123 (à changer).");
}

main().finally(() => db.$disconnect());
