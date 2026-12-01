// Après-vente : retours, avoirs, remboursements. Process volontairement simples :
// retour (demandé → reçu, remise en stock en option) → avoir (montant) → remboursement (effectué = sortie de caisse).
import { db } from "@/lib/db";
import { ErreurMetier } from "@/lib/erreurs";
import { tropPercu } from "@/lib/montants";
import { actualiserStatutPaiement, AVEC_SOLDE } from "./factures";
import { tracer } from "./journal";
import { prochainNumero } from "./numerotation";

// ---------- Retours ----------

/**
 * Crée un retour à partir d'une commande facturée ou d'une facture.
 * Quantités : clé = id de la ligne de facture, ou référence (répartie sur les lignes de cette référence).
 * Les retours précédents (sauf refusés) sont déduits : on ne retourne jamais plus que le vendu.
 */
export async function creerRetour(p: {
  origine: { commandeId: string } | { factureId: string };
  motif: string;
  quantites: Record<string, number>;
  utilisateur?: string;
  date?: Date;
}) {
  if (!p.motif.trim()) throw new ErreurMetier("Indiquez le motif du retour.");
  const date = p.date ?? new Date();
  return db.$transaction(async (tx) => {
    const f = await tx.facture.findUnique({
      where: "commandeId" in p.origine ? { commandeId: p.origine.commandeId } : { id: p.origine.factureId },
      include: { lignes: true },
    });
    if (!f) {
      if (!("commandeId" in p.origine)) throw new ErreurMetier("Facture introuvable.");
      const commande = await tx.commande.findUnique({ where: { id: p.origine.commandeId } });
      if (!commande) throw new ErreurMetier("Commande introuvable.");
      throw new ErreurMetier("Cette commande n'est pas facturée : facturez-la avant d'enregistrer un retour.");
    }

    const dejaRetourne = await tx.ligneRetour.findMany({
      where: {
        retour: {
          statut: { not: "REFUSE" },
          OR: [{ factureId: f.id }, ...(f.commandeId ? [{ commandeId: f.commandeId }] : [])],
        },
      },
      select: { reference: true, quantite: true },
    });
    const disponible = new Map<string, number>();
    for (const l of f.lignes) disponible.set(l.reference, (disponible.get(l.reference) ?? 0) + l.quantite);
    for (const l of dejaRetourne) disponible.set(l.reference, (disponible.get(l.reference) ?? 0) - l.quantite);

    const parReference = new Map<string, number>();
    const lignes: { produitId: string | null; reference: string; designation: string; quantite: number; prixUnitaireTTC: number }[] = [];
    for (const l of f.lignes) {
      let q: number;
      if (p.quantites[l.id] !== undefined) {
        q = Math.floor(p.quantites[l.id]);
        if (q > l.quantite) throw new ErreurMetier(`On ne peut pas retourner plus que la quantité vendue (${l.reference}).`);
      } else {
        if (!parReference.has(l.reference)) parReference.set(l.reference, Math.floor(p.quantites[l.reference] ?? 0));
        q = Math.min(parReference.get(l.reference)!, l.quantite);
        parReference.set(l.reference, parReference.get(l.reference)! - Math.max(0, q));
      }
      if (q <= 0) continue;
      const restant = (disponible.get(l.reference) ?? 0) - q;
      if (restant < 0) {
        throw new ErreurMetier(`On ne peut pas retourner plus que la quantité vendue (${l.reference}), retours précédents compris.`);
      }
      disponible.set(l.reference, restant);
      lignes.push({
        produitId: l.produitId,
        reference: l.reference,
        designation: l.designation,
        quantite: q,
        prixUnitaireTTC: Math.round(l.prixUnitaireHT * (1 - l.remisePct / 100) * (1 + l.tauxTva / 100)),
      });
    }
    for (const [reference, reste] of parReference) {
      if (reste > 0) throw new ErreurMetier(`On ne peut pas retourner plus que la quantité vendue (${reference}).`);
    }
    if (!lignes.length) throw new ErreurMetier("Indiquez au moins une quantité retournée.");

    const numero = await prochainNumero(tx, "RETOUR", date);
    await tracer(tx, {
      utilisateur: p.utilisateur,
      action: "RETOUR_CREE",
      reference: numero,
      detail: `Facture ${f.numero} · ${lignes.map((l) => `${l.quantite} × ${l.reference}`).join(", ")} · ${p.motif.trim()}`,
    });
    return tx.retour.create({
      data: {
        numero,
        clientId: f.clientId,
        commandeId: f.commandeId,
        factureId: f.id,
        motif: p.motif.trim(),
        creePar: p.utilisateur,
        createdAt: date,
        lignes: { create: lignes },
      },
    });
  });
}
/** Réception du retour en magasin. Remise en stock optionnelle (pièce revendable), tracée au journal. */
export async function recevoirRetour(id: string, p: { remettreEnStock: boolean; utilisateur?: string; date?: Date }) {
  const date = p.date ?? new Date();
  return db.$transaction(async (tx) => {
    const r = await tx.retour.findUnique({ where: { id }, include: { lignes: true } });
    if (!r) throw new ErreurMetier("Retour introuvable.");
    if (r.statut !== "DEMANDE") throw new ErreurMetier("Ce retour a déjà été traité.");
    if (p.remettreEnStock) {
      for (const l of r.lignes) {
        if (!l.produitId) continue;
        const produit = await tx.produit.update({ where: { id: l.produitId }, data: { stock: { increment: l.quantite } } });
        await tx.mouvementStock.create({
          data: {
            produitId: l.produitId,
            type: "ENTREE",
            quantite: l.quantite,
            stockApres: produit.stock,
            motif: `Retour client ${r.numero}`,
            utilisateur: p.utilisateur,
            date,
          },
        });
      }
    }
    await tracer(tx, {
      utilisateur: p.utilisateur,
      action: "RETOUR_RECU",
      reference: r.numero,
      detail: p.remettreEnStock ? "Remis en stock" : "Non remis en stock",
    });
    return tx.retour.update({ where: { id }, data: { statut: "RECU", remisEnStock: p.remettreEnStock, dateReception: date } });
  });
}

export async function refuserRetour(id: string, utilisateur?: string) {
  return db.$transaction(async (tx) => {
    const r = await tx.retour.findUnique({ where: { id } });
    if (!r) throw new ErreurMetier("Retour introuvable.");
    if (r.statut !== "DEMANDE") throw new ErreurMetier("Ce retour a déjà été traité.");
    await tracer(tx, { utilisateur, action: "RETOUR_REFUSE", reference: r.numero });
    return tx.retour.update({ where: { id }, data: { statut: "REFUSE" } });
  });
}

// ---------- Avoirs ----------

/**
 * Émet un avoir, toujours rattaché à une facture et plafonné à son total (moins les avoirs déjà émis).
 * L'avoir diminue le reste à payer de la facture.
 */
export async function creerAvoir(p: {
  factureId?: string | null;
  retourId?: string | null;
  montantTTC: number;
  motif: string;
  utilisateur?: string;
  date?: Date;
}) {
  if (!Number.isInteger(p.montantTTC) || p.montantTTC <= 0) throw new ErreurMetier("Montant de l'avoir invalide.");
  if (!p.motif.trim()) throw new ErreurMetier("Indiquez le motif de l'avoir.");
  const date = p.date ?? new Date();
  return db.$transaction(async (tx) => {
    let factureId = p.factureId ?? null;
    if (p.retourId) {
      const r = await tx.retour.findUnique({
        where: { id: p.retourId },
        include: { avoirs: true, commande: { include: { facture: true } } },
      });
      if (!r) throw new ErreurMetier("Retour introuvable.");
      if (r.statut !== "RECU") throw new ErreurMetier("Réceptionnez le retour avant d'émettre l'avoir.");
      if (r.avoirs.length) throw new ErreurMetier(`Un avoir existe déjà pour ce retour (${r.avoirs[0].numero}).`);
      const factureRetour = r.factureId ?? r.commande?.facture?.id ?? null;
      if (factureId && factureId !== factureRetour) throw new ErreurMetier("Ce retour ne correspond pas à cette facture.");
      factureId = factureRetour;
    }
    if (!factureId) throw new ErreurMetier("Un avoir doit être rattaché à une facture.");
    const f = await tx.facture.findUnique({ where: { id: factureId }, include: { avoirs: true } });
    if (!f) throw new ErreurMetier("Facture introuvable.");
    const dejaAvoir = f.avoirs.reduce((s, a) => s + a.montantTTC, 0);
    if (dejaAvoir + p.montantTTC > f.totalTTC) {
      throw new ErreurMetier(`Le total des avoirs dépasserait le montant de la facture ${f.numero}.`);
    }
    const numero = await prochainNumero(tx, "AVOIR", date);
    const avoir = await tx.avoir.create({
      data: {
        numero,
        clientId: f.clientId,
        factureId,
        commandeId: f.commandeId,
        retourId: p.retourId ?? null,
        montantTTC: p.montantTTC,
        motif: p.motif.trim(),
        creePar: p.utilisateur,
        createdAt: date,
      },
    });
    await actualiserStatutPaiement(tx, factureId);
    await tracer(tx, {
      utilisateur: p.utilisateur,
      action: "AVOIR_CREE",
      reference: numero,
      montant: p.montantTTC,
      detail: `Facture ${f.numero} · ${f.clientNom} · ${p.motif.trim()}`,
    });
    return avoir;
  });
}
// ---------- Remboursements ----------

/** Prépare le remboursement d'un avoir, limité à ce que le client a payé en trop sur la facture. */
export async function creerRemboursement(p: { avoirId: string; mode: string; utilisateur?: string; date?: Date }) {
  if (!p.mode) throw new ErreurMetier("Indiquez le mode de remboursement.");
  const date = p.date ?? new Date();
  return db.$transaction(async (tx) => {
    const a = await tx.avoir.findUnique({
      where: { id: p.avoirId },
      include: { remboursements: true, facture: { include: AVEC_SOLDE } },
    });
    if (!a) throw new ErreurMetier("Avoir introuvable.");
    const deja = a.remboursements.reduce((s, r) => s + r.montant, 0);
    if (a.montantTTC - deja <= 0) throw new ErreurMetier("Cet avoir est déjà entièrement remboursé.");
    if (!a.facture) throw new ErreurMetier("Cet avoir n'est rattaché à aucune facture : il ne peut pas être remboursé.");
    const montant = Math.min(a.montantTTC - deja, tropPercu(a.facture));
    if (montant <= 0) throw new ErreurMetier("Rien à rembourser : l'avoir est déduit du reste à payer de la facture.");
    const numero = await prochainNumero(tx, "REMBOURSEMENT", date);
    await tracer(tx, {
      utilisateur: p.utilisateur,
      action: "REMBOURSEMENT_PREPARE",
      reference: numero,
      montant,
      detail: `Avoir ${a.numero} · facture ${a.facture.numero} · ${p.mode}`,
    });
    return tx.remboursement.create({
      data: { numero, clientId: a.clientId, avoirId: a.id, commandeId: a.commandeId, montant, mode: p.mode, creePar: p.utilisateur, createdAt: date },
    });
  });
}
/** Marque le remboursement comme effectué : sortie de caisse + avoir soldé. */
export async function effectuerRemboursement(id: string, p: { utilisateur?: string; date?: Date } = {}) {
  const date = p.date ?? new Date();
  return db.$transaction(async (tx) => {
    const r = await tx.remboursement.findUnique({ where: { id }, include: { client: true } });
    if (!r) throw new ErreurMetier("Remboursement introuvable.");
    if (r.statut === "EFFECTUE") throw new ErreurMetier("Ce remboursement est déjà effectué.");
    // Remboursements préparés avant ce contrôle : on ne rend jamais plus que ce qui a été encaissé.
    const origine = r.avoirId ? await tx.avoir.findUnique({ where: { id: r.avoirId }, include: { facture: true } }) : null;
    if (origine && !origine.facture) throw new ErreurMetier("Cet avoir n'est rattaché à aucune facture : il ne peut pas être remboursé.");
    if (origine?.facture) {
      const faits = await tx.remboursement.aggregate({
        where: { statut: "EFFECTUE", avoir: { factureId: origine.facture.id } },
        _sum: { montant: true },
      });
      if ((faits._sum.montant ?? 0) + r.montant > origine.facture.montantPaye) {
        throw new ErreurMetier("Le remboursement dépasse ce que le client a payé sur la facture.");
      }
    }
    await tx.mouvementCaisse.create({
      data: { date, type: "DECAISSEMENT", montant: r.montant, mode: r.mode, libelle: `Remboursement ${r.numero} — ${r.client.nom}`, utilisateur: p.utilisateur },
    });
    if (r.avoirId) {
      const a = await tx.avoir.findUniqueOrThrow({ where: { id: r.avoirId }, include: { remboursements: true } });
      const rembourse = a.remboursements.reduce((s, x) => s + (x.statut === "EFFECTUE" || x.id === r.id ? x.montant : 0), 0);
      if (rembourse >= a.montantTTC) await tx.avoir.update({ where: { id: a.id }, data: { statut: "REMBOURSE" } });
    }
    await tracer(tx, {
      utilisateur: p.utilisateur,
      action: "REMBOURSEMENT_EFFECTUE",
      reference: r.numero,
      montant: r.montant,
      detail: `${r.client.nom} · ${r.mode}`,
    });
    return tx.remboursement.update({ where: { id }, data: { statut: "EFFECTUE", dateEffectue: date } });
  });
}

// ---------- Caisse ----------

export async function ajouterMouvementCaisse(p: {
  type: string;
  montant: number;
  mode: string;
  libelle: string;
  utilisateur?: string;
  date?: Date;
}) {
  if (!["FOND", "ENCAISSEMENT", "DECAISSEMENT"].includes(p.type)) throw new ErreurMetier("Type de mouvement inconnu.");
  if (!Number.isInteger(p.montant) || p.montant <= 0) throw new ErreurMetier("Montant invalide.");
  if (!p.libelle.trim()) throw new ErreurMetier("Indiquez un libellé.");
  return db.mouvementCaisse.create({
    data: { type: p.type, montant: p.montant, mode: p.mode || "Espèces", libelle: p.libelle.trim(), utilisateur: p.utilisateur, date: p.date ?? new Date() },
  });
}

/** Journal et totaux de caisse pour une journée. Solde espèces = fond + encaissements − décaissements en espèces. */
export async function journalCaisse(jour: Date) {
  const debut = new Date(jour);
  debut.setHours(0, 0, 0, 0);
  const fin = new Date(jour);
  fin.setHours(23, 59, 59, 999);
  const mouvements = await db.mouvementCaisse.findMany({ where: { date: { gte: debut, lte: fin } }, orderBy: { date: "asc" } });
  const parMode = new Map<string, { entrees: number; sorties: number }>();
  let fond = 0;
  for (const m of mouvements) {
    if (m.type === "FOND") {
      fond += m.montant;
      continue;
    }
    const t = parMode.get(m.mode) ?? { entrees: 0, sorties: 0 };
    if (m.type === "ENCAISSEMENT") t.entrees += m.montant;
    else t.sorties += m.montant;
    parMode.set(m.mode, t);
  }
  const especes = parMode.get("Espèces") ?? { entrees: 0, sorties: 0 };
  return {
    mouvements,
    fond,
    parMode: [...parMode.entries()].map(([mode, v]) => ({ mode, ...v })),
    totalEntrees: [...parMode.values()].reduce((s, v) => s + v.entrees, 0),
    totalSorties: [...parMode.values()].reduce((s, v) => s + v.sorties, 0),
    soldeEspeces: fond + especes.entrees - especes.sorties,
  };
}

// ---------- Messagerie ----------

export async function nbMessagesNonLus() {
  return db.message.count({ where: { lu: false } });
}

export async function marquerMessage(id: string, lu: boolean) {
  return db.message.update({ where: { id }, data: { lu } });
}
