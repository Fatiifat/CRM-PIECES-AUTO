// Marge commerciale des devis et commandes : coefficient appliqué au prix d'achat HT (prix de vente = achat × coefficient).
// Pour ajouter ou retirer un choix du menu déroulant : modifier cette liste.
export const COEFFICIENTS = [
  1.43, 1.5, 1.6, 1.7, 1.8, 1.9, 2, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9, 10,
];

/** Dans les bornes du menu (un choix retiré du menu reste valable sur les anciens documents). */
export function coefficientValide(c: number): boolean {
  return c >= COEFFICIENTS[0] && c <= COEFFICIENTS[COEFFICIENTS.length - 1];
}

/** Prix de vente HT (centimes) à partir du prix d'achat HT (centimes). */
export function prixAvecCoefficient(prixAchatHT: number, coefficient: number): number {
  return Math.round(prixAchatHT * coefficient);
}

/** 1.43 -> "× 1,43 (30 %)" : le pourcentage est la marge sur le prix de vente. */
export function libelleCoefficient(c: number): string {
  return `× ${c.toFixed(2).replace(".", ",")} (${Math.round((1 - 1 / c) * 100)} %)`;
}
