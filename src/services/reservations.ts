// Réservations : une commande réserve ses pièces « stock magasin » dès sa création, jusqu'à sa facture
// (qui sort le stock) ou son annulation. Rien n'est stocké : tout se déduit des commandes.
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/** Commandes déjà remises au client : leurs pièces ont quitté le magasin, elles passent avant toutes les autres. */
const REMISES = ["LIVREE", "RETIREE"];

type Reservataire = { numero: string; statut: string };

/**
 * Quantités réservées par produit.
 * Avec `pour` : seulement ce qui passe AVANT cette commande (pièces déjà remises, puis commandes plus anciennes).
 */
export async function quantitesReservees(
  produitIds: string[],
  pour?: Reservataire,
  tx: Prisma.TransactionClient = db,
): Promise<Record<string, number>> {
  if (!produitIds.length) return {};
  const priorite: Prisma.CommandeWhereInput = !pour
    ? {}
    : REMISES.includes(pour.statut)
      ? { statut: { in: REMISES }, numero: { lt: pour.numero } }
      : { OR: [{ statut: { in: REMISES }, numero: { not: pour.numero } }, { numero: { lt: pour.numero } }] };
  const lignes = await tx.ligneCommande.groupBy({
    by: ["produitId"],
    where: {
      produitId: { in: produitIds },
      provenance: "STOCK",
      commande: { AND: [{ statut: { not: "ANNULEE" }, facture: { is: null } }, priorite] },
    },
    _sum: { quantite: true },
  });
  return Object.fromEntries(lignes.map((l) => [l.produitId!, l._sum.quantite ?? 0]));
}

/** Stock encore vendable : stock en magasin moins les réservations (jamais négatif). */
export function disponible(stock: number, reserve = 0): number {
  return Math.max(0, stock - reserve);
}
