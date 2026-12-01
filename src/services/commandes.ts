// Commandes : création (manuelle, API, e-commerce), statuts, doublons, alertes, livraison.
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ErreurMetier } from "@/lib/erreurs";
import { calculerTotaux } from "@/lib/montants";
import { ajouterJours } from "@/lib/format";
import { libelleStatut, provenanceValide } from "@/config/statuts";
import { designationSansReference } from "@/lib/impression";
import { tracer } from "./journal";
import { appliquerMarge } from "./marges";
import { prochainNumero } from "./numerotation";
import { trouverParCode } from "./produits";
import { appliquerTransition } from "./devis";
import { disponible, quantitesReservees } from "./reservations";

type Tx = Prisma.TransactionClient;

export const STATUTS_COMMANDE = [
  "NOUVELLE",
  "EN_PREPARATION",
  "PRETE",
  "EN_LIVRAISON",
  "LIVREE",
  "RETIREE",
  "ECHEC_LIVRAISON",
  "ANNULEE",
] as const;
export type StatutCommande = (typeof STATUTS_COMMANDE)[number];

export const SOURCES_COMMANDE = ["MANUELLE", "API", "ECOMMERCE"] as const;

/** Transitions manuelles autorisées (la livraison a ses propres actions). */
export const TRANSITIONS_COMMANDE: Record<StatutCommande, StatutCommande[]> = {
  NOUVELLE: ["EN_PREPARATION", "ANNULEE"],
  EN_PREPARATION: ["PRETE", "ANNULEE"],
  PRETE: ["RETIREE", "EN_LIVRAISON", "ANNULEE"],
  EN_LIVRAISON: ["LIVREE", "ECHEC_LIVRAISON"],
  ECHEC_LIVRAISON: ["EN_LIVRAISON", "ANNULEE"],
  LIVREE: [],
  RETIREE: [],
  ANNULEE: [],
};

/** Statuts où la commande est terminée (plus d'alerte de stock, plus de transition). */
export const STATUTS_TERMINES: StatutCommande[] = ["LIVREE", "RETIREE", "ANNULEE"];

/** Fenêtre de détection des doublons. */
export const JOURS_DOUBLON = 30;

// ---------- Création ----------

export type LigneCommandeSaisie = {
  produitId?: string | null;
  reference?: string; // utilisé si produitId absent (commande API / e-commerce)
  designation?: string;
  quantite: number;
  prixUnitaireHT?: number; // centimes ; par défaut le prix de vente du produit
  prixAchatHT?: number | null; // centimes ; obligatoire avec un coefficient
  coefficient?: number | null; // marge commerciale : fixe le prix de vente
  remisePct?: number;
  tauxTva?: number;
  provenance?: string; // "STOCK" (défaut) ou code fournisseur
};

async function preparerLignes(tx: Tx, lignes: LigneCommandeSaisie[]) {
  if (!lignes.length) throw new ErreurMetier("La commande doit contenir au moins un article.");
  const ids = lignes.map((l) => l.produitId).filter((x): x is string => !!x);
  const produits = await tx.produit.findMany({ where: { id: { in: ids } } });
  return lignes.map((l) => {
    const p = l.produitId ? produits.find((x) => x.id === l.produitId) : undefined;
    if (l.produitId && !p) throw new ErreurMetier("Article introuvable.");
    const reference = (p?.reference ?? l.reference ?? "").trim().toUpperCase();
    if (!reference) throw new ErreurMetier("Chaque ligne doit avoir une référence.");
    if (!Number.isInteger(l.quantite) || l.quantite <= 0) throw new ErreurMetier(`Quantité invalide pour ${reference}.`);
    const marge = appliquerMarge(reference, l, p?.prixVenteHT ?? 0);
    const remisePct = l.remisePct ?? 0;
    if (remisePct < 0 || remisePct > 100) throw new ErreurMetier(`Remise invalide pour ${reference}.`);
    return {
      produitId: p?.id ?? null,
      reference,
      designation: p?.designation ?? l.designation?.trim() ?? reference,
      quantite: l.quantite,
      ...marge,
      remisePct,
      tauxTva: p?.tauxTva ?? l.tauxTva ?? 20,
      provenance: (() => {
        try {
          return provenanceValide(l.provenance);
        } catch {
          throw new ErreurMetier(`Provenance inconnue pour ${reference}.`);
        }
      })(),
    };
  });
}

/** Empreinte des lignes (référence × quantité, triées) pour comparer deux commandes. */
export function signatureLignes(lignes: { reference: string; quantite: number }[]): string {
  const parRef = new Map<string, number>();
  for (const l of lignes) parRef.set(l.reference.toUpperCase(), (parRef.get(l.reference.toUpperCase()) ?? 0) + l.quantite);
  return [...parRef.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([r, q]) => `${r}×${q}`)
    .join("|");
}

/**
 * Doublon : même client et mêmes lignes qu'une commande non annulée des 30 derniers jours.
 * Ne bloque jamais la saisie : on mémorise seulement la commande d'origine (alerte « Dupliqué de… »).
 */
export async function chercherDoublon(
  tx: Tx,
  p: { clientId: string; lignes: { reference: string; quantite: number }[]; date: Date; exclureId?: string },
) {
  const recentes = await tx.commande.findMany({
    where: {
      clientId: p.clientId,
      statut: { not: "ANNULEE" },
      createdAt: { gte: ajouterJours(p.date, -JOURS_DOUBLON) },
      ...(p.exclureId ? { id: { not: p.exclureId } } : {}),
    },
    include: { lignes: { select: { reference: true, quantite: true } } },
    orderBy: { createdAt: "desc" },
  });
  const sig = signatureLignes(p.lignes);
  return recentes.find((c) => signatureLignes(c.lignes) === sig) ?? null;
}

type NouvelleCommande = {
  clientId: string;
  vehiculeId?: string | null;
  source?: string;
  referenceClient?: string | null;
  modeRemise?: string;
  adresseLivraison?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
  lignes: LigneCommandeSaisie[];
  utilisateur?: string;
  date?: Date;
  dupliqueDeId?: string | null;
  devisId?: string | null; // commande issue d'un devis
};

export async function creerCommande(p: NouvelleCommande) {
  return db.$transaction((tx) => creerCommandeTx(tx, p));
}

async function creerCommandeTx(tx: Tx, p: NouvelleCommande) {
  const date = p.date ?? new Date();
  const source = p.source ?? "MANUELLE";
  if (!(SOURCES_COMMANDE as readonly string[]).includes(source)) throw new ErreurMetier("Source de commande inconnue.");
  const modeRemise = p.modeRemise === "LIVRAISON" ? "LIVRAISON" : "RETRAIT";
  {
    const client = await tx.client.findUnique({ where: { id: p.clientId } });
    if (!client) throw new ErreurMetier("Client introuvable.");
    const lignes = await preparerLignes(tx, p.lignes);
    const doublon = p.dupliqueDeId ? { id: p.dupliqueDeId } : await chercherDoublon(tx, { clientId: client.id, lignes, date });
    const adresseClient = [client.adresse, [client.codePostal, client.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    const numero = await prochainNumero(tx, "COMMANDE", date);
    return tx.commande.create({
      data: {
        numero,
        source,
        referenceClient: p.referenceClient?.trim() || null,
        clientId: client.id,
        vehiculeId: p.vehiculeId || null,
        creePar: p.utilisateur,
        modeRemise,
        adresseLivraison: modeRemise === "LIVRAISON" ? p.adresseLivraison?.trim() || adresseClient || null : null,
        latitude: p.latitude ?? null,
        longitude: p.longitude ?? null,
        notes: p.notes?.trim() || null,
        dupliqueDeId: doublon?.id ?? null,
        devisId: p.devisId ?? null,
        ...calculerTotaux(lignes),
        createdAt: date,
        lignes: { create: lignes },
      },
    });
  }
}

/**
 * Bouton « Passer en commande » d'un devis : crée la commande avec les mêmes lignes
 * (prix, remises, provenance) et passe le devis au statut COMMANDE (tracé dans l'historique).
 */
export async function passerEnCommande(devisId: string, opts: { utilisateur?: string; date?: Date } = {}) {
  const date = opts.date ?? new Date();
  return db.$transaction(async (tx) => {
    const d = await tx.devis.findUnique({ where: { id: devisId }, include: { lignes: true, commande: true, facture: true } });
    if (!d) throw new ErreurMetier("Devis introuvable.");
    if (d.commande) throw new ErreurMetier(`Ce devis est déjà passé en commande (${d.commande.numero}).`);
    if (d.facture) throw new ErreurMetier(`Ce devis est déjà facturé (${d.facture.numero}).`);
    const cmd = await creerCommandeTx(tx, {
      clientId: d.clientId,
      vehiculeId: d.vehiculeId,
      devisId: d.id,
      notes: `Issue du devis ${d.numero}`,
      utilisateur: opts.utilisateur,
      date,
      lignes: d.lignes.map((l) => ({
        produitId: l.produitId,
        reference: l.reference,
        designation: l.designation,
        quantite: l.quantite,
        prixAchatHT: l.prixAchatHT,
        coefficient: l.coefficient,
        prixUnitaireHT: l.prixUnitaireHT,
        remisePct: l.remisePct,
        tauxTva: l.tauxTva,
        provenance: l.provenance,
      })),
    });
    await appliquerTransition(tx, d.id, "COMMANDE", { utilisateur: opts.utilisateur, commentaire: `Commande ${cmd.numero}`, date });
    return cmd;
  });
}

/** Copie une commande (mêmes client, lignes et mode) : la copie porte l'alerte « Dupliqué de … ». */
export async function dupliquerCommande(id: string, utilisateur?: string) {
  const c = await db.commande.findUnique({ where: { id }, include: { lignes: true } });
  if (!c) throw new ErreurMetier("Commande introuvable.");
  return creerCommande({
    clientId: c.clientId,
    vehiculeId: c.vehiculeId,
    source: "MANUELLE",
    modeRemise: c.modeRemise,
    adresseLivraison: c.adresseLivraison,
    latitude: c.latitude,
    longitude: c.longitude,
    lignes: c.lignes.map((l) => ({ ...l, produitId: l.produitId })),
    utilisateur,
    dupliqueDeId: c.id,
  });
}

/** Relie une ligne « référence inconnue » à un article du catalogue (référence ou code-barres). */
export async function relierLigne(ligneId: string, code: string) {
  const produit = await trouverParCode(code);
  if (!produit) throw new ErreurMetier(`Aucun article pour « ${code} ». Créez-le d'abord.`);
  return db.$transaction(async (tx) => {
    const ligne = await tx.ligneCommande.update({
      where: { id: ligneId },
      data: { produitId: produit.id, reference: produit.reference, designation: produit.designation, tauxTva: produit.tauxTva },
    });
    const lignes = await tx.ligneCommande.findMany({ where: { commandeId: ligne.commandeId } });
    await tx.commande.update({ where: { id: ligne.commandeId }, data: calculerTotaux(lignes) });
    return ligne;
  });
}

// ---------- Statuts ----------

/** Commande annulée : le devis d'origine retrouve son statut précédent (tracé) et peut être repassé en commande. */
async function libererDevis(tx: Tx, devisId: string, numero: string, date: Date) {
  const devis = await tx.devis.findUnique({
    where: { id: devisId },
    include: { historique: { where: { nouveau: "COMMANDE" }, orderBy: { date: "desc" }, take: 1 } },
  });
  if (devis?.statut !== "COMMANDE") return;
  const statut = devis.historique[0]?.ancien ?? "ACCEPTE";
  await tx.historiqueStatut.create({
    data: { devisId, ancien: "COMMANDE", nouveau: statut, commentaire: `Commande ${numero} annulée`, utilisateur: "Système", date },
  });
  await tx.devis.update({ where: { id: devisId }, data: { statut } });
}

/** Une commande facturée ne s'annule qu'une fois toutes ses pièces revenues et sa facture entièrement créditée. */
function annulableApresFacture(f: {
  totalTTC: number;
  lignes: { quantite: number }[];
  avoirs: { montantTTC: number }[];
  retours: { statut: string; lignes: { quantite: number }[] }[];
}) {
  const total = (l: { quantite: number }[]) => l.reduce((s, x) => s + x.quantite, 0);
  const rendu = f.retours.filter((r) => r.statut === "RECU").reduce((s, r) => s + total(r.lignes), 0);
  return rendu >= total(f.lignes) && f.avoirs.reduce((s, a) => s + a.montantTTC, 0) >= f.totalTTC;
}

export async function changerStatutCommande(
  id: string,
  nouveau: StatutCommande,
  opts: { motif?: string | null; date?: Date; utilisateur?: string } = {},
) {
  const c = await db.commande.findUnique({
    where: { id },
    include: { facture: { include: { lignes: true, avoirs: true, retours: { include: { lignes: true } } } } },
  });
  if (!c) throw new ErreurMetier("Commande introuvable.");
  const ancien = c.statut as StatutCommande;
  if (!(TRANSITIONS_COMMANDE[ancien] ?? []).includes(nouveau)) {
    throw new ErreurMetier(`Passage impossible : ${libelleStatut("commande", ancien)} → ${libelleStatut("commande", nouveau)}.`);
  }
  if (nouveau === "ANNULEE" && c.facture && !annulableApresFacture(c.facture)) {
    throw new ErreurMetier(`Commande facturée (${c.facture.numero}) : réceptionnez le retour de toutes les pièces et émettez un avoir total avant d'annuler.`);
  }
  if (nouveau === "EN_LIVRAISON" && !c.livreur) {
    throw new ErreurMetier("Planifiez d'abord la livraison (livreur et date) depuis « À livrer ».");
  }
  if (nouveau === "RETIREE" && c.modeRemise !== "RETRAIT") {
    throw new ErreurMetier("Cette commande est à livrer, pas à retirer au comptoir.");
  }
  if (nouveau === "ECHEC_LIVRAISON" && !opts.motif?.trim()) throw new ErreurMetier("Indiquez le motif de l'échec.");
  const date = opts.date ?? new Date();
  return db.$transaction(async (tx) => {
    await tracer(tx, {
      utilisateur: opts.utilisateur,
      action: nouveau === "ANNULEE" ? "COMMANDE_ANNULEE" : "COMMANDE_STATUT",
      reference: c.numero,
      montant: c.totalTTC,
      detail: `${libelleStatut("commande", ancien)} → ${libelleStatut("commande", nouveau)}${opts.motif?.trim() ? ` · ${opts.motif.trim()}` : ""}`,
    });
    if (nouveau === "ANNULEE" && c.devisId) await libererDevis(tx, c.devisId, c.numero, date);
    return tx.commande.update({
      where: { id },
      data: {
        statut: nouveau,
        ...(nouveau === "ANNULEE" ? { devisId: null } : {}),
        ...(nouveau === "EN_PREPARATION" ? { dateEnvoiPreparation: date } : {}),
        ...(nouveau === "LIVREE" || nouveau === "RETIREE" ? { dateLivraison: date, motifEchec: null } : {}),
        ...(nouveau === "ECHEC_LIVRAISON" ? { motifEchec: opts.motif!.trim() } : {}),
      },
    });
  });
}

/** Planifie (ou replanifie) une livraison : livreur + date, ajoutée en fin de tournée. */
export async function planifierLivraison(id: string, p: { livreur: string; date: Date }) {
  if (!p.livreur.trim()) throw new ErreurMetier("Choisissez le livreur.");
  return db.$transaction(async (tx) => {
    const c = await tx.commande.findUnique({ where: { id } });
    if (!c) throw new ErreurMetier("Commande introuvable.");
    if (c.modeRemise !== "LIVRAISON") throw new ErreurMetier("Cette commande est à retirer au comptoir.");
    if (!["PRETE", "ECHEC_LIVRAISON", "EN_LIVRAISON"].includes(c.statut)) {
      throw new ErreurMetier("Seule une commande prête (ou en échec de livraison) peut être planifiée.");
    }
    if (!c.adresseLivraison) throw new ErreurMetier("Adresse de livraison manquante.");
    const { debut, fin } = bornesJour(p.date);
    const dernier = await tx.commande.aggregate({
      where: { livreur: p.livreur, dateLivraisonPrevue: { gte: debut, lte: fin }, id: { not: id } },
      _max: { ordreTournee: true },
    });
    return tx.commande.update({
      where: { id },
      data: {
        livreur: p.livreur.trim(),
        dateLivraisonPrevue: p.date,
        ordreTournee: (dernier._max.ordreTournee ?? 0) + 1,
        statut: "EN_LIVRAISON",
        motifEchec: null,
      },
    });
  });
}

// ---------- Alertes ----------

export type Alerte = { niveau: "attention" | "erreur"; texte: string };

type CommandePourAlertes = Prisma.CommandeGetPayload<{
  include: { lignes: { include: { produit: true } }; dupliqueDe: { select: { numero: true } }; facture: { select: { id: true } } };
}> & { reservees?: Record<string, number> }; // réservé avant cette commande, par produit

/** Alertes affichées sur la commande (encadrés orange). Calculées à la volée, sauf le doublon (mémorisé). */
export function alertesCommande(c: CommandePourAlertes): Alerte[] {
  const a: Alerte[] = [];
  if (c.dupliqueDe) a.push({ niveau: "attention", texte: `Dupliqué de ${c.dupliqueDe.numero}` });
  for (const l of c.lignes) {
    if (!l.produitId && l.provenance === "STOCK") a.push({ niveau: "erreur", texte: `Référence inconnue au catalogue : ${l.reference}. Reliez la ligne à un article.` });
    else if (l.prixUnitaireHT === 0) a.push({ niveau: "erreur", texte: `Prix à 0 € sur ${l.reference}.` });
  }
  if (c.modeRemise === "LIVRAISON" && !c.adresseLivraison) a.push({ niveau: "erreur", texte: "Adresse de livraison manquante." });
  if (c.modeRemise === "LIVRAISON" && c.adresseLivraison && (c.latitude == null || c.longitude == null)) {
    a.push({ niveau: "attention", texte: "Adresse non localisée : la commande n'apparaîtra pas sur la carte de tournée." });
  }
  if (!c.facture && !STATUTS_TERMINES.includes(c.statut as StatutCommande)) {
    const besoins = new Map<string, { ref: string; stock: number; qte: number }>();
    for (const l of c.lignes) {
      if (!l.produit || l.provenance !== "STOCK") continue; // pièce fournisseur : pas prise sur le stock
      const b = besoins.get(l.produit.id) ?? { ref: l.produit.reference, stock: disponible(l.produit.stock, c.reservees?.[l.produit.id]), qte: 0 };
      b.qte += l.quantite;
      besoins.set(l.produit.id, b);
    }
    for (const b of besoins.values()) {
      if (b.qte > b.stock) a.push({ niveau: "attention", texte: `Stock insuffisant : ${b.ref} (dispo ${b.stock}, demandé ${b.qte}).` });
    }
  }
  return a;
}

// ---------- Lecture ----------

export function bornesJour(d: Date) {
  const debut = new Date(d);
  debut.setHours(0, 0, 0, 0);
  const fin = new Date(d);
  fin.setHours(23, 59, 59, 999);
  return { debut, fin };
}

export async function listerCommandes(filtre: { statut?: string; source?: string; q?: string } = {}) {
  const t = filtre.q?.trim();
  return db.commande.findMany({
    where: {
      ...(filtre.statut ? { statut: filtre.statut } : {}),
      ...(filtre.source ? { source: filtre.source } : {}),
      ...(t
        ? {
            OR: [
              { numero: { contains: t.toUpperCase() } },
              { referenceClient: { contains: t } },
              { client: { nom: { contains: t } } },
              { vehicule: { immatriculation: { contains: t.toUpperCase() } } },
            ],
          }
        : {}),
    },
    include: { client: true, vehicule: true, _count: { select: { lignes: true } }, facture: { select: { id: true, numero: true } } },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
}

export async function detailCommande(id: string) {
  const c = await db.commande.findUnique({
    where: { id },
    include: {
      client: true,
      vehicule: true,
      lignes: { include: { produit: true } },
      dupliqueDe: { select: { id: true, numero: true } },
      devis: { select: { id: true, numero: true } },
      doublons: { select: { id: true, numero: true } },
      facture: { select: { id: true, numero: true, statutPaiement: true } },
      retours: { select: { id: true, numero: true, statut: true } },
      avoirs: { select: { id: true, numero: true, statut: true, montantTTC: true } },
      messages: { select: { id: true, sujet: true, lu: true, date: true }, orderBy: { date: "desc" } },
    },
  });
  if (!c) return null;
  const ids = c.lignes.flatMap((l) => (l.produitId && l.provenance === "STOCK" ? [l.produitId] : []));
  return { ...c, reservees: await quantitesReservees(ids, c) };
}

/** Commandes à livrer (préparation, prêtes ou en échec), pas encore en tournée. */
export async function commandesALivrer() {
  return db.commande.findMany({
    where: { modeRemise: "LIVRAISON", statut: { in: ["NOUVELLE", "EN_PREPARATION", "PRETE", "ECHEC_LIVRAISON"] } },
    include: { client: true, _count: { select: { lignes: true } } },
    orderBy: { createdAt: "asc" },
  });
}

/** Arrêts d'une tournée (livreur + jour), dans l'ordre. */
export async function tournee(livreur: string, date: Date) {
  const { debut, fin } = bornesJour(date);
  return db.commande.findMany({
    where: { livreur, dateLivraisonPrevue: { gte: debut, lte: fin } },
    include: { client: true, _count: { select: { lignes: true } } },
    orderBy: { ordreTournee: "asc" },
  });
}

/** Toutes les livraisons d'un jour, regroupées par livreur. */
export async function supervisionLivraisons(date: Date) {
  const { debut, fin } = bornesJour(date);
  const commandes = await db.commande.findMany({
    where: { modeRemise: "LIVRAISON", dateLivraisonPrevue: { gte: debut, lte: fin } },
    include: { client: true },
    orderBy: [{ livreur: "asc" }, { ordreTournee: "asc" }],
  });
  const parLivreur = new Map<string, typeof commandes>();
  for (const c of commandes) {
    const cle = c.livreur ?? "Non attribué";
    parLivreur.set(cle, [...(parLivreur.get(cle) ?? []), c]);
  }
  return [...parLivreur.entries()].map(([livreur, arrets]) => ({
    livreur,
    arrets,
    livrees: arrets.filter((a) => a.statut === "LIVREE").length,
    echecs: arrets.filter((a) => a.statut === "ECHEC_LIVRAISON").length,
    enCours: arrets.filter((a) => a.statut === "EN_LIVRAISON").length,
  }));
}

/** Livreurs possibles : les comptes actifs. */
export async function livreursDisponibles() {
  const u = await db.utilisateur.findMany({ where: { actif: true }, select: { nom: true }, orderBy: { nom: "asc" } });
  return u.map((x) => x.nom);
}

/** Page publique de suivi (QR code) : uniquement les infos utiles au client, sans prix ni référence. */
export async function commandeParJeton(jeton: string) {
  const c = await db.commande.findUnique({
    where: { jetonSuivi: jeton },
    select: {
      numero: true,
      statut: true,
      modeRemise: true,
      createdAt: true,
      dateEnvoiPreparation: true,
      dateLivraisonPrevue: true,
      dateLivraison: true,
      lignes: { select: { reference: true, designation: true, quantite: true } },
    },
  });
  if (!c) return null;
  return {
    ...c,
    lignes: c.lignes.map((l) => ({ designation: designationSansReference(l.designation, l.reference), quantite: l.quantite })),
  };
}
