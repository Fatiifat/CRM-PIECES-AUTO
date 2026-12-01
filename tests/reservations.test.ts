import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { alertesCommande, changerStatutCommande, creerCommande, detailCommande } from "@/services/commandes";
import { changerStatut, creerDevis } from "@/services/devis";
import { convertirEnFacture, facturerCommande } from "@/services/factures";
import { quantitesReservees } from "@/services/reservations";
import { unClient, unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

async function commande(produitId: string, quantite = 1, provenance = "STOCK") {
  const c = await unClient();
  return creerCommande({ clientId: c.id, lignes: [{ produitId, quantite, provenance }] });
}
const reserve = async (id: string) => (await quantitesReservees([id]))[id] ?? 0;
const alerteStock = async (id: string) =>
  alertesCommande((await detailCommande(id))!).some((a) => a.texte.startsWith("Stock insuffisant"));

describe("Réservation dès la commande", () => {
  it("la dernière pièce va à la première commande", async () => {
    const p = await unProduit("A", 1, 1000);
    const a = await commande(p.id);
    const b = await commande(p.id);
    expect(await alerteStock(a.id)).toBe(false);
    expect(await alerteStock(b.id)).toBe(true);
    await expect(facturerCommande(b.id)).rejects.toThrow(/réservé/);
    await facturerCommande(a.id);
    expect((await db.produit.findUniqueOrThrow({ where: { id: p.id } })).stock).toBe(0);
  });

  it("annuler libère la pièce pour la suivante", async () => {
    const p = await unProduit("A", 1, 1000);
    const a = await commande(p.id);
    const b = await commande(p.id);
    await changerStatutCommande(a.id, "ANNULEE");
    expect(await alerteStock(b.id)).toBe(false);
    await facturerCommande(b.id);
    expect(await reserve(p.id)).toBe(0);
  });

  it("facturer remplace la réservation par une sortie de stock (pas de double décompte)", async () => {
    const p = await unProduit("A", 5, 1000);
    const a = await commande(p.id, 2);
    await commande(p.id, 3);
    expect(await reserve(p.id)).toBe(5);
    await facturerCommande(a.id);
    expect(await reserve(p.id)).toBe(3);
    expect((await db.produit.findUniqueOrThrow({ where: { id: p.id } })).stock).toBe(3);
  });

  it("une pièce commandée chez un fournisseur ne réserve pas le stock", async () => {
    const p = await unProduit("A", 1, 1000);
    await commande(p.id, 4, "NPS");
    expect(await reserve(p.id)).toBe(0);
  });

  it("un devis ne peut pas être facturé avec des pièces réservées", async () => {
    const p = await unProduit("A", 1, 1000);
    await commande(p.id);
    const d = await creerDevis({ clientId: (await unClient()).id, lignes: [{ produitId: p.id, quantite: 1 }] });
    await changerStatut(d.id, "ACCEPTE");
    await expect(convertirEnFacture(d.id)).rejects.toThrow(/réservé/);
  });

  it("une commande déjà remise au client reste facturable et passe avant les autres", async () => {
    const p = await unProduit("A", 1, 1000);
    const a = await commande(p.id);
    const b = await commande(p.id);
    for (const s of ["EN_PREPARATION", "PRETE", "RETIREE"] as const) await changerStatutCommande(b.id, s);
    expect(await alerteStock(a.id)).toBe(true);
    await expect(facturerCommande(a.id)).rejects.toThrow(/réservé/);
    await facturerCommande(b.id);
  });
});
