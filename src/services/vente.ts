// Écran « Nouvelle vente » : une seule fiche par pièce, qui réunit le stock du magasin et les fournisseurs,
// et les équivalents dans les autres marques.
import type { ArticleFournisseur, Produit } from "@prisma/client";
import { db } from "@/lib/db";
import { normaliserRecherche } from "@/lib/recherche";
import { rechercherCatalogue } from "./catalogue-fournisseur";
import { rechercherProduits } from "./produits";
import { disponible, quantitesReservees } from "./reservations";

export const MAX_OFFRES = 60;

export type OffreVente = {
  cle: string;
  marque: string;
  reference: string;
  designation: string;
  famille: string | null;
  /** exacte = la référence tapée ; equivalent = même pièce dans une autre marque ; texte = trouvée par son nom */
  lien: "exacte" | "equivalent" | "texte";
  equivalentDe: string | null; // « TRW GDB1330 »
  observation: string | null;
  remplacePar: string | null;
  magasin: {
    produitId: string;
    reference: string;
    disponible: number;
    emplacement: string | null;
    prixAchatHT: number; // prix net payé
    prixVenteHT: number;
    tauxTva: number;
  } | null;
  /** tarifHT = tarif public du fournisseur, AVANT la remise de la boutique : ce n'est pas le prix d'achat. */
  fournisseurs: { code: string; reference: string; designation: string; tarifHT: number; quantite: number | null; majStock: Date | null }[];
};

/** Au magasin, les pièces Technikit portent le préfixe TEC : TECPF0001 = PF0001 chez Safa. */
const PREFIXE_SAFA = "TEC";
const refsMagasin = (a: { fournisseur: string; reference: string }) =>
  a.fournisseur === "SAFA" ? [a.reference, PREFIXE_SAFA + a.reference] : [a.reference];
const refsCatalogue = (reference: string) =>
  reference.startsWith(PREFIXE_SAFA) ? [reference, reference.slice(PREFIXE_SAFA.length)] : [reference];

const equivalences = (a: { equivalences: string | null }) => (a.equivalences ?? "").split(" | ").filter(Boolean);

export async function rechercherVente(q: string): Promise<{ offres: OffreVente[]; total: number }> {
  const saisie = normaliserRecherche(q);
  if (saisie.length < 2) return { offres: [], total: 0 };

  const [trouves, produits] = await Promise.all([rechercherCatalogue(q, 200), rechercherProduits(q, { limite: 200 })]);
  const correspondances = new Map(trouves.map((a) => [a.id, a.correspondance]));

  // Fiches complètes du catalogue : celles trouvées + celles qui correspondent à une pièce du magasin
  const articles = new Map<string, ArticleFournisseur>();
  const ajouter = (l: ArticleFournisseur[]) => l.forEach((a) => articles.set(a.id, a));
  ajouter(
    await db.articleFournisseur.findMany({
      where: { OR: [{ id: { in: trouves.map((a) => a.id) } }, { reference: { in: produits.flatMap((p) => refsCatalogue(p.reference)) } }] },
    }),
  );

  // Référence exacte tapée : on ajoute les pièces qui ont une équivalence en commun avec elle
  const estExacte = (ref: string) => refsCatalogue(ref).some((r) => normaliserRecherche(r) === saisie) || normaliserRecherche(ref) === saisie;
  const exactes = [...articles.values()].filter((a) => refsMagasin(a).some((r) => normaliserRecherche(r) === saisie) || a.gencode === q.trim());
  const communes = new Map<string, string>(); // id de l'article voisin → équivalence partagée
  const partagees = [...new Set(exactes.flatMap(equivalences))].slice(0, 40);
  if (partagees.length) {
    const voisins = await db.articleFournisseur.findMany({ where: { OR: partagees.map((e) => ({ equivalences: { contains: e } })) }, take: 100 });
    for (const v of voisins) {
      const commune = equivalences(v).find((e) => partagees.includes(e)); // égalité stricte : « GDB133 » ne doit pas ramener « GDB1330 »
      if (!commune || articles.has(v.id)) continue;
      articles.set(v.id, v);
      communes.set(v.id, commune);
    }
  }

  // Pièces du magasin : trouvées directement, ou correspondant à un article du catalogue
  const stock = new Map<string, Produit>(produits.map((p) => [p.reference, p]));
  const manquantes = [...articles.values()].flatMap(refsMagasin).filter((r) => !stock.has(r));
  if (manquantes.length) for (const p of await db.produit.findMany({ where: { reference: { in: manquantes } } })) stock.set(p.reference, p);
  const reserve = await quantitesReservees([...stock.values()].map((p) => p.id));

  const offres: OffreVente[] = [];
  const utilises = new Set<string>();
  const magasin = (p: Produit): OffreVente["magasin"] => ({
    produitId: p.id,
    reference: p.reference,
    disponible: disponible(p.stock, reserve[p.id]),
    emplacement: p.emplacement,
    prixAchatHT: p.prixAchatHT,
    prixVenteHT: p.prixVenteHT,
    tauxTva: p.tauxTva,
  });

  for (const a of articles.values()) {
    const p = refsMagasin(a).map((r) => stock.get(r)).find(Boolean);
    if (p) utilises.add(p.id);
    const equivalentDe = correspondances.get(a.id) ?? communes.get(a.id) ?? null;
    offres.push({
      cle: `F-${a.id}`,
      marque: a.marque ?? "Sans marque",
      reference: a.reference,
      designation: a.designation,
      famille: a.famille ? a.famille.charAt(0) + a.famille.slice(1).toLowerCase() : (p?.categorie ?? null),
      lien: exactes.includes(a) ? "exacte" : equivalentDe ? "equivalent" : "texte",
      equivalentDe,
      observation: a.observation,
      remplacePar: a.remplacePar,
      magasin: p ? magasin(p) : null,
      fournisseurs: [{ code: a.fournisseur, reference: a.reference, designation: a.designation, tarifHT: a.prixAchatHT, quantite: a.quantite, majStock: a.majStock }],
    });
  }
  for (const p of stock.values()) {
    if (utilises.has(p.id)) continue;
    offres.push({
      cle: `M-${p.id}`,
      marque: p.marque ?? "Autres pièces du magasin",
      reference: p.reference,
      designation: p.designation,
      famille: p.categorie,
      lien: estExacte(p.reference) || p.codeBarre === q.trim() ? "exacte" : "texte",
      equivalentDe: null,
      observation: null,
      remplacePar: null,
      magasin: magasin(p),
      fournisseurs: [],
    });
  }

  // La pièce demandée d'abord, puis ce qu'on peut servir tout de suite, puis le reste
  const rang = { exacte: 0, equivalent: 1, texte: 2 };
  const servi = (o: OffreVente) => ((o.magasin?.disponible ?? 0) > 0 ? 0 : 1);
  offres.sort((a, b) => rang[a.lien] - rang[b.lien] || servi(a) - servi(b) || a.reference.localeCompare(b.reference));
  return { offres: offres.slice(0, MAX_OFFRES), total: offres.length };
}
