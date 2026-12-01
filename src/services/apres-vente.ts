// Après-vente : retours, avoirs, remboursements. Process volontairement simples :
// retour (demandé → reçu, remise en stock en option) → avoir (montant) → remboursement (effectué = sortie de caisse).
import { db } from "@/lib/db";
import { ErreurMetier } from "@/lib/erreurs";
import { prochainNumero } from "./numerotation";

// ---------- Retours ----------

/** Crée un retour à partir d'une commande ou d'une facture, avec les quantités retournées par ligne. */
export async function creerRetour(p: {
  origine: { commandeId: string } | { factureId: string };
  motif: string;
  quantites: Record<string, number>; // clé = référence
  utilisateur?: string;
  date?: Date;
}) {
  if (!p.motif.trim()) throw new ErreurMetier("Indiquez le motif du retour.");
  const date = p.date ?? new Date();
  return db.$transaction(async (tx) => {
    let clientId: string;
    let commandeId: string | null = null;
    let factureId: string | null = null;
    let sources: { produitId: string | null; reference: string; designation: string; quantite: number; prixTTC: number }[];

    if ("commandeId" in p.origine) {
      const c = await tx.commande.findUnique({ where: { id: p.origine.commandeId }, include: { lignes: true, facture: true } });
      if (!c) throw new ErreurMetier("Commande introuvable.");
      clientId = c.clientId;
      commandeId = c.id;
      factureId = c.facture?.id ?? null;
      sources = c.lignes.map((l) => ({
        ...l,
        prixTTC: Math.round(l.prixUnitaireHT * (1 - l.remisePct / 100) * (1 + l.tauxTva / 100)),
      }));
    } else {
      const f = await tx.facture.findUnique({ where: { id: p.origine.factureId }, include: { lignes: true } });
      if (!f) throw new ErreurMetier("Facture introuvable.");
      clientId = f.clientId;
      factureId = f.id;
      commandeId = f.commandeId;
      sources = f.lignes.map((l) => ({
        ...l,
        prixTTC: Math.round(l.prixUnitaireHT * (1 - l.remisePct / 100) * (1 + l.tauxTva / 100)),
      }));
    }

    const lignes = sources
      .map((s) => ({ s, q: Math.floor(p.quantites[s.reference] ?? 0) }))
      .filter(({ q }) => q > 0)
      .map(({ s, q }) => {
        if (q > s.quantite) throw new ErreurMetier(`On ne peut pas retourner plus que la quantité vendue (${s.reference}).`);
        return { produitId: s.produitId, reference: s.reference, designation: s.designation, quantite: q, prixUnitaireTTC: s.prixTTC };
      });
    if (!lignes.length) throw new ErreurMetier("Indiquez au moins une quantité retournée.");

    const numero = await prochainNumero(tx, "RETOUR", date);
    return tx.retour.create({
      data: { numero, clientId, commandeId, factureId, motif: p.motif.trim(), creePar: p.utilisateur, createdAt: date, lignes: { create: lignes } },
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
    return tx.retour.update({ where: { id }, data: { statut: "RECU", remisEnStock: p.remettreEnStock, dateReception: date } });
  });
}

export async function refuserRetour(id: string) {
  const r = await db.retour.findUnique({ where: { id } });
  if (!r) throw new ErreurMetier("Retour introuvable.");
  if (r.statut !== "DEMANDE") throw new ErreurMetier("Ce retour a déjà été traité.");
  return db.retour.update({ where: { id }, data: { statut: "REFUSE" } });
}

// ---------- Avoirs ----------

/** Émet un avoir. Plafonné au total de la facture d'origine (moins les avoirs déjà émis). */
export async function creerAvoir(p: {
  clientId?: string;
  factureId?: string | null;
  commandeId?: string | null;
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
    let { clientId, factureId = null, commandeId = null } = p;
    if (p.retourId) {
      const r = await tx.retour.findUnique({ where: { id: p.retourId } });
      if (!r) throw new ErreurMetier("Retour introuvable.");
      if (r.statut !== "RECU") throw new ErreurMetier("Réceptionnez le retour avant d'émettre l'avoir.");
      clientId = r.clientId;
      factureId = factureId ?? r.factureId;
      commandeId = commandeId ?? r.commandeId;
    }
    if (factureId) {
      const f = await tx.facture.findUnique({ where: { id: factureId }, include: { avoirs: true } });
      if (!f) throw new ErreurMetier("Facture introuvable.");
      clientId = f.clientId;
      commandeId = commandeId ?? f.commandeId;
      const dejaAvoir = f.avoirs.reduce((s, a) => s + a.montantTTC, 0);
      if (dejaAvoir + p.montantTTC > f.totalTTC) {
        throw new ErreurMetier(`Le total des avoirs dépasserait le montant de la facture ${f.numero}.`);
      }
    }
    if (!clientId) throw new ErreurMetier("Client introuvable.");
    const numero = await prochainNumero(tx, "AVOIR", date);
    return tx.avoir.create({
      data: {
        numero,
        clientId,
        factureId,
        commandeId,
        retourId: p.retourId ?? null,
        montantTTC: p.montantTTC,
        motif: p.motif.trim(),
        creePar: p.utilisateur,
        createdAt: date,
      },
    });
  });
}

// ---------- Remboursements ----------

/** Prépare le remboursement d'un avoir (montant = solde de l'avoir). */
export async function creerRemboursement(p: { avoirId: string; mode: string; utilisateur?: string; date?: Date }) {
  if (!p.mode) throw new ErreurMetier("Indiquez le mode de remboursement.");
  const date = p.date ?? new Date();
  return db.$transaction(async (tx) => {
    const a = await tx.avoir.findUnique({ where: { id: p.avoirId }, include: { remboursements: true } });
    if (!a) throw new ErreurMetier("Avoir introuvable.");
    const deja = a.remboursements.reduce((s, r) => s + r.montant, 0);
    const solde = a.montantTTC - deja;
    if (solde <= 0) throw new ErreurMetier("Cet avoir est déjà entièrement remboursé.");
    const numero = await prochainNumero(tx, "REMBOURSEMENT", date);
    return tx.remboursement.create({
      data: { numero, clientId: a.clientId, avoirId: a.id, commandeId: a.commandeId, montant: solde, mode: p.mode, creePar: p.utilisateur, createdAt: date },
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
    await tx.mouvementCaisse.create({
      data: { date, type: "DECAISSEMENT", montant: r.montant, mode: r.mode, libelle: `Remboursement ${r.numero} — ${r.client.nom}`, utilisateur: p.utilisateur },
    });
    if (r.avoirId) {
      const a = await tx.avoir.findUniqueOrThrow({ where: { id: r.avoirId }, include: { remboursements: true } });
      const rembourse = a.remboursements.reduce((s, x) => s + (x.statut === "EFFECTUE" || x.id === r.id ? x.montant : 0), 0);
      if (rembourse >= a.montantTTC) await tx.avoir.update({ where: { id: a.id }, data: { statut: "REMBOURSE" } });
    }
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
