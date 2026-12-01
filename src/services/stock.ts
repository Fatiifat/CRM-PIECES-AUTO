// Mouvements de stock : entrées, ajustements d'inventaire, sorties (facturation).
// Règle : le champ Produit.stock ne change JAMAIS sans un MouvementStock associé.
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ErreurMetier } from "@/lib/erreurs";
import { trouverParCode } from "./produits";

type Tx = Prisma.TransactionClient;

export const LIBELLES_MOUVEMENT: Record<string, string> = {
  ENTREE: "Entrée",
  SORTIE: "Sortie (facture)",
  AJUSTEMENT: "Ajustement inventaire",
};

function verifierQuantitePositive(q: number) {
  if (!Number.isInteger(q) || q <= 0) throw new ErreurMetier("La quantité doit être un nombre entier positif.");
}

/** Entrée de marchandise (réception fournisseur, retour client…). */
export async function entreeStock(p: {
  produitId: string;
  quantite: number;
  motif?: string | null;
  utilisateur?: string;
}) {
  verifierQuantitePositive(p.quantite);
  return db.$transaction(async (tx) => {
    const produit = await tx.produit.update({
      where: { id: p.produitId },
      data: { stock: { increment: p.quantite } },
    });
    return tx.mouvementStock.create({
      data: {
        produitId: p.produitId,
        type: "ENTREE",
        quantite: p.quantite,
        stockApres: produit.stock,
        motif: p.motif?.trim() || "Réception marchandise",
        utilisateur: p.utilisateur,
      },
    });
  });
}

/** Entrée rapide au comptoir : référence saisie ou code-barres scanné. */
export async function entreeStockParReference(p: {
  reference: string;
  quantite: number;
  motif?: string | null;
  utilisateur?: string;
}) {
  const produit = await trouverParCode(p.reference);
  if (!produit) throw new ErreurMetier(`Référence ou code-barres inconnu : ${p.reference}. Créez d'abord le produit.`);
  await entreeStock({ ...p, produitId: produit.id });
  return produit;
}

async function ajusterDansTransaction(
  tx: Tx,
  p: { produitId: string; stockCompte: number; motif?: string | null; utilisateur?: string },
) {
  if (!Number.isInteger(p.stockCompte) || p.stockCompte < 0) {
    throw new ErreurMetier("La quantité comptée doit être un entier positif ou nul.");
  }
  const produit = await tx.produit.findUniqueOrThrow({ where: { id: p.produitId } });
  const ecart = p.stockCompte - produit.stock;
  if (ecart === 0) return null;
  await tx.produit.update({ where: { id: p.produitId }, data: { stock: p.stockCompte } });
  return tx.mouvementStock.create({
    data: {
      produitId: p.produitId,
      type: "AJUSTEMENT",
      quantite: ecart,
      stockApres: p.stockCompte,
      motif: p.motif?.trim() || `Inventaire (théorique ${produit.stock}, compté ${p.stockCompte})`,
      utilisateur: p.utilisateur,
    },
  });
}

/** Ajustement d'un produit après comptage. Retourne null si aucun écart. */
export async function ajusterStock(p: {
  produitId: string;
  stockCompte: number;
  motif?: string | null;
  utilisateur?: string;
}) {
  return db.$transaction((tx) => ajusterDansTransaction(tx, p));
}

/** Inventaire ponctuel : plusieurs comptages appliqués d'un coup. Retourne le nombre d'ajustements. */
export async function appliquerInventaire(
  comptages: { produitId: string; stockCompte: number }[],
  utilisateur?: string,
) {
  return db.$transaction(async (tx) => {
    let ajustes = 0;
    for (const c of comptages) {
      const m = await ajusterDansTransaction(tx, { ...c, utilisateur });
      if (m) ajustes++;
    }
    return ajustes;
  });
}

/**
 * Sortie de stock liée à une facture — à appeler DANS la transaction de facturation.
 * La décrémentation est conditionnelle (stock >= quantité) : impossible de passer en négatif.
 */
export async function sortieStockFacture(
  tx: Tx,
  p: { produitId: string; quantite: number; numeroFacture: string; utilisateur?: string },
) {
  verifierQuantitePositive(p.quantite);
  const r = await tx.produit.updateMany({
    where: { id: p.produitId, stock: { gte: p.quantite } },
    data: { stock: { decrement: p.quantite } },
  });
  if (r.count === 0) {
    const produit = await tx.produit.findUnique({ where: { id: p.produitId } });
    throw new ErreurMetier(
      `Stock insuffisant pour ${produit?.reference ?? "?"} (disponible ${produit?.stock ?? 0}, demandé ${p.quantite}).`,
    );
  }
  const produit = await tx.produit.findUniqueOrThrow({ where: { id: p.produitId } });
  return tx.mouvementStock.create({
    data: {
      produitId: p.produitId,
      type: "SORTIE",
      quantite: -p.quantite,
      stockApres: produit.stock,
      motif: `Facture ${p.numeroFacture}`,
      utilisateur: p.utilisateur,
    },
  });
}

export async function journalMouvements(filtre: { type?: string; q?: string } = {}, limite = 300) {
  const t = filtre.q?.trim();
  return db.mouvementStock.findMany({
    where: {
      ...(filtre.type ? { type: filtre.type } : {}),
      ...(t
        ? {
            OR: [
              { produit: { reference: { contains: t.toUpperCase() } } },
              { produit: { designation: { contains: t } } },
              { motif: { contains: t } },
            ],
          }
        : {}),
    },
    include: { produit: true },
    orderBy: { date: "desc" },
    take: limite,
  });
}

/** Chiffres clés du stock magasin. */
export async function resumeStock() {
  const produits = await db.produit.findMany({
    select: { stock: true, seuilAlerte: true, prixAchatHT: true },
  });
  return {
    nbProduits: produits.length,
    nbPieces: produits.reduce((s, p) => s + p.stock, 0),
    valeurAchatHT: produits.reduce((s, p) => s + p.stock * p.prixAchatHT, 0),
    nbAlertes: produits.filter((p) => p.stock <= p.seuilAlerte).length,
    nbRuptures: produits.filter((p) => p.stock === 0).length,
  };
}
