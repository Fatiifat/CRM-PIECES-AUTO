// Recherche « sans contrainte » commune à tout le CRM :
// ni les accents, ni les majuscules, ni les espaces, tirets, points… ne bloquent une recherche.
//   « freinage » = « FRÉINAGE » · « tec pf 0009 » = « TECPF0009 » · « ef456 » = « EF-456-GH » · « 06 12 » = « 06.12.34… »
// Plusieurs mots : chacun doit être trouvé (« plaquette clio » → plaquettes ET Clio), dans n'importe quel champ.
import { Prisma } from "@prisma/client";
import { db } from "./db";

/** Au-delà, la recherche est trop large : on garde les plus récents. */
export const MAX_RESULTATS_RECHERCHE = 900;

/** « Frein-AV  Clio » → « freinavclio » : minuscules, sans accents, sans espaces ni ponctuation. */
export function normaliserRecherche(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/œ/gi, "oe")
    .replace(/æ/gi, "ae")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Mots de la saisie, normalisés (vides retirés, doublons fusionnés). */
export function motsRecherche(q: string): string[] {
  return [...new Set(q.split(/\s+/).map(normaliserRecherche).filter(Boolean))];
}

// Même normalisation côté base (SQL standard : lower + replace).
// lower() de SQLite ne traite que les lettres sans accent : les accents majuscules sont donc listés aussi.
const ACCENTS: Record<string, string> = {
  a: "àáâãäåÀÁÂÃÄÅ",
  c: "çÇ",
  e: "éèêëÉÈÊË",
  i: "íìîïÍÌÎÏ",
  n: "ñÑ",
  o: "óòôõöÓÒÔÕÖ",
  u: "úùûüÚÙÛÜ",
  y: "ýÿÝŸ",
  oe: "œŒ",
  ae: "æÆ",
};
// « | » n'est pas retiré : il sépare les champs, pour qu'un mot ne soit jamais trouvé « à cheval » sur deux champs.
const SEPARATEURS = [..." \t-._/\\'’`\"()[]{},;:#+*&!?°%=<>@~^$"];
const REMPLACEMENTS: [string, string][] = [
  ...Object.entries(ACCENTS).flatMap(([base, lettres]) => [...lettres].map((l): [string, string] => [l, base])),
  ...SEPARATEURS.map((s): [string, string] => [s, ""]),
];
const litteral = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * Expression SQL : les colonnes mises bout à bout (séparées par « | »), puis normalisées en une seule passe.
 * Table et colonnes sont des constantes du code, jamais une saisie.
 */
function champsNormalises(table: string, colonnes: string[]): Prisma.Sql {
  let expr = `lower(${colonnes.map((c) => `coalesce("${table}"."${c}", '')`).join(" || '|' || ")})`;
  for (const [de, vers] of REMPLACEMENTS) expr = `replace(${expr}, ${litteral(de)}, ${litteral(vers)})`;
  return Prisma.raw(expr);
}

export type Lien =
  | { par: string; table: string; colonnes: string[] } // la ligne pointe vers l'autre table (ex. Devis.clientId → Client)
  | { inverse: string; table: string; colonnes: string[] }; // l'autre table pointe vers la ligne (ex. Vehicule.clientId → Client)

export type CibleRecherche = { table: string; colonnes: string[]; liens?: Lien[] };

function contientMot(table: string, colonnes: string[], motif: string): Prisma.Sql {
  return Prisma.sql`${champsNormalises(table, colonnes)} LIKE ${motif}`;
}

/**
 * Identifiants des lignes où chaque mot de la saisie apparaît (champs de la table ou des tables liées).
 * null = saisie vide (pas de filtre). Les mots ne contiennent que [a-z0-9] : aucun caractère spécial de LIKE.
 */
export async function idsCorrespondants(q: string, cible: CibleRecherche): Promise<string[] | null> {
  const mots = motsRecherche(q);
  if (!mots.length) return null;
  const t = cible.table;
  const conditions = mots.map((mot) => {
    const motif = `%${mot}%`;
    const parties = [contientMot(t, cible.colonnes, motif)];
    for (const l of cible.liens ?? []) {
      const sous = contientMot(l.table, l.colonnes, motif);
      parties.push(
        "par" in l
          ? Prisma.sql`"${Prisma.raw(t)}"."${Prisma.raw(l.par)}" IN (SELECT id FROM "${Prisma.raw(l.table)}" WHERE ${sous})`
          : Prisma.sql`"${Prisma.raw(t)}"."id" IN (SELECT "${Prisma.raw(l.inverse)}" FROM "${Prisma.raw(l.table)}" WHERE ${sous})`,
      );
    }
    return Prisma.sql`(${Prisma.join(parties, " OR ")})`;
  });
  const lignes = await db.$queryRaw<{ id: string }[]>(
    Prisma.sql`SELECT "${Prisma.raw(t)}"."id" AS id FROM "${Prisma.raw(t)}" WHERE ${Prisma.join(conditions, " AND ")} ORDER BY "${Prisma.raw(t)}"."id" DESC LIMIT ${MAX_RESULTATS_RECHERCHE}`,
  );
  return lignes.map((l) => l.id);
}

/** Filtre Prisma prêt à l'emploi : {} si la saisie est vide. */
export async function filtreRecherche(q: string | undefined, cible: CibleRecherche): Promise<{ id?: { in: string[] } }> {
  const ids = await idsCorrespondants(q ?? "", cible);
  return ids ? { id: { in: ids } } : {};
}

// Les champs cherchés, par type de fiche (un seul endroit à modifier).
const CLIENT = ["nom", "entreprise", "telephone", "email", "ville"];
const VEHICULE = ["immatriculation", "vin", "marque", "modele"];
export const CIBLES = {
  produits: { table: "Produit", colonnes: ["reference", "codeBarre", "designation", "marque", "emplacement", "compatibilite", "categorie"] },
  clients: { table: "Client", colonnes: CLIENT, liens: [{ inverse: "clientId", table: "Vehicule", colonnes: VEHICULE }] },
  devis: {
    table: "Devis",
    colonnes: ["numero"],
    liens: [
      { par: "clientId", table: "Client", colonnes: CLIENT },
      { par: "vehiculeId", table: "Vehicule", colonnes: VEHICULE },
    ],
  },
  commandes: {
    table: "Commande",
    colonnes: ["numero", "referenceClient"],
    liens: [
      { par: "clientId", table: "Client", colonnes: CLIENT },
      { par: "vehiculeId", table: "Vehicule", colonnes: VEHICULE },
    ],
  },
  factures: { table: "Facture", colonnes: ["numero", "clientNom"], liens: [{ par: "clientId", table: "Client", colonnes: CLIENT }] },
  retours: { table: "Retour", colonnes: ["numero", "motif"], liens: [{ par: "clientId", table: "Client", colonnes: CLIENT }] },
  avoirs: { table: "Avoir", colonnes: ["numero", "motif"], liens: [{ par: "clientId", table: "Client", colonnes: CLIENT }] },
  journal: { table: "JournalAction", colonnes: ["reference", "detail"] },
  mouvements: {
    table: "MouvementStock",
    colonnes: ["motif"],
    liens: [{ par: "produitId", table: "Produit", colonnes: ["reference", "designation"] }],
  },
} satisfies Record<string, CibleRecherche>;
