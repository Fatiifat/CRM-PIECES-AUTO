import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { PROVENANCES } from "@/config/statuts";
import { ErreurMetier } from "@/lib/erreurs";
import { CATEGORIES } from "@/config/categories";
import { formatEuros } from "@/lib/montants";
import { tracer } from "./journal";

export type DonneesProduit = {
  reference: string;
  codeBarre?: string | null;
  designation: string;
  categorie?: string | null;
  compatibilite?: string | null;
  marque?: string | null;
  emplacement?: string | null;
  prixAchatHT: number; // centimes
  prixVenteHT: number; // centimes
  tauxTva?: number;
  seuilAlerte?: number;
};

export const TRIS = {
  reference: "Référence",
  designation: "Désignation",
  categorie: "Famille",
  emplacement: "Emplacement",
  stock: "Stock (faible d'abord)",
  prix: "Prix",
} as const;
export type Tri = keyof typeof TRIS;

/** Code scanné ou saisi : sans espaces, en majuscules. */
export function normaliserCode(code?: string | null): string | null {
  const c = code?.replace(/\s/g, "").toUpperCase();
  return c ? c : null;
}

function nettoyerProduit(d: DonneesProduit) {
  const reference = d.reference?.trim().replace(/\s+/g, " ").toUpperCase();
  const designation = d.designation?.trim();
  if (!reference) throw new ErreurMetier("La référence est obligatoire.");
  if (!designation) throw new ErreurMetier("La désignation est obligatoire.");
  if (d.prixVenteHT < 0 || d.prixAchatHT < 0) throw new ErreurMetier("Prix invalide.");
  const seuil = d.seuilAlerte ?? 0;
  if (!Number.isInteger(seuil) || seuil < 0) throw new ErreurMetier("Seuil d'alerte invalide.");
  const tauxTva = d.tauxTva ?? 20;
  if (!(tauxTva >= 0 && tauxTva <= 100)) throw new ErreurMetier("Taux de TVA invalide (entre 0 et 100).");
  const categorie = d.categorie?.trim() || null;
  if (categorie && !(CATEGORIES as readonly string[]).includes(categorie)) {
    throw new ErreurMetier(`Famille inconnue : ${categorie}.`);
  }
  return {
    reference,
    codeBarre: normaliserCode(d.codeBarre),
    designation,
    categorie,
    compatibilite: d.compatibilite?.trim() || null,
    marque: d.marque?.trim() || null,
    emplacement: d.emplacement?.trim().toUpperCase() || null,
    prixAchatHT: d.prixAchatHT,
    prixVenteHT: d.prixVenteHT,
    tauxTva,
    seuilAlerte: seuil,
  };
}

async function verifierUnicite(data: { reference: string; codeBarre: string | null }, saufId?: string) {
  const existant = await db.produit.findUnique({ where: { reference: data.reference } });
  if (existant && existant.id !== saufId) {
    throw new ErreurMetier(`La référence ${data.reference} existe déjà.`);
  }
  if (data.codeBarre) {
    const memeCode = await db.produit.findUnique({ where: { codeBarre: data.codeBarre } });
    if (memeCode && memeCode.id !== saufId) {
      throw new ErreurMetier(`Ce code-barres est déjà attribué à ${memeCode.reference}.`);
    }
  }
}

/** Crée un produit. Un stock initial éventuel passe par une entrée (tracée dans le journal). */
export async function creerProduit(d: DonneesProduit, stockInitial = 0, utilisateur?: string) {
  const data = nettoyerProduit(d);
  if (!Number.isInteger(stockInitial) || stockInitial < 0) throw new ErreurMetier("Stock initial invalide.");
  await verifierUnicite(data);
  return db.$transaction(async (tx) => {
    const p = await tx.produit.create({ data });
    if (stockInitial > 0) {
      await tx.produit.update({ where: { id: p.id }, data: { stock: stockInitial } });
      await tx.mouvementStock.create({
        data: {
          produitId: p.id,
          type: "ENTREE",
          quantite: stockInitial,
          stockApres: stockInitial,
          motif: "Stock initial",
          utilisateur,
        },
      });
    }
    return p;
  });
}

/** Modifie la fiche produit. Le stock ne se modifie PAS ici (entrée ou inventaire uniquement). */
export async function modifierProduit(id: string, d: DonneesProduit, utilisateur?: string) {
  const data = nettoyerProduit(d);
  await verifierUnicite(data, id);
  return db.$transaction(async (tx) => {
    const avant = await tx.produit.findUnique({ where: { id } });
    if (!avant) throw new ErreurMetier("Produit introuvable.");
    const changements = [
      ...(avant.prixVenteHT !== data.prixVenteHT ? [`Vente ${formatEuros(avant.prixVenteHT)} → ${formatEuros(data.prixVenteHT)} HT`] : []),
      ...(avant.prixAchatHT !== data.prixAchatHT ? [`Achat ${formatEuros(avant.prixAchatHT)} → ${formatEuros(data.prixAchatHT)} HT`] : []),
      ...(avant.tauxTva !== data.tauxTva ? [`TVA ${avant.tauxTva} → ${data.tauxTva} %`] : []),
    ];
    if (changements.length) {
      await tracer(tx, { utilisateur, action: "PRODUIT_PRIX", reference: data.reference, detail: changements.join(" · ") });
    }
    return tx.produit.update({ where: { id }, data });
  });
}

/** Scan douchette ou saisie exacte : cherche par code-barres, puis par référence. */
export async function trouverParCode(code: string) {
  const c = normaliserCode(code);
  if (!c) return null;
  // Une référence peut contenir des espaces (« AB 123 ») : on essaie d'abord la saisie telle quelle.
  const saisie = code.trim().replace(/\s+/g, " ").toUpperCase();
  return (
    (await db.produit.findUnique({ where: { codeBarre: c } })) ??
    (await db.produit.findUnique({ where: { reference: saisie } })) ??
    (await db.produit.findUnique({ where: { reference: c } }))
  );
}

function ordre(tri?: string): Prisma.ProduitOrderByWithRelationInput[] {
  switch (tri) {
    case "designation":
      return [{ designation: "asc" }];
    case "categorie":
      return [{ categorie: "asc" }, { designation: "asc" }];
    case "emplacement":
      return [{ emplacement: "asc" }, { reference: "asc" }];
    case "stock":
      return [{ stock: "asc" }, { reference: "asc" }];
    case "prix":
      return [{ prixVenteHT: "asc" }];
    default:
      return [{ reference: "asc" }];
  }
}

/** Recherche rapide : référence, code-barres, désignation, marque, emplacement, véhicule compatible. */
export async function rechercherProduits(
  q = "",
  options: { alerte?: boolean; categorie?: string; tri?: string; limite?: number } = {},
) {
  const t = q.trim();
  return db.produit.findMany({
    where: {
      ...(t
        ? {
            OR: [
              { reference: { contains: t.toUpperCase() } },
              { codeBarre: { contains: normaliserCode(t) ?? t } },
              { designation: { contains: t } },
              { marque: { contains: t } },
              { emplacement: { contains: t.toUpperCase() } },
              { compatibilite: { contains: t } },
              { categorie: { contains: t } },
            ],
          }
        : {}),
      ...(options.categorie ? { categorie: options.categorie === "AUCUNE" ? null : options.categorie } : {}),
      ...(options.alerte ? { stock: { lte: db.produit.fields.seuilAlerte } } : {}),
    },
    orderBy: ordre(options.tri),
    take: options.limite ?? 200,
  });
}

/** Nombre de produits par famille (menu latéral de la liste des produits). */
export async function compterParCategorie() {
  const groupes = await db.produit.groupBy({ by: ["categorie"], _count: { _all: true } });
  const parCategorie = new Map(groupes.map((g) => [g.categorie, g._count._all]));
  return {
    total: groupes.reduce((s, g) => s + g._count._all, 0),
    sansCategorie: parCategorie.get(null) ?? 0,
    categories: CATEGORIES.map((c) => ({ nom: c, nombre: parCategorie.get(c) ?? 0 })),
  };
}

export async function ficheProduit(id: string) {
  return db.produit.findUnique({
    where: { id },
    include: { mouvements: { orderBy: { date: "desc" }, take: 100 }, prixFournisseurs: true },
  });
}

// ---------- Prix fournisseurs ----------

/** Enregistre le prix d'achat HT (centimes) chez chaque fournisseur ; null = prix retiré. */
export async function enregistrerPrixFournisseurs(produitId: string, prix: Record<string, number | null>) {
  const codes = PROVENANCES.filter((c) => c !== "STOCK");
  const operations = Object.entries(prix).map(([fournisseur, prixAchatHT]) => {
    if (!codes.includes(fournisseur)) throw new ErreurMetier(`Fournisseur inconnu : ${fournisseur}`);
    if (prixAchatHT == null) return db.prixFournisseur.deleteMany({ where: { produitId, fournisseur } });
    if (!Number.isInteger(prixAchatHT) || prixAchatHT < 0) throw new ErreurMetier("Prix fournisseur invalide.");
    return db.prixFournisseur.upsert({
      where: { produitId_fournisseur: { produitId, fournisseur } },
      create: { produitId, fournisseur, prixAchatHT },
      update: { prixAchatHT },
    });
  });
  await db.$transaction(operations);
}

/** { produitId: { SAFA: 3250, NPS: 3100, … } } pour afficher les prix dans le devis. */
export async function prixFournisseursPar(produitIds: string[]) {
  const lignes = await db.prixFournisseur.findMany({ where: { produitId: { in: produitIds } } });
  const res: Record<string, Record<string, number>> = {};
  for (const l of lignes) (res[l.produitId] ??= {})[l.fournisseur] = l.prixAchatHT;
  return res;
}
