import { coefficientValide, prixAvecCoefficient } from "@/config/marges";
import { ErreurMetier } from "@/lib/erreurs";

/** Marge d'une ligne de devis ou de commande. Avec un coefficient, le prix de vente est toujours recalculé ici. */
export function appliquerMarge(
  reference: string,
  l: { prixAchatHT?: number | null; coefficient?: number | null; prixUnitaireHT?: number },
  prixParDefaut?: number,
) {
  const prixAchatHT = l.prixAchatHT ?? null;
  if (prixAchatHT !== null && (!Number.isInteger(prixAchatHT) || prixAchatHT < 0)) {
    throw new ErreurMetier(`Prix d'achat invalide pour ${reference}.`);
  }
  const coefficient = l.coefficient ?? null;
  if (coefficient !== null && !coefficientValide(coefficient)) throw new ErreurMetier(`Marge invalide pour ${reference}.`);
  if (coefficient !== null && !prixAchatHT) throw new ErreurMetier(`Indiquez le prix d'achat de ${reference} pour appliquer la marge.`);
  const prix = coefficient !== null ? prixAvecCoefficient(prixAchatHT!, coefficient) : (l.prixUnitaireHT ?? prixParDefaut);
  if (prix === undefined || !Number.isInteger(prix) || prix < 0) throw new ErreurMetier(`Prix invalide pour ${reference}.`);
  return { prixAchatHT, coefficient, prixUnitaireHT: prix };
}
