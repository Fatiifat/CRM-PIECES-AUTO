import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  ajouterNote,
  changerStatut,
  creerDevis,
  expirerDevisPerimes,
  modifierDevis,
  planifierRelance,
  relancesAFaire,
  transitionAutorisee,
} from "@/services/devis";
import { unClient, unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

async function devisDeBase() {
  const client = await unClient();
  const p1 = await unProduit("P-1", 10, 4500);
  const p2 = await unProduit("P-2", 10, 1000);
  const devis = await creerDevis({
    clientId: client.id,
    lignes: [
      { produitId: p1.id, quantite: 2, remisePct: 10 },
      { produitId: p2.id, quantite: 1 },
    ],
    utilisateur: "Vendeur",
  });
  return { client, p1, p2, devis };
}

describe("Création de devis", () => {
  it("calcule les totaux et numérote en continu", async () => {
    const { devis, client, p1 } = await devisDeBase();
    expect(devis.numero).toMatch(/^DV-\d{4}-0001$/);
    expect(devis.statut).toBe("CREE");
    expect(devis.totalHT).toBe(8100 + 1000);
    expect(devis.totalTVA).toBe(1820);
    expect(devis.totalTTC).toBe(10920);
    const d2 = await creerDevis({ clientId: client.id, lignes: [{ produitId: p1.id, quantite: 1 }] });
    expect(d2.numero).toMatch(/-0002$/);
  });

  it("trace la création dans l'historique avec sa date", async () => {
    const { devis } = await devisDeBase();
    const h = await db.historiqueStatut.findMany({ where: { devisId: devis.id } });
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ ancien: null, nouveau: "CREE", utilisateur: "Vendeur" });
    expect(h[0].date).toBeInstanceOf(Date);
  });

  it("refuse un devis vide ou une quantité invalide", async () => {
    const client = await unClient();
    const p = await unProduit("Q-1", 1);
    await expect(creerDevis({ clientId: client.id, lignes: [] })).rejects.toThrow("au moins un produit");
    await expect(creerDevis({ clientId: client.id, lignes: [{ produitId: p.id, quantite: 0 }] })).rejects.toThrow(
      "Quantité invalide",
    );
  });

  it("un devis peut dépasser le stock (pièce à commander)", async () => {
    const client = await unClient();
    const p = await unProduit("CMD-1", 0);
    await expect(creerDevis({ clientId: client.id, lignes: [{ produitId: p.id, quantite: 2 }] })).resolves.toBeTruthy();
  });
});

describe("Statuts de devis", () => {
  it("suit le parcours complet et trace chaque transition datée", async () => {
    const { devis } = await devisDeBase();
    const t1 = new Date("2026-03-02T10:00:00Z");
    const t2 = new Date("2026-03-05T10:00:00Z");
    const t3 = new Date("2026-03-09T10:00:00Z");
    await changerStatut(devis.id, "ENVOYE", { utilisateur: "A", date: t1 });
    await changerStatut(devis.id, "EN_SUIVI", { utilisateur: "A", date: t2, commentaire: "Client réfléchit" });
    const fin = await changerStatut(devis.id, "ACCEPTE", { utilisateur: "B", date: t3 });
    expect(fin.statut).toBe("ACCEPTE");

    const h = await db.historiqueStatut.findMany({ where: { devisId: devis.id } });
    const parcours = h.map((x) => `${x.ancien}>${x.nouveau}`);
    expect(parcours).toEqual(["null>CREE", "CREE>ENVOYE", "ENVOYE>EN_SUIVI", "EN_SUIVI>ACCEPTE"]);
    expect(h[1].date).toEqual(t1);
    expect(h[2].commentaire).toBe("Client réfléchit");
    expect(h[3]).toMatchObject({ utilisateur: "B", date: t3 });
  });

  it("refuse les transitions interdites sans rien tracer", async () => {
    const { devis } = await devisDeBase();
    await changerStatut(devis.id, "REFUSE");
    await expect(changerStatut(devis.id, "ACCEPTE")).rejects.toThrow("Passage impossible");
    await expect(changerStatut(devis.id, "FACTURE")).rejects.toThrow("Convertir en facture");
    expect(await db.historiqueStatut.count({ where: { devisId: devis.id } })).toBe(2);
  });

  it("table des transitions", () => {
    expect(transitionAutorisee("CREE", "ENVOYE")).toBe(true);
    expect(transitionAutorisee("EN_SUIVI", "ENVOYE")).toBe(false);
    expect(transitionAutorisee("ACCEPTE", "FACTURE")).toBe(true);
    expect(transitionAutorisee("EXPIRE", "ACCEPTE")).toBe(false);
    expect(transitionAutorisee("FACTURE", "REFUSE")).toBe(false);
  });

  it("expire automatiquement les devis ouverts périmés", async () => {
    const { devis, client, p1 } = await devisDeBase();
    const accepte = await creerDevis({ clientId: client.id, lignes: [{ produitId: p1.id, quantite: 1 }] });
    await changerStatut(accepte.id, "ACCEPTE");

    const dansDeuxMois = new Date(Date.now() + 60 * 24 * 3600 * 1000);
    expect(await expirerDevisPerimes(dansDeuxMois)).toBe(1);
    expect((await db.devis.findUnique({ where: { id: devis.id } }))?.statut).toBe("EXPIRE");
    expect((await db.devis.findUnique({ where: { id: accepte.id } }))?.statut).toBe("ACCEPTE");
    const h = await db.historiqueStatut.findFirst({ where: { devisId: devis.id, nouveau: "EXPIRE" } });
    expect(h).toMatchObject({ utilisateur: "Système", date: dansDeuxMois });
  });

  it("modification possible seulement tant que le devis est ouvert", async () => {
    const { devis, p2 } = await devisDeBase();
    const m = await modifierDevis(devis.id, { lignes: [{ produitId: p2.id, quantite: 3 }] });
    expect(m.totalHT).toBe(3000);
    await changerStatut(devis.id, "ACCEPTE");
    await expect(modifierDevis(devis.id, { lignes: [{ produitId: p2.id, quantite: 1 }] })).rejects.toThrow(
      "ne peut plus être modifié",
    );
  });
});

describe("Suivi : notes et relances", () => {
  it("ajoute des notes et liste les relances dues", async () => {
    const { devis } = await devisDeBase();
    await ajouterNote(devis.id, "Appelé, rappeler jeudi", "A");
    expect(await db.noteSuivi.count({ where: { devisId: devis.id } })).toBe(1);

    await planifierRelance(devis.id, new Date(Date.now() - 24 * 3600 * 1000));
    expect((await relancesAFaire()).map((d) => d.id)).toEqual([devis.id]);

    // Un devis fermé sort des relances
    await changerStatut(devis.id, "REFUSE");
    expect(await relancesAFaire()).toHaveLength(0);
    await expect(planifierRelance(devis.id, new Date())).rejects.toThrow("devis ouvert");
  });
});
