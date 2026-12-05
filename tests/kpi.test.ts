import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { creerCommande } from "@/services/commandes";
import { creerDevis } from "@/services/devis";
import { enregistrerPaiement, facturerCommande } from "@/services/factures";
import { chiffresDuJour, minuitParis } from "@/services/kpi";
import { unClient, unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

describe("KPI : chiffres du jour", () => {
  it("minuit et début de mois à l'heure de Paris (hiver et été)", () => {
    expect(minuitParis(new Date("2026-12-02T15:00:00Z")).toISOString()).toBe("2026-12-01T23:00:00.000Z");
    expect(minuitParis(new Date("2026-12-01T23:30:00Z")).toISOString()).toBe("2026-12-01T23:00:00.000Z"); // 0 h 30 à Paris
    expect(minuitParis(new Date("2026-07-14T10:00:00Z")).toISOString()).toBe("2026-07-13T22:00:00.000Z");
    expect(minuitParis(new Date("2026-12-02T15:00:00Z"), true).toISOString()).toBe("2026-11-30T23:00:00.000Z");
  });

  it("compte factures, encaissements par mode, commandes et devis du jour seulement", async () => {
    const c = await unClient();
    const p = await unProduit("PLAQ-1", 10, 1000);
    const cmd = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 2 }] });
    const f = await facturerCommande(cmd.id);
    await enregistrerPaiement(f.id, { montant: 1000, mode: "Espèces" });
    await enregistrerPaiement(f.id, { montant: 400, mode: "Carte bancaire" });
    await creerDevis({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    // un ancien devis ne compte pas
    const vieux = await creerDevis({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    await db.devis.update({ where: { id: vieux.id }, data: { createdAt: new Date("2025-01-01") } });

    const j = await chiffresDuJour();
    expect(j.factures).toEqual({ nombre: 1, totalTTC: f.totalTTC });
    expect(j.encaisse).toEqual({ total: 1400, parMode: [{ mode: "Espèces", montant: 1000 }, { mode: "Carte bancaire", montant: 400 }] });
    expect(j.commandes).toEqual({ nombre: 1, totalTTC: cmd.totalTTC });
    expect(j.devis.nombre).toBe(1);
  });
});
