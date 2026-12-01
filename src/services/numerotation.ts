import type { Prisma } from "@prisma/client";

export type TypeDocument = "DEVIS" | "FACTURE" | "COMMANDE" | "RETOUR" | "AVOIR" | "REMBOURSEMENT";

/** Préfixe (dépend de la date) et largeur du compteur pour chaque type de document. */
function format(type: TypeDocument, date: Date): { prefixe: string; largeur: number } {
  const a = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  switch (type) {
    case "DEVIS":
      return { prefixe: `DV-${a}-`, largeur: 4 };
    case "FACTURE":
      return { prefixe: `FA-${a}-`, largeur: 6 };
    case "COMMANDE":
      return { prefixe: `CMD-${a}${m}-`, largeur: 4 }; // CMD-AAAAMM-NNNN
    case "RETOUR":
      return { prefixe: `RT-${a}-`, largeur: 4 };
    case "AVOIR":
      return { prefixe: `AV-${a}-`, largeur: 6 };
    case "REMBOURSEMENT":
      return { prefixe: `RB-${a}-`, largeur: 4 };
  }
}

/**
 * Numéro suivant, continu par période : DV-2026-0001, FA-2026-000001, CMD-202611-0001…
 * Doit être appelé dans la transaction qui crée le document (pas de trou possible :
 * si la création échoue, le numéro n'est pas consommé). L'index unique empêche tout doublon.
 */
export async function prochainNumero(
  tx: Prisma.TransactionClient,
  type: TypeDocument,
  date = new Date(),
): Promise<string> {
  const { prefixe, largeur } = format(type, date);
  const requete = {
    where: { numero: { startsWith: prefixe } },
    orderBy: { numero: "desc" as const },
    select: { numero: true },
  };
  const dernier = await {
    DEVIS: () => tx.devis.findFirst(requete),
    FACTURE: () => tx.facture.findFirst(requete),
    COMMANDE: () => tx.commande.findFirst(requete),
    RETOUR: () => tx.retour.findFirst(requete),
    AVOIR: () => tx.avoir.findFirst(requete),
    REMBOURSEMENT: () => tx.remboursement.findFirst(requete),
  }[type]();
  const suivant = dernier ? parseInt(dernier.numero.slice(prefixe.length), 10) + 1 : 1;
  return prefixe + String(suivant).padStart(largeur, "0");
}
