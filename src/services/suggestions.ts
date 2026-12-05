// Suggestions des champs de recherche : dès 2 caractères, ou les plus récents (bouton ▾).
import type { Prisma } from "@prisma/client";
import { libelleStatut } from "@/config/statuts";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { formatEuros } from "@/lib/montants";
import { CIBLES, filtreRecherche } from "@/lib/recherche";
import { rechercherClients } from "./clients";
import { ACTIONS, type Action } from "./journal";
import { rechercherProduits } from "./produits";

export const TYPES_SUGGESTION = ["factures", "devis", "commandes", "clients", "produits", "retours", "avoirs", "journal"] as const;
export type TypeSuggestion = (typeof TYPES_SUGGESTION)[number];

export type Suggestion = { id: string; titre: string; detail: string; valeur: string };

export const NB_SUGGESTIONS = 8;
export const MIN_CARACTERES = 2;

export async function suggestions(type: TypeSuggestion, saisie: string, take = NB_SUGGESTIONS): Promise<Suggestion[]> {
  const q = saisie.trim();
  const recents = q.length === 0;
  if (!recents && q.length < MIN_CARACTERES) return [];

  switch (type) {
    case "factures": {
      const where: Prisma.FactureWhereInput = recents ? {} : await filtreRecherche(q, CIBLES.factures);
      const l = await db.facture.findMany({ where, orderBy: { dateEmission: "desc" }, take });
      return l.map((f) => ({
        id: f.id,
        titre: f.numero,
        detail: `${f.clientNom} · ${formatEuros(f.totalTTC)} · ${formatDate(f.dateEmission)} · ${libelleStatut("paiement", f.statutPaiement)}`,
        valeur: f.numero,
      }));
    }
    case "devis": {
      const where: Prisma.DevisWhereInput = recents ? {} : await filtreRecherche(q, CIBLES.devis);
      const l = await db.devis.findMany({ where, include: { client: true }, orderBy: { createdAt: "desc" }, take });
      return l.map((d) => ({
        id: d.id,
        titre: d.numero,
        detail: `${d.client.nom} · ${formatEuros(d.totalTTC)} · ${formatDate(d.createdAt)} · ${libelleStatut("devis", d.statut)}`,
        valeur: d.numero,
      }));
    }
    case "commandes": {
      const where: Prisma.CommandeWhereInput = recents ? {} : await filtreRecherche(q, CIBLES.commandes);
      const l = await db.commande.findMany({ where, include: { client: true }, orderBy: { createdAt: "desc" }, take });
      return l.map((c) => ({
        id: c.id,
        titre: c.numero,
        detail: `${c.client.nom}${c.referenceClient ? ` · réf. ${c.referenceClient}` : ""} · ${formatEuros(c.totalTTC)} · ${libelleStatut("commande", c.statut)}`,
        valeur: c.numero,
      }));
    }
    case "clients": {
      const l = recents
        ? await db.client.findMany({ include: { vehicules: true }, orderBy: { updatedAt: "desc" }, take })
        : await rechercherClients(q, take);
      return l.map((c) => ({
        id: c.id,
        titre: c.entreprise ? `${c.nom} (${c.entreprise})` : c.nom,
        detail: [c.telephone, ...c.vehicules.map((v) => `${v.marque} ${v.modele} ${v.immatriculation ?? ""}`.trim())].filter(Boolean).join(" · "),
        valeur: c.nom,
      }));
    }
    case "produits": {
      const l = recents
        ? await db.produit.findMany({ orderBy: { updatedAt: "desc" }, take })
        : await rechercherProduits(q, { limite: take });
      return l.map((p) => ({
        id: p.id,
        titre: `${p.reference} — ${p.designation}`,
        detail: [p.categorie, `stock ${p.stock}`, p.emplacement && `empl. ${p.emplacement}`, `${formatEuros(p.prixVenteHT)} HT`]
          .filter(Boolean)
          .join(" · "),
        valeur: p.reference,
      }));
    }
    case "retours": {
      const where: Prisma.RetourWhereInput = recents ? {} : await filtreRecherche(q, CIBLES.retours);
      const l = await db.retour.findMany({ where, include: { client: true }, orderBy: { createdAt: "desc" }, take });
      return l.map((r) => ({
        id: r.id,
        titre: r.numero,
        detail: `${r.client.nom} · ${libelleStatut("retour", r.statut)} · ${r.motif}`,
        valeur: r.numero,
      }));
    }
    case "avoirs": {
      const where: Prisma.AvoirWhereInput = recents ? {} : await filtreRecherche(q, CIBLES.avoirs);
      const l = await db.avoir.findMany({ where, include: { client: true }, orderBy: { createdAt: "desc" }, take });
      return l.map((a) => ({
        id: a.id,
        titre: a.numero,
        detail: `${a.client.nom} · ${formatEuros(a.montantTTC)} · ${libelleStatut("avoir", a.statut)}`,
        valeur: a.numero,
      }));
    }
    case "journal": {
      const where: Prisma.JournalActionWhereInput = recents ? {} : await filtreRecherche(q, CIBLES.journal);
      const l = await db.journalAction.findMany({ where, orderBy: { date: "desc" }, take: take * 3 });
      const vus = new Set<string>();
      return l
        .filter((e) => !vus.has(e.reference) && vus.add(e.reference))
        .slice(0, take)
        .map((e) => ({
          id: e.id,
          titre: e.reference,
          detail: `${ACTIONS[e.action as Action] ?? e.action} · ${e.utilisateur} · ${formatDate(e.date)}`,
          valeur: e.reference,
        }));
    }
  }
}

// ---------- Recherche du haut : tout le CRM, puis les API connectées

export type Resultat = { type: string; titre: string; detail: string; href?: string };

/**
 * Une API connectée (catalogue fournisseur, site e-commerce…) ajoute ses résultats à la recherche du haut :
 * il suffit d'ajouter sa source à SOURCES_EXTERNES. Une source lente ou en panne n'empêche pas les autres de répondre.
 */
export type SourceExterne = { nom: string; chercher: (q: string, signal: AbortSignal) => Promise<Resultat[]> };
export const SOURCES_EXTERNES: SourceExterne[] = [];
export const DELAI_SOURCE_MS = 2500;

const DOCUMENTS: { type: Exclude<TypeSuggestion, "produits" | "journal">; libelle: string; lien: string }[] = [
  { type: "clients", libelle: "Client", lien: "/clients/" },
  { type: "commandes", libelle: "Commande", lien: "/commandes/" },
  { type: "devis", libelle: "Devis", lien: "/devis/" },
  { type: "factures", libelle: "Facture", lien: "/factures/" },
  { type: "avoirs", libelle: "Avoir", lien: "/avoirs?q=" },
  { type: "retours", libelle: "Retour", lien: "/retours/" },
];

/** Clients et documents du CRM (les pièces sont ajoutées par l'appelant, avec leur stock disponible). */
export async function rechercherDocuments(q: string, parType = 5): Promise<Resultat[]> {
  const listes = await Promise.all(DOCUMENTS.map((d) => suggestions(d.type, q, parType)));
  return DOCUMENTS.flatMap((d, i) =>
    listes[i].map((s) => ({ type: d.libelle, titre: s.titre, detail: s.detail, href: d.lien + encodeURIComponent(d.type === "avoirs" ? s.valeur : s.id) })),
  );
}

// Mémoire courte des réponses des API : la même recherche refaite (ou en revenant en arrière) répond tout de suite.
const DUREE_CACHE_MS = 5 * 60_000;
const cacheSources = new Map<string, { expire: number; resultats: Resultat[] }>();

/** Résultats des API connectées, chacune limitée à DELAI_SOURCE_MS, gardés 5 min en mémoire. */
export async function rechercherSources(q: string, sources = SOURCES_EXTERNES, delai = DELAI_SOURCE_MS): Promise<Resultat[]> {
  const cle = q.trim().toLowerCase();
  const enCache = sources === SOURCES_EXTERNES ? cacheSources.get(cle) : undefined;
  if (enCache && enCache.expire > Date.now()) return enCache.resultats;
  const { resultats, complet } = await interrogerSources(q, sources, delai);
  if (sources === SOURCES_EXTERNES && complet) {
    if (cacheSources.size > 500) cacheSources.clear();
    cacheSources.set(cle, { expire: Date.now() + DUREE_CACHE_MS, resultats });
  }
  return resultats;
}

async function interrogerSources(q: string, sources: SourceExterne[], delai: number) {
  const reponses = await Promise.allSettled(
    sources.map(async (s) => {
      const ctrl = new AbortController();
      const minuteur = setTimeout(() => ctrl.abort(), delai);
      try {
        return await Promise.race([
          s.chercher(q, ctrl.signal),
          new Promise<never>((_, refus) => ctrl.signal.addEventListener("abort", () => refus(new Error("délai dépassé")))),
        ]);
      } finally {
        clearTimeout(minuteur);
      }
    }),
  );
  const resultats = reponses.flatMap((r, i) => {
    if (r.status === "fulfilled") return r.value.slice(0, NB_SUGGESTIONS).map((x) => ({ ...x, type: x.type || sources[i].nom }));
    console.error(`Recherche ${sources[i].nom} :`, r.reason);
    return [];
  });
  return { resultats, complet: reponses.every((r) => r.status === "fulfilled") };
}
