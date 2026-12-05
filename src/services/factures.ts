import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { CIBLES, filtreRecherche } from "@/lib/recherche";
import { ErreurMetier } from "@/lib/erreurs";
import { ajouterJours } from "@/lib/format";
import { formatEuros, montantLigneHT, resteAPayer, soldeFacture } from "@/lib/montants";
import { BOUTIQUE } from "@/config/boutique";
import { libelles } from "@/config/statuts";
import { tracer } from "./journal";
import { prochainNumero } from "./numerotation";
import { sortieStockFacture } from "./stock";
import { appliquerTransition } from "./devis";
import { disponible, quantitesReservees } from "./reservations";

export const STATUTS_PAIEMENT = ["NON_PAYEE", "PARTIELLE", "PAYEE"] as const;
export const LIBELLES_PAIEMENT = libelles("paiement");
export const MODES_PAIEMENT = ["Espèces", "Carte bancaire", "Chèque", "Virement"];

type LigneAFacturer = {
  produitId: string | null; // null = pièce hors catalogue (fournisseur)
  reference: string;
  designation: string;
  quantite: number;
  prixUnitaireHT: number;
  remisePct: number;
  tauxTva: number;
  provenance: string;
};

/** Remises et prix de vente sous le tarif catalogue, pour le journal. */
async function remisesEtPrixBaisses(tx: Prisma.TransactionClient, lignes: LigneAFacturer[]) {
  const ids = lignes.flatMap((l) => l.produitId ?? []);
  const tarifs = new Map((await tx.produit.findMany({ where: { id: { in: ids } } })).map((x) => [x.id, x.prixVenteHT]));
  return lignes.flatMap((l) => {
    const tarif = l.produitId ? tarifs.get(l.produitId) : undefined;
    return [
      ...(l.remisePct > 0 ? [`Remise ${l.remisePct} % sur ${l.reference}`] : []),
      ...(tarif !== undefined && l.prixUnitaireHT < tarif
        ? [`${l.reference} vendu ${formatEuros(l.prixUnitaireHT)} HT au lieu de ${formatEuros(tarif)}`]
        : []),
    ];
  });
}

/**
 * Cœur commun devis → facture et commande → facture (dans une transaction) :
 * vérifie et décrémente le stock (journal), attribue le numéro, fige client et lignes.
 * En cas d'erreur (stock insuffisant…), RIEN n'est enregistré.
 */
async function creerFacture(
  tx: Prisma.TransactionClient,
  p: {
    origine: { devisId: string } | { commandeId: string; numero: string; statut: string };
    client: { id: string; nom: string; entreprise: string | null; adresse: string | null; codePostal: string | null; ville: string | null };
    lignes: LigneAFacturer[];
    totaux: { totalHT: number; totalTVA: number; totalTTC: number };
    date: Date;
    utilisateur?: string;
  },
) {
  // Quantités totales par produit, pour les seules lignes « stock magasin » :
  // une pièce commandée chez un fournisseur (Safa, NPS…) ne sort pas du stock du magasin.
  const besoins = new Map<string, number>();
  for (const l of p.lignes) {
    if (l.provenance !== "STOCK") continue;
    if (!l.produitId) throw new ErreurMetier(`${l.reference} n'est pas au catalogue : indiquez son fournisseur avant de facturer.`);
    besoins.set(l.produitId, (besoins.get(l.produitId) ?? 0) + l.quantite);
  }

  // Contrôle global d'abord, pour afficher toutes les pièces manquantes d'un coup
  const produits = await tx.produit.findMany({ where: { id: { in: [...besoins.keys()] } } });
  // Les pièces réservées par d'autres commandes ne sont pas disponibles
  const reservees = await quantitesReservees([...besoins.keys()], "commandeId" in p.origine ? p.origine : undefined, tx);
  const manquants = produits
    .filter((x) => disponible(x.stock, reservees[x.id]) < (besoins.get(x.id) ?? 0))
    .map((x) => {
      const dejaReserve = reservees[x.id] ? `, ${reservees[x.id]} réservé(s) pour d'autres commandes` : "";
      return `${x.reference} (dispo ${disponible(x.stock, reservees[x.id])}, demandé ${besoins.get(x.id)}${dejaReserve})`;
    });
  if (manquants.length) {
    throw new ErreurMetier(`Stock insuffisant : ${manquants.join(", ")}. Enregistrez une entrée de stock avant de facturer.`);
  }

  const numero = await prochainNumero(tx, "FACTURE", p.date);
  for (const [produitId, quantite] of besoins) {
    await sortieStockFacture(tx, { produitId, quantite, numeroFacture: numero, utilisateur: p.utilisateur });
  }

  await tracer(tx, {
    utilisateur: p.utilisateur,
    action: "FACTURE_CREEE",
    reference: numero,
    montant: p.totaux.totalTTC,
    detail: [p.client.nom, ...(await remisesEtPrixBaisses(tx, p.lignes))].join(" · "),
  });

  const c = p.client;
  const adresse = [c.adresse, [c.codePostal, c.ville].filter(Boolean).join(" ")].filter(Boolean).join("\n");
  return tx.facture.create({
    data: {
      numero,
      ...("devisId" in p.origine
        ? { devis: { connect: { id: p.origine.devisId } } }
        : { commande: { connect: { id: p.origine.commandeId } } }),
      client: { connect: { id: c.id } },
      clientNom: c.entreprise ? `${c.entreprise} — ${c.nom}` : c.nom,
      clientAdresse: adresse || null,
      dateEmission: p.date,
      dateEcheance: ajouterJours(p.date, BOUTIQUE.delaiPaiementJours),
      totalHT: p.totaux.totalHT,
      totalTVA: p.totaux.totalTVA,
      totalTTC: p.totaux.totalTTC,
      lignes: {
        create: p.lignes.map((l) => ({ ...l, totalHT: montantLigneHT(l) })),
      },
    },
  });
}

/** Convertit un devis ACCEPTÉ en facture et passe le devis en FACTURE (tracé). */
export async function convertirEnFacture(devisId: string, opts: { utilisateur?: string; date?: Date } = {}) {
  const date = opts.date ?? new Date();
  return db.$transaction(async (tx) => {
    const devis = await tx.devis.findUnique({
      where: { id: devisId },
      include: { lignes: true, client: true, facture: true },
    });
    if (!devis) throw new ErreurMetier("Devis introuvable.");
    if (devis.facture) throw new ErreurMetier(`Ce devis est déjà facturé (${devis.facture.numero}).`);
    if (devis.statut !== "ACCEPTE") throw new ErreurMetier("Seul un devis accepté peut être facturé.");

    const facture = await creerFacture(tx, {
      origine: { devisId: devis.id },
      client: devis.client,
      lignes: devis.lignes.map(({ produitId, reference, designation, quantite, prixUnitaireHT, remisePct, tauxTva, provenance }) => ({
        produitId, reference, designation, quantite, prixUnitaireHT, remisePct, tauxTva, provenance,
      })),
      totaux: devis,
      date,
      utilisateur: opts.utilisateur,
    });

    await appliquerTransition(tx, devis.id, "FACTURE", {
      utilisateur: opts.utilisateur,
      commentaire: `Facture ${facture.numero}`,
      date,
    });
    return facture;
  });
}

/** Facture une commande (non annulée, non déjà facturée, toutes les lignes reliées au catalogue). */
export async function facturerCommande(commandeId: string, opts: { utilisateur?: string; date?: Date } = {}) {
  const date = opts.date ?? new Date();
  return db.$transaction(async (tx) => {
    const cmd = await tx.commande.findUnique({
      where: { id: commandeId },
      include: { lignes: true, client: true, facture: true },
    });
    if (!cmd) throw new ErreurMetier("Commande introuvable.");
    if (cmd.facture) throw new ErreurMetier(`Cette commande est déjà facturée (${cmd.facture.numero}).`);
    if (cmd.statut === "ANNULEE") throw new ErreurMetier("Une commande annulée ne peut pas être facturée.");
    const inconnues = cmd.lignes.filter((l) => !l.produitId && l.provenance === "STOCK").map((l) => l.reference);
    if (inconnues.length) {
      throw new ErreurMetier(`Références inconnues au catalogue : ${inconnues.join(", ")}. Corrigez la commande avant de facturer.`);
    }
    return creerFacture(tx, {
      origine: { commandeId: cmd.id, numero: cmd.numero, statut: cmd.statut },
      client: cmd.client,
      lignes: cmd.lignes.map((l) => ({
        produitId: l.produitId,
        reference: l.reference,
        designation: l.designation,
        quantite: l.quantite,
        prixUnitaireHT: l.prixUnitaireHT,
        remisePct: l.remisePct,
        tauxTva: l.tauxTva,
        provenance: l.provenance,
      })),
      totaux: cmd,
      date,
      utilisateur: opts.utilisateur,
    });
  });
}

/** À inclure dans toute requête qui affiche un reste à payer (voir resteAPayer). */
export const AVEC_SOLDE = {
  avoirs: { select: { montantTTC: true, remboursements: { select: { montant: true } } } },
} satisfies Prisma.FactureInclude;

/** Recalcule le statut de paiement (après un paiement ou un avoir). Une facture soldée par avoir est « payée ». */
export async function actualiserStatutPaiement(tx: Prisma.TransactionClient, factureId: string) {
  const f = await tx.facture.findUniqueOrThrow({ where: { id: factureId }, include: AVEC_SOLDE });
  const statutPaiement = soldeFacture(f) <= 0 ? "PAYEE" : f.montantPaye > 0 ? "PARTIELLE" : "NON_PAYEE";
  return tx.facture.update({ where: { id: factureId }, data: { statutPaiement } });
}

/** Enregistre un paiement (total ou partiel) et l'inscrit au journal de caisse. */
export async function enregistrerPaiement(
  factureId: string,
  p: { montant: number; mode: string; date?: Date; utilisateur?: string },
) {
  if (!Number.isInteger(p.montant) || p.montant <= 0) throw new ErreurMetier("Montant du paiement invalide.");
  if (!p.mode) throw new ErreurMetier("Indiquez le mode de paiement.");
  const date = p.date ?? new Date();
  return db.$transaction(async (tx) => {
    const f = await tx.facture.findUnique({ where: { id: factureId }, include: AVEC_SOLDE });
    if (!f) throw new ErreurMetier("Facture introuvable.");
    const reste = resteAPayer(f);
    if (reste <= 0) throw new ErreurMetier("Cette facture est déjà entièrement payée.");
    if (p.montant > reste) throw new ErreurMetier("Le montant dépasse le reste à payer.");
    await tx.mouvementCaisse.create({
      data: {
        date,
        type: "ENCAISSEMENT",
        montant: p.montant,
        mode: p.mode,
        libelle: `Règlement facture ${f.numero} — ${f.clientNom}`,
        factureId: f.id,
        utilisateur: p.utilisateur,
      },
    });
    await tx.facture.update({
      where: { id: factureId },
      data: { montantPaye: f.montantPaye + p.montant, modePaiement: p.mode, datePaiement: date },
    });
    await tracer(tx, {
      utilisateur: p.utilisateur,
      action: "PAIEMENT",
      reference: f.numero,
      montant: p.montant,
      detail: `${f.clientNom} · ${p.mode}`,
    });
    return actualiserStatutPaiement(tx, factureId);
  });
}

type FiltreFactures = { statutPaiement?: string; q?: string };

async function filtreFactures(filtre: FiltreFactures): Promise<Prisma.FactureWhereInput> {
  return {
    ...(filtre.statutPaiement ? { statutPaiement: filtre.statutPaiement } : {}),
    ...(await filtreRecherche(filtre.q, CIBLES.factures)),
  };
}

/** Totaux sur TOUTES les factures du filtre (la liste affichée, elle, est limitée). */
export async function totauxFactures(filtre: FiltreFactures = {}) {
  const factures = await db.facture.findMany({
    where: await filtreFactures(filtre),
    select: { totalTTC: true, montantPaye: true, ...AVEC_SOLDE },
  });
  return {
    nombre: factures.length,
    total: factures.reduce((s, f) => s + f.totalTTC, 0),
    reste: factures.reduce((s, f) => s + resteAPayer(f), 0),
  };
}

export async function listerFactures(filtre: FiltreFactures = {}) {
  return db.facture.findMany({
    where: await filtreFactures(filtre),
    include: AVEC_SOLDE,
    orderBy: { numero: "desc" },
    take: 200,
  });
}

export async function detailFacture(id: string) {
  return db.facture.findUnique({
    where: { id },
    include: {
      lignes: true,
      client: true,
      devis: { include: { vehicule: true } },
      commande: { include: { vehicule: true } },
      avoirs: { include: { remboursements: true } },
      retours: true,
    },
  });
}
