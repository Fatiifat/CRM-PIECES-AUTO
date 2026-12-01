// Données de DÉMONSTRATION (fictives) pour voir chaque écran rempli : commandes, livraisons,
// retours, avoirs, remboursements, messages, caisse. Lancer : npm run db:demo
// Ne fait rien si des commandes existent déjà (on ne mélange pas avec de vraies données).
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { changerStatutCommande, creerCommande, planifierLivraison } from "../src/services/commandes";
import { enregistrerPaiement, facturerCommande } from "../src/services/factures";
import { ajouterMouvementCaisse, creerAvoir, creerRemboursement, creerRetour, recevoirRetour } from "../src/services/apres-vente";

const JOUR = 86400000;
const maintenant = new Date();
const ilYa = (jours: number, heure = 10) => {
  const d = new Date(maintenant.getTime() - jours * JOUR);
  d.setHours(heure, 15, 0, 0);
  return d;
};

async function main() {
  // Les comptes de démo ne doivent jamais passer pour le premier compte : il faut un administrateur d'abord
  if ((await db.utilisateur.count({ where: { role: "ADMIN" } })) === 0) {
    console.log("Créez d'abord le compte administrateur : lancez le CRM et ouvrez-le.");
    return;
  }
  if ((await db.commande.count()) > 0) {
    console.log("Des commandes existent déjà : données de démo non ajoutées.");
    return;
  }

  // ---- Comptes vendeurs / livreurs : mot de passe aléatoire inconnu,
  // un administrateur doit le réinitialiser pour se connecter avec ces comptes
  const mdp = await bcrypt.hash(randomBytes(24).toString("hex"), 10);
  for (const [email, nom] of [
    ["karim@boutique.fr", "Karim Haddad"],
    ["julie@boutique.fr", "Julie Morel"],
  ]) {
    await db.utilisateur.upsert({ where: { email }, update: {}, create: { email, nom, role: "VENDEUR", motDePasse: mdp } });
  }

  // ---- Articles supplémentaires
  const articles = [
    ["AMOR-334842", "Amortisseur avant gauche gaz Excel-G", "Kayaba", "B3-1", 3100, 5990, 6, 2, "Suspension et direction"],
    ["CROI-71739", "Rotule de direction axiale", "TRW", "B3-4", 1250, 2490, 9, 3, "Suspension et direction"],
    ["FILT-C3698", "Filtre à air moteur", "Mann", "A1-3", 690, 1490, 14, 4, "Filtration"],
    ["FILT-CU2939", "Filtre d'habitacle à charbon actif", "Mann", "A1-4", 980, 2190, 2, 4, "Filtration"],
    ["ALTE-439641", "Alternateur 14V 120A échange standard", "Valeo", "D2-1", 11500, 21900, 2, 1, "Batteries et démarrage"],
    ["EMBR-826317", "Kit d'embrayage 3 pièces", "Valeo", "C2-1", 9400, 17900, 3, 1, "Embrayage"],
    ["LAMP-H7-55", "Ampoule H7 12V 55W (x2)", "Philips", "A4-1", 380, 990, 30, 10, "Éclairage"],
    ["LIQ-REF-5L", "Liquide de refroidissement -37 °C 5 L", "Total", "E1-3", 950, 1990, 8, 3, "Huiles et liquides"],
  ] as const;
  for (const [reference, designation, marque, emplacement, achat, vente, stock, seuil, categorie] of articles) {
    if (await db.produit.findUnique({ where: { reference } })) continue;
    const p = await db.produit.create({
      data: { reference, designation, marque, emplacement, prixAchatHT: achat, prixVenteHT: vente, stock, seuilAlerte: seuil, categorie },
    });
    await db.mouvementStock.create({ data: { produitId: p.id, type: "ENTREE", quantite: stock, stockApres: stock, motif: "Stock initial", utilisateur: "Admin" } });
  }
  const P = Object.fromEntries((await db.produit.findMany()).map((p) => [p.reference, p.id]));

  // ---- Clients fictifs (métropole lilloise)
  const clients = [
    { nom: "Martin Éric", entreprise: "Garage Martin", telephone: "0320000101", email: "garage.martin@exemple.fr", adresse: "45 rue Nationale", codePostal: "59800", ville: "Lille", lat: 50.6365, lng: 3.0583, v: ["Renault", "Clio IV 1.5 dCi", 2017, "FG-128-KL"] },
    { nom: "Durand Sophie", entreprise: null, telephone: "0600000202", email: "sophie.durand@exemple.fr", adresse: "12 rue de Paris", codePostal: "59000", ville: "Lille", lat: 50.633, lng: 3.0645, v: ["Peugeot", "208 1.2 PureTech", 2019, "GH-552-AB"] },
    { nom: "Lefebvre Marc", entreprise: "Transports Lefebvre", telephone: "0320000303", email: "atelier@transports-lefebvre.exemple", adresse: "8 avenue de la République", codePostal: "59110", ville: "La Madeleine", lat: 50.6545, lng: 3.0705, v: ["Renault", "Master III 2.3 dCi", 2018, "EV-901-TR"] },
    { nom: "Benali Youssef", entreprise: null, telephone: "0600000404", email: "y.benali@exemple.fr", adresse: "3 rue Jean Jaurès", codePostal: "59130", ville: "Lambersart", lat: 50.65, lng: 3.025, v: ["Volkswagen", "Golf VI 1.6 TDI", 2012, "CB-337-PL"] },
    { nom: "Roussel Karine", entreprise: "Carrosserie du Nord", telephone: "0320000505", email: "contact@carrosserie-nord.exemple", adresse: "120 rue de Lille", codePostal: "59100", ville: "Roubaix", lat: 50.688, lng: 3.17, v: ["Citroën", "C3 1.2 PureTech", 2020, "FN-604-CD"] },
    { nom: "Petit Lucas", entreprise: null, telephone: "0600000606", email: "lucas.petit@exemple.fr", adresse: "27 rue Faidherbe", codePostal: "59260", ville: "Hellemmes", lat: 50.627, lng: 3.11, v: ["Dacia", "Sandero 1.0 SCe", 2021, "GK-219-MS"] },
  ];
  const C: Record<string, { id: string; vehiculeId: string; adresse: string; lat: number; lng: number }> = {};
  for (const c of clients) {
    const cree = await db.client.create({
      data: {
        nom: c.nom,
        entreprise: c.entreprise,
        telephone: c.telephone,
        email: c.email,
        adresse: c.adresse,
        codePostal: c.codePostal,
        ville: c.ville,
        vehicules: { create: { marque: String(c.v[0]), modele: String(c.v[1]), annee: Number(c.v[2]), immatriculation: String(c.v[3]) } },
      },
      include: { vehicules: true },
    });
    C[c.nom] = { id: cree.id, vehiculeId: cree.vehicules[0].id, adresse: `${c.adresse}, ${c.codePostal} ${c.ville}`, lat: c.lat, lng: c.lng };
  }

  type Ligne = { produitId?: string; reference?: string; designation?: string; quantite: number; prixUnitaireHT?: number };
  async function commande(o: { client: string; jours: number; lignes: Ligne[]; source?: string; livraison?: boolean; ref?: string; par?: string; geo?: boolean; notes?: string }) {
    const c = C[o.client];
    return creerCommande({
      clientId: c.id,
      vehiculeId: c.vehiculeId,
      source: o.source ?? "MANUELLE",
      referenceClient: o.ref,
      modeRemise: o.livraison ? "LIVRAISON" : "RETRAIT",
      adresseLivraison: o.livraison ? c.adresse : null,
      latitude: o.livraison && o.geo !== false ? c.lat : null,
      longitude: o.livraison && o.geo !== false ? c.lng : null,
      notes: o.notes,
      lignes: o.lignes,
      utilisateur: o.par ?? (o.source === "MANUELLE" || !o.source ? "Admin" : "Synchronisation"),
      date: ilYa(o.jours, 9 + (o.jours % 7)),
    });
  }
  const avancer = async (id: string, statuts: Parameters<typeof changerStatutCommande>[1][], jours: number) => {
    for (const [i, s] of statuts.entries()) await changerStatutCommande(id, s, { date: ilYa(jours, 11 + i) });
  };

  // ---- Commandes livrées / retirées et facturées (passé)
  const c1 = await commande({ client: "Martin Éric", jours: 18, livraison: true, lignes: [{ produitId: P["PLAQ-P85020"], quantite: 2 }, { produitId: P["DISQ-09A82710"], quantite: 2 }] });
  await avancer(c1.id, ["EN_PREPARATION", "PRETE"], 18);
  await planifierLivraison(c1.id, { livreur: "Karim Haddad", date: ilYa(17, 9) });
  await avancer(c1.id, ["LIVREE"], 17);
  const f1 = await facturerCommande(c1.id, { date: ilYa(17, 15) });
  await enregistrerPaiement(f1.id, { montant: f1.totalTTC, mode: "Virement", date: ilYa(5, 10), utilisateur: "Admin" });

  const c2 = await commande({ client: "Durand Sophie", jours: 12, lignes: [{ produitId: P["FILT-HU7008Z"], quantite: 1 }, { produitId: P["HUIL-5W30-5L"], quantite: 1 }, { produitId: P["FILT-C3698"], quantite: 1 }] });
  await avancer(c2.id, ["EN_PREPARATION", "PRETE", "RETIREE"], 12);
  const f2 = await facturerCommande(c2.id, { date: ilYa(12, 16) });
  await enregistrerPaiement(f2.id, { montant: f2.totalTTC, mode: "Carte bancaire", date: ilYa(12, 16) });

  const c3 = await commande({ client: "Lefebvre Marc", jours: 45, livraison: true, ref: "BC-2026-118", lignes: [{ produitId: P["EMBR-826317"], quantite: 1 }, { produitId: P["LIQ-REF-5L"], quantite: 2 }] });
  await avancer(c3.id, ["EN_PREPARATION", "PRETE"], 45);
  await planifierLivraison(c3.id, { livreur: "Julie Morel", date: ilYa(44, 9) });
  await avancer(c3.id, ["LIVREE"], 44);
  const f3 = await facturerCommande(c3.id, { date: ilYa(44, 15) }); // échue, non payée → régularisation
  await enregistrerPaiement(f3.id, { montant: 5000, mode: "Chèque", date: ilYa(30, 10) });

  // Livrée mais pas encore facturée → « Commandes remises sans facture »
  const c4 = await commande({ client: "Roussel Karine", jours: 6, livraison: true, lignes: [{ produitId: P["AMOR-334842"], quantite: 2 }] });
  await avancer(c4.id, ["EN_PREPARATION", "PRETE"], 6);
  await planifierLivraison(c4.id, { livreur: "Karim Haddad", date: ilYa(5, 9) });
  await avancer(c4.id, ["LIVREE"], 5);

  // ---- Tournées du jour
  const t1 = await commande({ client: "Benali Youssef", jours: 2, livraison: true, source: "ECOMMERCE", ref: "WEB-48213", lignes: [{ produitId: P["BATT-S4E08"], quantite: 1 }] });
  const t2 = await commande({ client: "Martin Éric", jours: 1, livraison: true, lignes: [{ produitId: P["CROI-71739"], quantite: 2 }, { produitId: P["LAMP-H7-55"], quantite: 2 }] });
  const t3 = await commande({ client: "Petit Lucas", jours: 1, livraison: true, source: "ECOMMERCE", ref: "WEB-48250", lignes: [{ produitId: P["ESSU-AR600"], quantite: 2 }] });
  const t4 = await commande({ client: "Roussel Karine", jours: 1, livraison: true, lignes: [{ produitId: P["FILT-CU2939"], quantite: 1 }, { produitId: P["FILT-C3698"], quantite: 1 }] });
  const t5 = await commande({ client: "Lefebvre Marc", jours: 1, livraison: true, ref: "BC-2026-131", lignes: [{ produitId: P["ALTE-439641"], quantite: 1 }] });
  const t6 = await commande({ client: "Durand Sophie", jours: 1, livraison: true, lignes: [{ produitId: P["LIQ-REF-5L"], quantite: 1 }] });
  for (const t of [t1, t2, t3, t4, t5, t6]) await avancer(t.id, ["EN_PREPARATION", "PRETE"], 0);
  const aujourdHui = new Date();
  aujourdHui.setHours(9, 0, 0, 0);
  for (const t of [t1, t2, t3, t4]) await planifierLivraison(t.id, { livreur: "Karim Haddad", date: aujourdHui });
  for (const t of [t5, t6]) await planifierLivraison(t.id, { livreur: "Julie Morel", date: aujourdHui });
  await changerStatutCommande(t1.id, "LIVREE", { date: ilYa(0, 9) });
  await changerStatutCommande(t3.id, "ECHEC_LIVRAISON", { motif: "Client absent" });
  await changerStatutCommande(t5.id, "LIVREE", { date: ilYa(0, 10) });

  // ---- À livrer / en préparation / nouvelles
  await avancer((await commande({ client: "Petit Lucas", jours: 0, livraison: true, lignes: [{ produitId: P["BOUG-FR7DC"], quantite: 4 }] })).id, ["EN_PREPARATION", "PRETE"], 0);
  await avancer((await commande({ client: "Benali Youssef", jours: 0, livraison: true, geo: false, lignes: [{ produitId: P["KIT-DIST-530"], quantite: 1 }] })).id, ["EN_PREPARATION"], 0);
  await commande({ client: "Durand Sophie", jours: 0, lignes: [{ produitId: P["LAMP-H7-55"], quantite: 1 }] });

  // Doublon : même client, mêmes lignes qu'une commande de la veille
  const orig = await commande({ client: "Lefebvre Marc", jours: 1, lignes: [{ produitId: P["FILT-HU7008Z"], quantite: 4 }, { produitId: P["HUIL-5W30-5L"], quantite: 2 }], notes: "Entretien flotte, 2 véhicules" });
  await changerStatutCommande(orig.id, "EN_PREPARATION");
  await commande({ client: "Lefebvre Marc", jours: 0, source: "ECOMMERCE", ref: "WEB-48277", lignes: [{ produitId: P["FILT-HU7008Z"], quantite: 4 }, { produitId: P["HUIL-5W30-5L"], quantite: 2 }] });

  // Commande API avec une référence inconnue au catalogue (erreur de données)
  await commande({
    client: "Roussel Karine",
    jours: 0,
    source: "API",
    ref: "EDI-77120",
    lignes: [
      { produitId: P["PLAQ-P85020"], quantite: 1 },
      { reference: "SOND-0258006", designation: "Sonde lambda amont 4 fils (réf. fournisseur)", quantite: 1, prixUnitaireHT: 6490 },
    ],
  });

  // Annulée
  const annulee = await commande({ client: "Petit Lucas", jours: 9, lignes: [{ produitId: P["BATT-S4E08"], quantite: 1 }] });
  await changerStatutCommande(annulee.id, "ANNULEE");

  // ---- Après-vente : retour reçu → avoir → remboursement à effectuer ; un retour en attente
  const r1 = await creerRetour({ origine: { commandeId: c2.id }, motif: "Filtre à air non compatible (mauvaise motorisation)", quantites: { "FILT-C3698": 1 }, utilisateur: "Admin", date: ilYa(3) });
  await recevoirRetour(r1.id, { remettreEnStock: true, utilisateur: "Admin", date: ilYa(2) });
  const a1 = await creerAvoir({ retourId: r1.id, montantTTC: 1788, motif: `Retour ${r1.numero} — filtre non compatible`, utilisateur: "Admin", date: ilYa(2) });
  await creerRemboursement({ avoirId: a1.id, mode: "Carte bancaire", utilisateur: "Admin", date: ilYa(2) });
  await creerRetour({ origine: { commandeId: c1.id }, motif: "Disque voilé au montage", quantites: { "DISQ-09A82710": 1 }, utilisateur: "Julie Morel", date: ilYa(1) });
  await creerAvoir({ factureId: f1.id, montantTTC: 1500, motif: "Geste commercial — retard de livraison", utilisateur: "Admin", date: ilYa(4) });

  // ---- Caisse du jour
  await ajouterMouvementCaisse({ type: "FOND", montant: 15000, mode: "Espèces", libelle: "Fond de caisse ouverture", utilisateur: "Admin", date: ilYa(0, 8) });
  const comptoir = await commande({ client: "Benali Youssef", jours: 0, lignes: [{ produitId: P["LAMP-H7-55"], quantite: 2 }, { produitId: P["FILT-C3698"], quantite: 1 }] }).catch(() => null);
  if (comptoir) {
    await changerStatutCommande(comptoir.id, "EN_PREPARATION");
    await changerStatutCommande(comptoir.id, "PRETE");
    await changerStatutCommande(comptoir.id, "RETIREE");
    const fc = await facturerCommande(comptoir.id).catch(() => null);
    if (fc) await enregistrerPaiement(fc.id, { montant: fc.totalTTC, mode: "Espèces", utilisateur: "Admin" });
  }
  await ajouterMouvementCaisse({ type: "DECAISSEMENT", montant: 2350, mode: "Espèces", libelle: "Achat fournitures atelier (gants, chiffons)", utilisateur: "Admin", date: ilYa(0, 11) });

  // ---- Messagerie
  const msg = [
    { expediteur: "Sophie Durand", email: "sophie.durand@exemple.fr", canal: "EMAIL", sujet: "Remboursement du filtre retourné", contenu: "Bonjour,\nJ'ai rapporté le filtre à air mardi. Pouvez-vous me dire quand le remboursement sera fait ?\nMerci,\nSophie Durand", lu: false, client: "Durand Sophie", jours: 0 },
    { expediteur: "Lucas Petit", email: "lucas.petit@exemple.fr", canal: "SITE", sujet: "Livraison manquée aujourd'hui", contenu: "Bonjour, le livreur est passé pendant que j'étais au travail. Est-il possible de repasser demain après 17 h ?", lu: false, client: "Petit Lucas", jours: 0, cmd: t3.id },
    { expediteur: "Transports Lefebvre", email: "atelier@transports-lefebvre.exemple", canal: "EMAIL", sujet: "Commande filtres passée deux fois ?", contenu: "Bonjour, il semble que notre commande de filtres soit partie deux fois (comptoir + site). Merci de n'en garder qu'une.", lu: false, client: "Lefebvre Marc", jours: 0 },
    { expediteur: "Garage Martin", email: "garage.martin@exemple.fr", canal: "TELEPHONE", sujet: "Disponibilité kit distribution Clio III", contenu: "Appel d'Éric Martin : demande la disponibilité d'un kit distribution + pompe à eau pour Clio III 1.5 dCi. Rappeler avant 18 h.", lu: true, client: "Martin Éric", jours: 1 },
    { expediteur: "Carrosserie du Nord", email: "contact@carrosserie-nord.exemple", canal: "EMAIL", sujet: "Facture amortisseurs", contenu: "Bonjour, pouvez-vous nous envoyer la facture des amortisseurs livrés lundi ? Merci.", lu: true, client: "Roussel Karine", jours: 3, cmd: c4.id },
  ];
  for (const m of msg) {
    await db.message.create({
      data: { expediteur: m.expediteur, email: m.email, canal: m.canal, sujet: m.sujet, contenu: m.contenu, lu: m.lu, clientId: C[m.client].id, commandeId: m.cmd, date: ilYa(m.jours, 8 + msg.indexOf(m)) },
    });
  }

  console.log(`Données de démonstration ajoutées : ${await db.commande.count()} commandes. Livreurs : karim@boutique.fr et julie@boutique.fr (mot de passe à définir dans Utilisateurs).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
