// Import du stock magasin depuis un tableau (Excel) : Référence, Quantité, Désignation, Prix Net.
// Le prix net (prix payé) devient le prix d'achat ET le prix de vente par défaut :
// la marge se choisit ensuite dans chaque devis (coefficient 1,43 à 10).
import { db } from "@/lib/db";
import { CATEGORIES, type Categorie } from "@/config/categories";
import { creerProduit } from "./produits";

export const DESIGNATION_MANQUANTE = "À compléter";

/** Une ligne du fichier, telle que lue (textes bruts). */
export type LigneFichier = { n: number; reference?: string; quantite?: string; designation?: string; prixNet?: string };

/** Une pièce prête à importer (les lignes de même référence sont regroupées). */
export type PieceAImporter = {
  reference: string;
  designation: string;
  prixHT: number; // centimes, 0 si inconnu
  quantite: number;
  categorie: Categorie | null;
  lignes: number[]; // n° de lignes dans le fichier
  alertes: string[];
};

// Famille devinée d'après la désignation (premier motif trouvé). Sans correspondance : pas de famille.
const FAMILLES: [RegExp, Categorie][] = [
  [/FILTRE/, "Filtration"],
  [/BRAKE FLUID|LIQUIDE|GUTTMANN|QUARTZ|^HUILE/, "Huiles et liquides"],
  [/PLAQUETTE|DISQUE|FREIN/, "Freinage"],
  [/BOUGIE|B\. ?ALL|PRECHAUF/, "Allumage et préchauffage"],
  [/DEMARREUR|ALTERNATEUR|BATTERIE/, "Batteries et démarrage"],
  [/LAMPE|NEOLUX|MINIWATT|\b\d+(,\d+)?W\b|\bW\d+(\/\d+)?W\b|\bH\d+\b|\b12V\b/, "Éclairage"],
  [/SILENCIO|ESSUIE|BALAI/, "Essuie-glaces"],
  [/ROTULE|BIELLETTE|TRIANGLE|ROULEMENT DE ROUE|AMORTISSEUR/, "Suspension et direction"],
  [/EMBRAYAGE|TUBE ?GUIDE|BUTEE/, "Embrayage et transmission"],
  [/COURROIE|DISTRIBUTION|GALET/, "Distribution et courroies"],
  [/SUPPORT MOTEUR|JOINT|^BASL/, "Moteur"],
];

export function familleDepuisDesignation(designation: string): Categorie | null {
  const d = designation.toUpperCase();
  return FAMILLES.find(([motif]) => motif.test(d))?.[1] ?? null;
}

function nombre(texte?: string): number | null {
  const t = texte?.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Regroupe et contrôle les lignes du fichier. Ne touche pas à la base. */
export function preparerImport(lignes: LigneFichier[]): PieceAImporter[] {
  const parRef = new Map<string, LigneFichier[]>();
  for (const l of lignes) {
    const ref = l.reference?.trim().replace(/\s+/g, " ").toUpperCase();
    if (!ref) continue;
    parRef.set(ref, [...(parRef.get(ref) ?? []), l]);
  }
  return [...parRef].map(([reference, ls]) => {
    const alertes: string[] = [];
    if (ls.length > 1) alertes.push(`Référence sur ${ls.length} lignes (${ls.map((l) => l.n).join(", ")}) : regroupées`);
    const designation = ls.map((l) => l.designation?.trim().replace(/\s+/g, " ")).find(Boolean);
    if (!designation) alertes.push("Désignation manquante");
    const prix = ls.map((l) => nombre(l.prixNet)).find((p) => p !== null) ?? null;
    if (prix === null) alertes.push("Prix net manquant");
    else if (prix < 0) alertes.push("Prix net négatif ignoré");
    let quantite = 0;
    for (const l of ls) {
      const q = nombre(l.quantite);
      if (q === null) continue;
      if (!Number.isInteger(q) || q < 0) alertes.push(`Quantité « ${l.quantite} » ignorée (ligne ${l.n})`);
      else quantite += q;
    }
    return {
      reference,
      designation: designation ?? DESIGNATION_MANQUANTE,
      prixHT: prix !== null && prix > 0 ? Math.round(prix * 100) : 0,
      quantite,
      categorie: designation ? familleDepuisDesignation(designation) : null,
      lignes: ls.map((l) => l.n),
      alertes,
    };
  });
}

/** Références déjà présentes dans le CRM (elles ne seront pas modifiées). */
export async function referencesExistantes(pieces: PieceAImporter[]): Promise<Set<string>> {
  const existants = await db.produit.findMany({
    where: { reference: { in: pieces.map((p) => p.reference) } },
    select: { reference: true },
  });
  return new Set(existants.map((p) => p.reference));
}

/**
 * Crée les pièces absentes du CRM, avec leur stock en entrée « Stock initial » (tracée).
 * Les références déjà présentes sont laissées telles quelles (le stock se corrige par inventaire).
 */
export async function importerStock(pieces: PieceAImporter[], utilisateur = "Import Excel") {
  const deja = await referencesExistantes(pieces);
  const crees: string[] = [];
  const erreurs: { reference: string; message: string }[] = [];
  for (const p of pieces) {
    if (deja.has(p.reference)) continue;
    try {
      await creerProduit(
        {
          reference: p.reference,
          designation: p.designation,
          categorie: p.categorie && (CATEGORIES as readonly string[]).includes(p.categorie) ? p.categorie : null,
          prixAchatHT: p.prixHT,
          prixVenteHT: p.prixHT,
        },
        p.quantite,
        utilisateur,
      );
      crees.push(p.reference);
    } catch (e) {
      erreurs.push({ reference: p.reference, message: e instanceof Error ? e.message : String(e) });
    }
  }
  return { crees, dejaPresentes: [...deja], erreurs };
}
