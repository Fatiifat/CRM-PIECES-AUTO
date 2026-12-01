const NEUTRE = "Pièce automobile";

/**
 * Désignation montrée au client (devis, bon de commande, facture, suivi) : la référence (celle du fournisseur) est retirée si elle y figure,
 * même écrite avec d'autres séparateurs (« 09.A827.10 » pour « 09A82710 »).
 */
export function designationSansReference(designation: string, reference: string): string {
  const caracteres = reference.replace(/[^\p{L}\p{N}]/gu, "");
  const d = designation.trim();
  if (d.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase() === caracteres.toUpperCase()) return NEUTRE;
  if (caracteres.length < 4) return d || NEUTRE;
  const motif = [...caracteres].join("[\\s./_-]*");
  const nettoye = d
    .replace(new RegExp(`(?<![\\p{L}\\p{N}])${motif}(?![\\p{L}\\p{N}])`, "giu"), " ")
    .replace(/\(\s*(?:r[ée]f\.?\s*:?)?\s*\)/gi, " ")
    .replace(/\br[ée]f(?:[ée]rence)?\.?\s*:?\s*$/i, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—:,;·/]+|[\s\-–—:,;·/]+$/g, "");
  return nettoye || NEUTRE;
}

type LigneSource = { reference: string; designation: string; quantite: number; prixUnitaireHT: number; remisePct: number; tauxTva: number };

/** Lignes d'un document client : ni référence, ni fournisseur, ni prix d'achat, ni marge n'atteignent la page. */
export function lignesClient(lignes: LigneSource[]) {
  return lignes.map((l) => ({
    designation: designationSansReference(l.designation, l.reference),
    quantite: l.quantite,
    prixUnitaireHT: l.prixUnitaireHT,
    remisePct: l.remisePct,
    tauxTva: l.tauxTva,
  }));
}
