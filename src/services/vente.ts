// Écran « Nouvelle vente » : une seule fiche par pièce, qui réunit le stock du magasin et les fournisseurs,
// et les équivalents dans les autres marques.
import type { ArticleFournisseur, Produit } from "@prisma/client";
import { db } from "@/lib/db";
import { PROVENANCES } from "@/config/statuts";
import { delaiLivraison, type Delai, type ReglageDelai } from "@/lib/delais";
import { ErreurMetier } from "@/lib/erreurs";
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
  /** exacte = la référence tapée ; choisie = déjà confirmée au magasin pour cette recherche ; equivalent = même pièce dans une autre marque ; texte = trouvée par son nom */
  lien: "exacte" | "choisie" | "equivalent" | "texte";
  dejaChoisie: boolean;
  equivalences: string[]; // « TRW GDB1330 », toutes marques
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
  fournisseurs: { code: string; reference: string; designation: string; tarifHT: number; quantite: number | null; majStock: Date | null; reglage: ReglageDelai | null; delai: Delai | null }[];
};

/** Au magasin, les pièces Technikit portent le préfixe TEC : TECPF0001 = PF0001 chez Safa. */
const PREFIXE_SAFA = "TEC";
const refsMagasin = (a: { fournisseur: string; reference: string }) =>
  a.fournisseur === "SAFA" ? [a.reference, PREFIXE_SAFA + a.reference] : [a.reference];
const refsCatalogue = (reference: string) =>
  reference.startsWith(PREFIXE_SAFA) ? [reference, reference.slice(PREFIXE_SAFA.length)] : [reference];

const equivalences = (a: { equivalences: string | null }) => (a.equivalences ?? "").split(" | ").filter(Boolean);

/** Délai habituel d'un fournisseur (null = on ne sait pas, rien n'est affiché). */
export async function reglerDelai(fournisseur: string, r: ReglageDelai | null) {
  if (fournisseur === "STOCK" || !PROVENANCES.includes(fournisseur)) throw new ErreurMetier(`Fournisseur inconnu : ${fournisseur}`);
  if (!r) {
    await db.reglageFournisseur.deleteMany({ where: { fournisseur } });
    return;
  }
  if (!Number.isInteger(r.delaiJours) || r.delaiJours < 0 || r.delaiJours > 30) throw new ErreurMetier("Délai invalide (0 à 30 jours).");
  if (r.heureLimite !== null && (!Number.isInteger(r.heureLimite) || r.heureLimite < 1 || r.heureLimite > 23)) throw new ErreurMetier("Heure limite invalide.");
  await db.reglageFournisseur.upsert({ where: { fournisseur }, create: { fournisseur, ...r }, update: r });
}

/** « C'est la bonne pièce » : relie (ou délie) une référence cherchée à une pièce connue du CRM. */
export async function confirmerPiece(recherche: string, reference: string, oui: boolean, utilisateur?: string) {
  const cle = normaliserRecherche(recherche);
  if (cle.length < 4 || !/\d/.test(cle)) throw new ErreurMetier("Cherchez par référence pour retenir la bonne pièce.");
  if (!oui) {
    await db.pieceConfirmee.deleteMany({ where: { recherche: cle, reference } });
    return;
  }
  const connue =
    (await db.articleFournisseur.findFirst({ where: { reference }, select: { id: true } })) ??
    (await db.produit.findUnique({ where: { reference }, select: { id: true } }));
  if (!connue) throw new ErreurMetier(`Pièce inconnue : ${reference}.`);
  await db.pieceConfirmee.upsert({
    where: { recherche_reference: { recherche: cle, reference } },
    create: { recherche: cle, affichage: recherche.trim().toUpperCase(), reference, utilisateur },
    update: {},
  });
}

export async function rechercherVente(q: string): Promise<{ offres: OffreVente[]; total: number }> {
  const saisie = normaliserRecherche(q);
  if (saisie.length < 2) return { offres: [], total: 0 };

  const [trouves, produits] = await Promise.all([rechercherCatalogue(q, 200), rechercherProduits(q, { limite: 200 })]);
  const correspondances = new Map(trouves.map((a) => [a.id, a.correspondance]));
  const confirmees = new Set((await db.pieceConfirmee.findMany({ where: { recherche: saisie } })).map((c) => c.reference));

  // Fiches complètes du catalogue : celles trouvées + celles qui correspondent à une pièce du magasin
  const articles = new Map<string, ArticleFournisseur>();
  const ajouter = (l: ArticleFournisseur[]) => l.forEach((a) => articles.set(a.id, a));
  ajouter(
    await db.articleFournisseur.findMany({
      where: { OR: [{ id: { in: trouves.map((a) => a.id) } }, { reference: { in: [...confirmees, ...produits.flatMap((p) => refsCatalogue(p.reference))] } }] },
    }),
  );

  // Référence exacte tapée : on ajoute les pièces qui ont une équivalence en commun avec elle
  const estExacte = (ref: string) => refsCatalogue(ref).some((r) => normaliserRecherche(r) === saisie) || normaliserRecherche(ref) === saisie;
  const exactes = [...articles.values()].filter((a) => refsMagasin(a).some((r) => normaliserRecherche(r) === saisie) || a.gencode === q.trim());
  const reperes = [...articles.values()].filter((a) => exactes.includes(a) || confirmees.has(a.reference)); // leurs équivalents sont ajoutés
  const communes = new Map<string, string>(); // id de l'article voisin → équivalence partagée
  const partagees = [...new Set(reperes.flatMap(equivalences))].slice(0, 40);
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
  const manquantes = [...confirmees, ...[...articles.values()].flatMap(refsMagasin)].filter((r) => !stock.has(r));
  if (manquantes.length) for (const p of await db.produit.findMany({ where: { reference: { in: manquantes } } })) stock.set(p.reference, p);
  const reserve = await quantitesReservees([...stock.values()].map((p) => p.id));

  const reglages = new Map<string, ReglageDelai>(
    (await db.reglageFournisseur.findMany()).map((x) => [x.fournisseur, { delaiJours: x.delaiJours, heureLimite: x.heureLimite }]),
  );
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
    const reglage = reglages.get(a.fournisseur) ?? null;
    const p = refsMagasin(a).map((r) => stock.get(r)).find(Boolean);
    if (p) utilises.add(p.id);
    const equivalentDe = correspondances.get(a.id) ?? communes.get(a.id) ?? null;
    offres.push({
      cle: `F-${a.id}`,
      marque: a.marque ?? "Sans marque",
      reference: a.reference,
      designation: a.designation,
      famille: a.famille ? a.famille.charAt(0) + a.famille.slice(1).toLowerCase() : (p?.categorie ?? null),
      lien: exactes.includes(a) ? "exacte" : confirmees.has(a.reference) ? "choisie" : equivalentDe ? "equivalent" : "texte",
      dejaChoisie: confirmees.has(a.reference),
      equivalences: equivalences(a),
      equivalentDe,
      observation: a.observation,
      remplacePar: a.remplacePar,
      magasin: p ? magasin(p) : null,
      fournisseurs: [{ code: a.fournisseur, reference: a.reference, designation: a.designation, tarifHT: a.prixAchatHT, quantite: a.quantite, majStock: a.majStock, reglage, delai: reglage && delaiLivraison(reglage) }],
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
      lien: estExacte(p.reference) || p.codeBarre === q.trim() ? "exacte" : confirmees.has(p.reference) ? "choisie" : "texte",
      dejaChoisie: confirmees.has(p.reference),
      equivalences: [],
      equivalentDe: null,
      observation: null,
      remplacePar: null,
      magasin: magasin(p),
      fournisseurs: [],
    });
  }

  // La pièce demandée d'abord, puis ce qu'on peut servir tout de suite, puis le reste
  const rang = { exacte: 0, choisie: 0, equivalent: 1, texte: 2 };
  const servi = (o: OffreVente) => ((o.magasin?.disponible ?? 0) > 0 ? 0 : 1);
  offres.sort((a, b) => rang[a.lien] - rang[b.lien] || servi(a) - servi(b) || a.reference.localeCompare(b.reference));
  return { offres: offres.slice(0, MAX_OFFRES), total: offres.length };
}
