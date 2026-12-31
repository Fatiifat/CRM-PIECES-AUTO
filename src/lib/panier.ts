// Panier de l'écran « Nouvelle vente » : calculs purs (prix, lignes à enregistrer, liste à commander), testés à part.
import { prixAvecCoefficient } from "@/config/marges";

export type LignePanier = {
  cle: string; // provenance + référence
  produitId: string | null; // null = pièce du catalogue fournisseur, absente du magasin
  reference: string;
  refFournisseur: string | null; // référence à donner au fournisseur
  designation: string;
  quantite: number;
  provenance: string; // STOCK ou code fournisseur
  prixAchatHT: number | null; // centimes, prix net ; null = à saisir
  coefficient: number | null;
  prixVenteFiche: number | null; // prix de vente de la fiche article, quand il comprend déjà une marge
  tarifHT: number | null; // tarif du fournisseur avant remise, pour information
  tauxTva: number;
  disponible: number | null; // stock magasin vendable (provenance STOCK)
  recherche?: string; // recherche qui a mené à la pièce (« 1 au panier »)
};

/** Prix de vente HT de la ligne ; null tant qu'il manque le prix net ou la marge. */
export function prixVente(l: Pick<LignePanier, "prixAchatHT" | "coefficient" | "prixVenteFiche">): number | null {
  if (l.coefficient) return l.prixAchatHT ? prixAvecCoefficient(l.prixAchatHT, l.coefficient) : null;
  return l.prixVenteFiche;
}

/** Même pièce, même provenance : on augmente la quantité au lieu de créer une deuxième ligne. */
export function ajouterAuPanier(panier: LignePanier[], ligne: LignePanier): LignePanier[] {
  return panier.some((l) => l.cle === ligne.cle)
    ? panier.map((l) => (l.cle === ligne.cle ? { ...l, quantite: l.quantite + ligne.quantite } : l))
    : [...panier, ligne];
}

/** Ce qui empêche d'enregistrer, en clair ; null si tout est prêt. */
export function blocage(panier: LignePanier[], clientId: string | null): string | null {
  if (!panier.length) return "Le panier est vide.";
  if (!clientId) return "Choisissez le client.";
  const sansAchat = panier.find((l) => !l.prixAchatHT && prixVente(l) === null);
  if (sansAchat) return `Saisissez votre prix net pour ${sansAchat.reference}.`;
  const sansMarge = panier.find((l) => prixVente(l) === null);
  if (sansMarge) return `Choisissez la marge pour ${sansMarge.reference}.`;
  return null;
}

/** Lignes au format attendu par la création d'un devis ou d'une commande. */
export function lignesAEnregistrer(panier: LignePanier[]) {
  return panier.map((l) => ({
    produitId: l.produitId,
    ...(l.produitId ? {} : { reference: l.reference, designation: l.designation, tauxTva: l.tauxTva }),
    quantite: l.quantite,
    provenance: l.provenance,
    prixAchatHT: l.prixAchatHT,
    coefficient: l.coefficient,
    prixUnitaireHT: prixVente(l) ?? undefined,
  }));
}

/** Pièces à commander, par fournisseur : { SAFA: [{ reference, quantite }] } */
export function aCommander(panier: LignePanier[]): Record<string, { reference: string; quantite: number }[]> {
  const res: Record<string, { reference: string; quantite: number }[]> = {};
  for (const l of panier) {
    if (l.provenance !== "STOCK") (res[l.provenance] ??= []).push({ reference: l.refFournisseur ?? l.reference, quantite: l.quantite });
  }
  return res;
}
