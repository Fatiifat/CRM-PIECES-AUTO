// Journal des actions sensibles : argent, retours, commandes, prix, comptes.
// Écrit dans la même transaction que l'action : l'une n'existe pas sans l'autre.
// Aucune fonction ne modifie ni ne supprime une entrée. (Stock : voir MouvementStock ; devis : HistoriqueStatut.)
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { CIBLES, filtreRecherche } from "@/lib/recherche";

export const ACTIONS = {
  FACTURE_CREEE: "Facture créée",
  PAIEMENT: "Paiement encaissé",
  RETOUR_CREE: "Retour créé",
  RETOUR_RECU: "Retour reçu",
  RETOUR_REFUSE: "Retour refusé",
  AVOIR_CREE: "Avoir émis",
  REMBOURSEMENT_PREPARE: "Remboursement préparé",
  REMBOURSEMENT_EFFECTUE: "Remboursement effectué",
  COMMANDE_STATUT: "Commande : statut",
  COMMANDE_ANNULEE: "Commande annulée",
  PRODUIT_PRIX: "Prix modifié",
  COMPTE_CREE: "Compte créé",
  COMPTE_ETAT: "Compte activé / désactivé",
  COMPTE_ROLE: "Rôle modifié",
  COMPTE_BLOQUE: "Compte bloqué",
  MOT_DE_PASSE: "Mot de passe modifié",
  CLIENT_ANONYMISE: "Client anonymisé (RGPD)",
  CLIENT_EXPORTE: "Données client exportées (RGPD)",
} as const;
export type Action = keyof typeof ACTIONS;

export const PAR_PAGE = 100;

export async function tracer(
  tx: Prisma.TransactionClient,
  p: { utilisateur?: string; action: Action; reference: string; montant?: number; detail?: string },
) {
  await tx.journalAction.create({
    data: {
      utilisateur: p.utilisateur ?? "Système",
      action: p.action,
      reference: p.reference,
      montant: p.montant ?? null,
      detail: p.detail || null,
    },
  });
}

export type FiltreJournal = { utilisateur?: string; action?: string; q?: string; du?: string; au?: string; page?: number };

const jour = (v: string | undefined, heure: string) => {
  const d = v ? new Date(`${v}T${heure}`) : null;
  return d && !Number.isNaN(d.getTime()) ? d : undefined;
};

export async function lireJournal(f: FiltreJournal = {}) {
  const where: Prisma.JournalActionWhereInput = {
    ...(f.utilisateur ? { utilisateur: f.utilisateur } : {}),
    ...(f.action ? { action: f.action } : {}),
    ...(await filtreRecherche(f.q, CIBLES.journal)),
    date: { gte: jour(f.du, "00:00:00"), lte: jour(f.au, "23:59:59.999") },
  };
  const total = await db.journalAction.count({ where });
  const pages = Math.max(1, Math.ceil(total / PAR_PAGE));
  const page = Math.min(pages, Math.max(1, Math.floor(f.page ?? 1) || 1));
  const entrees = await db.journalAction.findMany({
    where,
    orderBy: [{ date: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAR_PAGE,
    take: PAR_PAGE,
  });
  return { entrees, total, page, pages };
}

/** Personnes présentes dans le journal (filtre). */
export async function personnesDuJournal() {
  const l = await db.journalAction.findMany({ select: { utilisateur: true }, distinct: ["utilisateur"], orderBy: { utilisateur: "asc" } });
  return l.map((x) => x.utilisateur);
}
