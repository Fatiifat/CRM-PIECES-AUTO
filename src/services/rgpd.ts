// Droits des clients (RGPD) : accès à leurs données (export) et effacement (anonymisation).
// Les factures gardent le nom et l'adresse imprimés : la loi impose de conserver les factures 10 ans
// (obligation légale, qui prime sur la demande d'effacement pour ces documents).
import { db } from "@/lib/db";
import { ErreurMetier } from "@/lib/erreurs";
import { STATUTS_TERMINES } from "./commandes";
import { STATUTS_OUVERTS } from "./devis";
import { tracer } from "./journal";

/** Nom affiché à la place du client une fois ses données effacées. */
export const NOM_ANONYMISE = "CLIENT ANONYMISÉ";

const LIGNE = { reference: true, designation: true, quantite: true, prixUnitaireHT: true, remisePct: true, tauxTva: true } as const;

/**
 * Tout ce que le CRM sait du client, lisible et réutilisable (droit d'accès et de portabilité).
 * Sans les informations internes de la boutique (prix d'achat, marges, fournisseurs).
 */
export async function exporterClient(id: string) {
  const c = await db.client.findUnique({
    where: { id },
    select: {
      nom: true,
      entreprise: true,
      telephone: true,
      email: true,
      adresse: true,
      codePostal: true,
      ville: true,
      notes: true,
      createdAt: true,
      vehicules: { select: { marque: true, modele: true, annee: true, immatriculation: true, vin: true } },
      devis: {
        orderBy: { createdAt: "asc" },
        select: { numero: true, createdAt: true, statut: true, totalTTC: true, lignes: { select: LIGNE }, notes: { select: { date: true, contenu: true } } },
      },
      commandes: {
        orderBy: { createdAt: "asc" },
        select: { numero: true, createdAt: true, statut: true, modeRemise: true, adresseLivraison: true, dateLivraison: true, totalTTC: true, lignes: { select: LIGNE } },
      },
      factures: {
        orderBy: { dateEmission: "asc" },
        select: { numero: true, dateEmission: true, clientNom: true, clientAdresse: true, totalTTC: true, statutPaiement: true, modePaiement: true, lignes: { select: LIGNE } },
      },
      retours: { select: { numero: true, createdAt: true, statut: true, motif: true } },
      avoirs: { select: { numero: true, createdAt: true, montantTTC: true, motif: true } },
    },
  });
  if (!c) throw new ErreurMetier("Client introuvable.");
  const euros = (centimes: number) => Math.round(centimes) / 100;
  return {
    export: { date: new Date().toISOString(), note: "Montants en euros TTC sauf mention HT. Données détenues par la boutique sur ce client." },
    client: { ...c, devis: undefined, commandes: undefined, factures: undefined, retours: undefined, avoirs: undefined, vehicules: undefined },
    vehicules: c.vehicules,
    devis: c.devis.map((d) => ({ ...d, totalTTC: euros(d.totalTTC), lignes: d.lignes.map((l) => ({ ...l, prixUnitaireHT: euros(l.prixUnitaireHT) })) })),
    commandes: c.commandes.map((d) => ({ ...d, totalTTC: euros(d.totalTTC), lignes: d.lignes.map((l) => ({ ...l, prixUnitaireHT: euros(l.prixUnitaireHT) })) })),
    factures: c.factures.map((d) => ({ ...d, totalTTC: euros(d.totalTTC), lignes: d.lignes.map((l) => ({ ...l, prixUnitaireHT: euros(l.prixUnitaireHT) })) })),
    retours: c.retours,
    avoirs: c.avoirs.map((a) => ({ ...a, montantTTC: euros(a.montantTTC) })),
  };
}

/**
 * Efface les données personnelles du client (droit à l'effacement) tout en gardant les chiffres de la boutique :
 * nom remplacé, coordonnées vidées, immatriculations et n° de châssis effacés, adresses de livraison et notes supprimées.
 * Refusé tant qu'une commande est en cours ou qu'un devis est ouvert (il faudrait sinon pouvoir joindre le client).
 */
export async function anonymiserClient(id: string, utilisateur?: string, date = new Date()) {
  const c = await db.client.findUnique({ where: { id }, select: { id: true, nom: true } });
  if (!c) throw new ErreurMetier("Client introuvable.");
  if (c.nom.startsWith(NOM_ANONYMISE)) throw new ErreurMetier("Ce client est déjà anonymisé.");
  const [commandesEnCours, devisOuverts] = await Promise.all([
    db.commande.count({ where: { clientId: id, statut: { notIn: STATUTS_TERMINES } } }),
    db.devis.count({ where: { clientId: id, statut: { in: STATUTS_OUVERTS } } }),
  ]);
  if (commandesEnCours || devisOuverts) {
    throw new ErreurMetier(
      `Impossible pour l'instant : ${commandesEnCours} commande(s) en cours et ${devisOuverts} devis ouvert(s). Terminez-les ou annulez-les d'abord.`,
    );
  }
  const jour = date.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
  return db.$transaction(async (tx) => {
    const client = await tx.client.update({
      where: { id },
      data: { nom: `${NOM_ANONYMISE} ${jour}`, entreprise: null, telephone: null, email: null, adresse: null, codePostal: null, ville: null, notes: null },
    });
    await tx.vehicule.updateMany({ where: { clientId: id }, data: { immatriculation: null, vin: null } });
    await tx.commande.updateMany({ where: { clientId: id }, data: { adresseLivraison: null, latitude: null, longitude: null, notes: null, referenceClient: null } });
    await tx.noteSuivi.deleteMany({ where: { devis: { clientId: id } } });
    // Le journal ne garde pas le nom : seulement une référence technique
    await tracer(tx, { utilisateur, action: "CLIENT_ANONYMISE", reference: `Client …${id.slice(-6)}`, detail: "Données personnelles effacées à la demande du client" });
    return client;
  });
}
