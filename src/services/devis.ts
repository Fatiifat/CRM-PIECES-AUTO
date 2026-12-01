import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ErreurMetier } from "@/lib/erreurs";
import { calculerTotaux } from "@/lib/montants";
import { ajouterJours, finDeJournee, formatDate } from "@/lib/format";
import { BOUTIQUE } from "@/config/boutique";
import { prochainNumero } from "./numerotation";
import { coefficientValide, prixAvecCoefficient } from "@/config/marges";
import { libelles, provenanceValide } from "@/config/statuts";

// ---------- Statuts ----------

export const STATUTS_DEVIS = ["CREE", "ENVOYE", "EN_SUIVI", "ACCEPTE", "REFUSE", "EXPIRE", "FACTURE", "COMMANDE"] as const;
export type StatutDevis = (typeof STATUTS_DEVIS)[number];

export const LIBELLES_STATUT = libelles("devis") as Record<StatutDevis, string>;

/**
 * Transitions autorisées. FACTURE n'est atteignable que par « Convertir en facture »,
 * COMMANDE que par « Passer en commande » (la commande se facture ensuite).
 */
export const TRANSITIONS: Record<StatutDevis, StatutDevis[]> = {
  CREE: ["ENVOYE", "EN_SUIVI", "ACCEPTE", "REFUSE", "EXPIRE", "COMMANDE"],
  ENVOYE: ["EN_SUIVI", "ACCEPTE", "REFUSE", "EXPIRE", "COMMANDE"],
  EN_SUIVI: ["ACCEPTE", "REFUSE", "EXPIRE", "COMMANDE"],
  ACCEPTE: ["FACTURE", "COMMANDE", "REFUSE"],
  REFUSE: [],
  EXPIRE: [],
  FACTURE: [],
  COMMANDE: [],
};

/** Statuts où le devis est encore « ouvert » (modifiable, relançable, peut expirer). */
export const STATUTS_OUVERTS: StatutDevis[] = ["CREE", "ENVOYE", "EN_SUIVI"];

export function transitionAutorisee(de: string, vers: string): boolean {
  return (TRANSITIONS[de as StatutDevis] ?? []).includes(vers as StatutDevis);
}

/** Change le statut et trace la transition (date + utilisateur). À utiliser dans une transaction. */
export async function appliquerTransition(
  tx: Prisma.TransactionClient,
  devisId: string,
  nouveau: StatutDevis,
  opts: { utilisateur?: string; commentaire?: string | null; date?: Date } = {},
) {
  const devis = await tx.devis.findUnique({ where: { id: devisId } });
  if (!devis) throw new ErreurMetier("Devis introuvable.");
  if (!transitionAutorisee(devis.statut, nouveau)) {
    throw new ErreurMetier(
      `Passage impossible : ${LIBELLES_STATUT[devis.statut as StatutDevis] ?? devis.statut} → ${LIBELLES_STATUT[nouveau]}.`,
    );
  }
  const date = opts.date ?? new Date();
  const ouvert = STATUTS_OUVERTS.includes(devis.statut as StatutDevis);
  if (ouvert && (nouveau === "ACCEPTE" || nouveau === "COMMANDE") && devis.dateValidite < date) {
    throw new ErreurMetier(`Ce devis a expiré le ${formatDate(devis.dateValidite)} : faites-en un nouveau.`);
  }
  await tx.historiqueStatut.create({
    data: {
      devisId,
      ancien: devis.statut,
      nouveau,
      commentaire: opts.commentaire?.trim() || null,
      utilisateur: opts.utilisateur,
      date,
    },
  });
  return tx.devis.update({
    where: { id: devisId },
    // Une fois le devis fermé, la relance n'a plus lieu d'être
    data: { statut: nouveau, ...(STATUTS_OUVERTS.includes(nouveau) ? {} : { dateRelance: null }) },
  });
}

export async function changerStatut(
  devisId: string,
  nouveau: StatutDevis,
  opts: { utilisateur?: string; commentaire?: string | null; date?: Date } = {},
) {
  if (nouveau === "FACTURE") {
    throw new ErreurMetier("Utilisez « Convertir en facture » pour facturer un devis.");
  }
  if (nouveau === "COMMANDE") {
    throw new ErreurMetier("Utilisez « Passer en commande ».");
  }
  return db.$transaction((tx) => appliquerTransition(tx, devisId, nouveau, opts));
}

// ---------- Création / modification ----------

export type LigneSaisie = {
  produitId?: string | null; // absent = pièce hors catalogue (référence saisie à la main)
  reference?: string; // hors catalogue uniquement
  designation?: string; // hors catalogue uniquement
  tauxTva?: number; // hors catalogue uniquement (20 % par défaut)
  quantite: number;
  remisePct?: number;
  prixUnitaireHT?: number; // centimes ; par défaut le prix de vente du produit
  prixAchatHT?: number | null; // centimes ; obligatoire avec un coefficient
  coefficient?: number | null; // marge commerciale : fixe le prix de vente
  provenance?: string; // "STOCK" (défaut) ou code fournisseur : SAFA, AUTOPARTNER, NPS, DCA
};

function verifierProvenance(v: string | undefined, reference: string) {
  try {
    return provenanceValide(v);
  } catch {
    throw new ErreurMetier(`Provenance inconnue pour ${reference}.`);
  }
}

async function preparerLignes(tx: Prisma.TransactionClient, lignes: LigneSaisie[]) {
  if (!lignes.length) throw new ErreurMetier("Le devis doit contenir au moins un produit.");
  const ids = lignes.map((l) => l.produitId).filter((x): x is string => !!x);
  const produits = await tx.produit.findMany({ where: { id: { in: ids } } });
  return lignes.map((l) => {
    const p = l.produitId ? produits.find((x) => x.id === l.produitId) : undefined;
    if (l.produitId && !p) throw new ErreurMetier("Produit introuvable.");
    const reference = (p?.reference ?? l.reference ?? "").trim().toUpperCase();
    if (!reference) throw new ErreurMetier("Une pièce hors catalogue doit avoir une référence.");
    const provenance = verifierProvenance(l.provenance, reference);
    if (!p && provenance === "STOCK") {
      throw new ErreurMetier(`${reference} n'est pas au catalogue : choisissez le fournisseur (Safa, NPS…).`);
    }
    if (!Number.isInteger(l.quantite) || l.quantite <= 0) throw new ErreurMetier(`Quantité invalide pour ${reference}.`);
    const remisePct = l.remisePct ?? 0;
    if (remisePct < 0 || remisePct > 100) throw new ErreurMetier(`Remise invalide pour ${reference}.`);
    const prixAchatHT = l.prixAchatHT ?? null;
    if (prixAchatHT !== null && (!Number.isInteger(prixAchatHT) || prixAchatHT < 0)) {
      throw new ErreurMetier(`Prix d'achat invalide pour ${reference}.`);
    }
    const coefficient = l.coefficient ?? null;
    if (coefficient !== null && !coefficientValide(coefficient)) throw new ErreurMetier(`Marge invalide pour ${reference}.`);
    if (coefficient !== null && !prixAchatHT) throw new ErreurMetier(`Indiquez le prix d'achat de ${reference} pour appliquer la marge.`);
    const prix = coefficient !== null ? prixAvecCoefficient(prixAchatHT!, coefficient) : (l.prixUnitaireHT ?? p?.prixVenteHT);
    if (prix === undefined || !Number.isInteger(prix) || prix < 0) throw new ErreurMetier(`Prix invalide pour ${reference}.`);
    const tauxTva = p?.tauxTva ?? l.tauxTva ?? 20;
    if (!(tauxTva >= 0 && tauxTva <= 100)) throw new ErreurMetier(`TVA invalide pour ${reference}.`);
    return {
      produitId: p?.id ?? null,
      reference,
      designation: p?.designation ?? (l.designation?.trim() || reference),
      quantite: l.quantite,
      prixAchatHT,
      coefficient,
      prixUnitaireHT: prix,
      remisePct,
      tauxTva,
      provenance,
    };
  });
}

export async function creerDevis(p: {
  clientId: string;
  vehiculeId?: string | null;
  lignes: LigneSaisie[];
  utilisateur?: string;
  date?: Date;
}) {
  const date = p.date ?? new Date();
  return db.$transaction(async (tx) => {
    const lignes = await preparerLignes(tx, p.lignes);
    const numero = await prochainNumero(tx, "DEVIS", date);
    return tx.devis.create({
      data: {
        numero,
        clientId: p.clientId,
        vehiculeId: p.vehiculeId || null,
        statut: "CREE",
        dateValidite: ajouterJours(date, BOUTIQUE.validiteDevisJours),
        ...calculerTotaux(lignes),
        createdAt: date,
        lignes: { create: lignes },
        historique: { create: { ancien: null, nouveau: "CREE", utilisateur: p.utilisateur, date } },
      },
    });
  });
}

/** Modification des lignes : seulement tant que le devis est ouvert. */
export async function modifierDevis(
  devisId: string,
  p: { vehiculeId?: string | null; lignes: LigneSaisie[] },
) {
  return db.$transaction(async (tx) => {
    const devis = await tx.devis.findUnique({ where: { id: devisId } });
    if (!devis) throw new ErreurMetier("Devis introuvable.");
    if (!STATUTS_OUVERTS.includes(devis.statut as StatutDevis)) {
      throw new ErreurMetier("Ce devis ne peut plus être modifié.");
    }
    const lignes = await preparerLignes(tx, p.lignes);
    await tx.ligneDevis.deleteMany({ where: { devisId } });
    return tx.devis.update({
      where: { id: devisId },
      data: {
        vehiculeId: p.vehiculeId || null,
        ...calculerTotaux(lignes),
        lignes: { create: lignes },
      },
    });
  });
}

// ---------- Suivi ----------

export async function ajouterNote(devisId: string, contenu: string, utilisateur?: string) {
  if (!contenu?.trim()) throw new ErreurMetier("La note est vide.");
  return db.noteSuivi.create({ data: { devisId, contenu: contenu.trim(), utilisateur } });
}

export async function planifierRelance(devisId: string, date: Date | null) {
  const devis = await db.devis.findUnique({ where: { id: devisId } });
  if (!devis) throw new ErreurMetier("Devis introuvable.");
  if (date && !STATUTS_OUVERTS.includes(devis.statut as StatutDevis)) {
    throw new ErreurMetier("On ne peut relancer qu'un devis ouvert (créé, envoyé ou en suivi).");
  }
  return db.devis.update({ where: { id: devisId }, data: { dateRelance: date } });
}

/** Devis ouverts dont la relance est due (aujourd'hui ou en retard). */
export async function relancesAFaire(maintenant = new Date()) {
  return db.devis.findMany({
    where: { statut: { in: STATUTS_OUVERTS }, dateRelance: { lte: finDeJournee(maintenant) } },
    include: { client: true, commande: { select: { id: true, numero: true } }, facture: { select: { id: true, numero: true } } },
    orderBy: { dateRelance: "asc" },
  });
}

/** Passe en EXPIRE les devis ouverts dont la date de validité est dépassée. */
export async function expirerDevisPerimes(maintenant = new Date()) {
  const perimes = await db.devis.findMany({
    where: { statut: { in: STATUTS_OUVERTS }, dateValidite: { lt: maintenant } },
    select: { id: true },
  });
  for (const d of perimes) {
    await db.$transaction((tx) =>
      appliquerTransition(tx, d.id, "EXPIRE", {
        utilisateur: "Système",
        commentaire: "Date de validité dépassée",
        date: maintenant,
      }),
    );
  }
  return perimes.length;
}

// ---------- Lecture ----------

export async function listerDevis(filtre: { statut?: string; q?: string } = {}) {
  const t = filtre.q?.trim();
  return db.devis.findMany({
    where: {
      ...(filtre.statut ? { statut: filtre.statut } : {}),
      ...(t
        ? {
            OR: [
              { numero: { contains: t.toUpperCase() } },
              { client: { nom: { contains: t } } },
              { vehicule: { immatriculation: { contains: t.toUpperCase() } } },
            ],
          }
        : {}),
    },
    include: { client: true, vehicule: true, commande: { select: { id: true, numero: true } }, facture: { select: { id: true, numero: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
}

export async function detailDevis(id: string) {
  return db.devis.findUnique({
    where: { id },
    include: {
      client: { include: { vehicules: true } },
      vehicule: true,
      lignes: { include: { produit: { include: { prixFournisseurs: true } } } },
      historique: { orderBy: { date: "asc" } },
      notes: { orderBy: { date: "desc" } },
      facture: true,
      commande: { include: { facture: { select: { id: true, numero: true } } } },
    },
  });
}
