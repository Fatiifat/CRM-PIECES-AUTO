// Catalogues fournisseurs (ex. Safa, marque Technikit) : lecture du fichier tarif, import, recherche.
// Le prix du fichier est le prix d'achat ; le prix client se calcule dans le devis avec la marge.
import { db } from "@/lib/db";
import { ErreurMetier } from "@/lib/erreurs";
import { motsRecherche, normaliserRecherche } from "@/lib/recherche";
import { PROVENANCES } from "@/config/statuts";

/** Feuille telle que l'écrit scripts/lire-xlsx.ps1 : lignes numérotées, cellules par lettre de colonne. */
export type FeuilleExcel = { feuille: string; lignes: { n: number; c: Record<string, string> }[] };

export type ArticleCatalogue = {
  reference: string;
  marque: string | null;
  designation: string;
  famille: string | null;
  gencode: string | null;
  prixAchatHT: number; // centimes
  equivalences: string[]; // « TRW GDB1330 »
  vehicules: string | null;
  observation: string | null;
  remplacePar: string | null;
};

const enTete = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
const propre = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** Colonnes qui ne sont pas des équivalences d'autres marques. */
const COLONNES_FIXES = new Set(["REF", "LIBELLE", "GENCODE", "TARIF", "CR", "OBS", "REMPLACE PAR", "POIDS", "POSITION", "G/D", "FAMILLES", "FAMILLE"]);
const VEHICULES = /^PRINCIPALES AFFE/;

/** Ligne d'en-tête : la première qui contient une cellule « REF ». */
function ligneEnTete(f: FeuilleExcel) {
  return f.lignes.find((l) => Object.values(l.c).some((v) => enTete(v) === "REF"));
}

/** Ordre des colonnes Excel : A < B < … < Z < AA. */
const rangColonne = (lettres: string) => [...lettres].reduce((s, ch) => s * 26 + ch.charCodeAt(0) - 64, 0);

/**
 * Fichier tarif Technikit (Safa) : une feuille « RECAP » (toutes les pièces : famille, réf., libellé, code-barres,
 * tarif, observation, remplacement) et une feuille par famille avec les équivalences des autres marques.
 */
export function lireCatalogueTechnikit(feuilles: FeuilleExcel[]): { articles: ArticleCatalogue[]; alertes: string[] } {
  const alertes: string[] = [];
  const recap = feuilles.find((f) => enTete(f.feuille) === "RECAP");
  if (!recap) throw new ErreurMetier("Feuille « RECAP » introuvable dans le fichier.");
  const tete = ligneEnTete(recap);
  if (!tete) throw new ErreurMetier("En-tête (colonne « REF ») introuvable dans la feuille RECAP.");
  const col = (nom: string) => Object.entries(tete.c).find(([, v]) => enTete(v) === nom)?.[0];
  const c = { famille: col("FAMILLES") ?? col("FAMILLE"), ref: col("REF"), libelle: col("LIBELLE"), gencode: col("GENCODE"), tarif: col("TARIF"), obs: col("OBS"), remplace: col("REMPLACE PAR") };
  if (!c.ref || !c.libelle || !c.tarif) throw new ErreurMetier("Colonnes REF, LIBELLE ou TARIF introuvables dans la feuille RECAP.");

  const articles = new Map<string, ArticleCatalogue>();
  for (const l of recap.lignes.filter((x) => x.n > tete.n)) {
    const reference = propre(l.c[c.ref]).toUpperCase();
    if (!reference) continue;
    if (articles.has(reference)) continue; // même pièce listée dans deux familles : la première suffit
    const tarif = Number(propre(l.c[c.tarif]).replace(",", "."));
    if (!Number.isFinite(tarif) || tarif <= 0) {
      alertes.push(`${reference} : tarif absent ou invalide, pièce ignorée.`);
      continue;
    }
    articles.set(reference, {
      reference,
      marque: "Technikit",
      designation: propre(l.c[c.libelle]) || reference,
      famille: c.famille ? propre(l.c[c.famille]) || null : null,
      gencode: c.gencode ? propre(l.c[c.gencode]) || null : null,
      prixAchatHT: Math.round(tarif * 100),
      equivalences: [],
      vehicules: null,
      observation: c.obs ? propre(l.c[c.obs]) || null : null,
      remplacePar: c.remplace ? propre(l.c[c.remplace]).toUpperCase() || null : null,
    });
  }

  // Feuilles par famille : équivalences (une colonne par marque) et véhicules. Une feuille peut contenir
  // plusieurs tableaux côte à côte (chacun commence par sa colonne « REF »).
  for (const f of feuilles) {
    if (f === recap) continue;
    const t = ligneEnTete(f);
    if (!t) continue;
    const colonnes = Object.entries(t.c).sort((a, b) => rangColonne(a[0]) - rangColonne(b[0]));
    const debuts = colonnes.filter(([, v]) => enTete(v) === "REF").map(([lettre]) => rangColonne(lettre));
    for (const [i, debut] of debuts.entries()) {
      const fin = debuts[i + 1] ?? Infinity;
      const bloc = colonnes.filter(([lettre]) => rangColonne(lettre) >= debut && rangColonne(lettre) < fin);
      const colRef = bloc.find(([, v]) => enTete(v) === "REF")![0];
      for (const l of f.lignes.filter((x) => x.n > t.n)) {
        const a = articles.get(propre(l.c[colRef]).toUpperCase());
        if (!a) continue;
        for (const [lettre, titre] of bloc) {
          const nom = enTete(titre);
          const valeur = propre(l.c[lettre]);
          if (!valeur || COLONNES_FIXES.has(nom)) continue;
          if (VEHICULES.test(nom)) a.vehicules ??= valeur;
          else {
            const marque = propre(titre).replace(/^equiv\s+/i, "");
            const eq = `${marque} ${valeur}`;
            if (!a.equivalences.includes(eq)) a.equivalences.push(eq);
          }
        }
      }
    }
  }
  return { articles: [...articles.values()], alertes };
}

function texteRecherche(a: ArticleCatalogue): string {
  // Chaque champ normalisé, séparés par « | » : un mot n'est jamais trouvé à cheval sur deux champs
  return [a.reference, a.gencode, a.designation, a.marque, a.famille, a.vehicules, a.remplacePar, ...a.equivalences]
    .filter(Boolean)
    .map((x) => normaliserRecherche(x!))
    .join("|");
}

/**
 * Remplace tout le catalogue d'un fournisseur par celui du fichier (pièces retirées du fichier = supprimées).
 * La quantité en stock chez le fournisseur (fichier SFTP) est conservée pour les pièces toujours présentes.
 */
export async function importerCatalogue(fournisseur: string, articles: ArticleCatalogue[], date = new Date()) {
  if (fournisseur === "STOCK" || !PROVENANCES.includes(fournisseur)) throw new ErreurMetier(`Fournisseur inconnu : ${fournisseur}`);
  if (!articles.length) throw new ErreurMetier("Aucune pièce dans le fichier : catalogue non modifié.");
  const stocks = new Map(
    (await db.articleFournisseur.findMany({ where: { fournisseur, quantite: { not: null } }, select: { reference: true, quantite: true, majStock: true } })).map(
      (s) => [s.reference, s],
    ),
  );
  const avant = await db.articleFournisseur.count({ where: { fournisseur } });
  await db.$transaction([
    db.articleFournisseur.deleteMany({ where: { fournisseur } }),
    db.articleFournisseur.createMany({
      data: articles.map((a) => ({
        fournisseur,
        reference: a.reference,
        marque: a.marque,
        designation: a.designation,
        famille: a.famille,
        gencode: a.gencode,
        prixAchatHT: a.prixAchatHT,
        equivalences: a.equivalences.join(" | ") || null,
        vehicules: a.vehicules,
        observation: a.observation,
        remplacePar: a.remplacePar,
        quantite: stocks.get(a.reference)?.quantite ?? null,
        majStock: stocks.get(a.reference)?.majStock ?? null,
        majTarif: date,
        texteRecherche: texteRecherche(a),
      })),
    }),
  ]);
  return { avant, apres: articles.length };
}

export type ResultatCatalogue = {
  id: string;
  fournisseur: string;
  reference: string;
  marque: string | null;
  designation: string;
  famille: string | null;
  gencode: string | null;
  prixAchatHT: number;
  vehicules: string | null;
  observation: string | null;
  remplacePar: string | null;
  quantite: number | null;
  majStock: Date | null;
  correspondance: string | null; // équivalence qui a fait trouver la pièce (« TRW GDB1330 »)
};

/**
 * Pièces des catalogues fournisseurs : référence, code-barres, libellé, véhicule ou référence d'une autre marque.
 * Même règle que le reste du CRM : ni accents, ni majuscules, ni tirets ou espaces ne bloquent.
 */
export async function rechercherCatalogue(q: string, limite = 8): Promise<ResultatCatalogue[]> {
  const mots = motsRecherche(q);
  if (!mots.length || mots.join("").length < 2) return [];
  const lignes = await db.articleFournisseur.findMany({
    where: { AND: mots.map((m) => ({ texteRecherche: { contains: m } })) },
    take: 200,
  });
  const exact = normaliserRecherche(q);
  const rang = (a: (typeof lignes)[number]) =>
    normaliserRecherche(a.reference) === exact || a.gencode === q.trim() ? 0 : normaliserRecherche(a.reference).startsWith(exact) ? 1 : 2;
  return lignes
    .sort((a, b) => rang(a) - rang(b) || a.reference.localeCompare(b.reference))
    .slice(0, limite)
    .map((a) => {
      const dansLaPiece = [a.reference, a.gencode, a.designation].some((x) => x && mots.every((m) => normaliserRecherche(x).includes(m)));
      const correspondance = dansLaPiece
        ? null
        : ((a.equivalences ?? "").split(" | ").find((e) => mots.some((m) => normaliserRecherche(e).includes(m))) ?? null);
      return {
        id: a.id,
        fournisseur: a.fournisseur,
        reference: a.reference,
        marque: a.marque,
        designation: a.designation,
        famille: a.famille,
        gencode: a.gencode,
        prixAchatHT: a.prixAchatHT,
        vehicules: a.vehicules,
        observation: a.observation,
        remplacePar: a.remplacePar,
        quantite: a.quantite,
        majStock: a.majStock,
        correspondance,
      };
    });
}
