// Calculs de montants. Tout est en CENTIMES (entiers).
import { ErreurMetier } from "./erreurs";

export type LigneMontant = {
  quantite: number;
  prixUnitaireHT: number; // centimes
  remisePct: number; // ex. 10 pour 10 %
  tauxTva: number; // ex. 20 pour 20 %
};

export function montantLigneHT(l: LigneMontant): number {
  return Math.round(l.quantite * l.prixUnitaireHT * (1 - l.remisePct / 100));
}

export function calculerTotaux(lignes: LigneMontant[]) {
  let totalHT = 0;
  let totalTVA = 0;
  for (const l of lignes) {
    const ht = montantLigneHT(l);
    totalHT += ht;
    totalTVA += Math.round((ht * l.tauxTva) / 100);
  }
  return { totalHT, totalTVA, totalTTC: totalHT + totalTVA };
}

/** Récapitulatif de TVA par taux (pour l'impression). */
export function recapTva(lignes: LigneMontant[]) {
  const parTaux = new Map<number, { base: number; tva: number }>();
  for (const l of lignes) {
    const ht = montantLigneHT(l);
    const r = parTaux.get(l.tauxTva) ?? { base: 0, tva: 0 };
    r.base += ht;
    r.tva += Math.round((ht * l.tauxTva) / 100);
    parTaux.set(l.tauxTva, r);
  }
  return [...parTaux.entries()].map(([taux, v]) => ({ taux, ...v }));
}

export function formatEuros(centimes: number): string {
  return (centimes / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
}

/** "12,50" ou "12.5" -> 1250 */
export function versCentimes(valeur: string | number): number {
  const n =
    typeof valeur === "number" ? valeur : Number(String(valeur).replace(/\s/g, "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0) throw new ErreurMetier("Montant invalide.");
  return Math.round(n * 100);
}

export function versEurosSaisie(centimes: number): string {
  return (centimes / 100).toFixed(2).replace(".", ",");
}
