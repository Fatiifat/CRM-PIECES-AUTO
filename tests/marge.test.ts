import { beforeEach, describe, expect, it } from "vitest";
import { COEFFICIENTS, libelleCoefficient, prixAvecCoefficient } from "@/config/marges";
import { db } from "@/lib/db";
import { designationSansReference, lignesClient } from "@/lib/impression";
import { commandeParJeton, creerCommande, dupliquerCommande, passerEnCommande } from "@/services/commandes";
import { changerStatut, creerDevis, detailDevis, modifierDevis } from "@/services/devis";
import { convertirEnFacture, facturerCommande } from "@/services/factures";
import { unClient, unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

async function devis(l: { prixAchatHT?: number | null; coefficient?: number | null; prixUnitaireHT?: number; provenance?: string }) {
  const c = await unClient();
  const p = await unProduit("REF-A", 5, 5000);
  return creerDevis({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 2, ...l }] });
}

describe("Marge commerciale", () => {
  it("menu de 1,43 à 10, croissant", () => {
    expect([COEFFICIENTS[0], COEFFICIENTS.at(-1)]).toEqual([1.43, 10]);
    expect([...COEFFICIENTS].sort((a, b) => a - b)).toEqual(COEFFICIENTS);
    expect(libelleCoefficient(1.43)).toBe("× 1,43 (30 %)");
    expect(prixAvecCoefficient(1890, 1.43)).toBe(2703);
  });

  it("le prix de vente est l'achat × le coefficient, quel que soit le prix envoyé", async () => {
    const d = await devis({ prixAchatHT: 1890, coefficient: 1.43, prixUnitaireHT: 1, provenance: "NPS" });
    const l = (await detailDevis(d.id))!.lignes[0];
    expect(l).toMatchObject({ prixAchatHT: 1890, coefficient: 1.43, prixUnitaireHT: 2703, provenance: "NPS", remisePct: 0 });
    expect(d.totalHT).toBe(5406);
  });

  it("sans coefficient : prix catalogue, ou prix libre", async () => {
    expect((await devis({ prixAchatHT: 2500 })).totalHT).toBe(10000);
    await viderBase();
    expect((await devis({ prixUnitaireHT: 4200 })).totalHT).toBe(8400);
  });

  it("refuse une marge hors liste ou sans prix d'achat", async () => {
    await expect(devis({ prixAchatHT: 1000, coefficient: 1.2 })).rejects.toThrow(/Marge invalide/);
    await viderBase();
    await expect(devis({ coefficient: 2 })).rejects.toThrow(/prix d'achat/);
    await viderBase();
    await expect(devis({ prixAchatHT: 0, coefficient: 2 })).rejects.toThrow(/prix d'achat/);
  });

  it("modifiable, et le prix obtenu suit en commande et en facture", async () => {
    const d = await devis({ prixAchatHT: 1000, coefficient: 2 });
    const produitId = (await detailDevis(d.id))!.lignes[0].produitId;
    await modifierDevis(d.id, { lignes: [{ produitId, quantite: 1, prixAchatHT: 1000, coefficient: 3 }] });
    const cmd = await passerEnCommande(d.id);
    expect(cmd.totalHT).toBe(3000);

    const d2 = await creerDevis({ clientId: d.clientId, lignes: [{ produitId, quantite: 1, prixAchatHT: 1000, coefficient: 2.5 }] });
    await changerStatut(d2.id, "ACCEPTE");
    const f = await convertirEnFacture(d2.id);
    expect((await db.ligneFacture.findFirstOrThrow({ where: { factureId: f.id } })).prixUnitaireHT).toBe(2500);
  });
});

describe("Impression du devis sans référence", () => {
  it("retire la référence de la désignation", () => {
    expect(designationSansReference("Filtre à huile", "FILT-HU7008Z")).toBe("Filtre à huile");
    expect(designationSansReference("Disque avant 09.A827.10", "09A82710")).toBe("Disque avant");
    expect(designationSansReference("Rotule (réf. SAFA-77)", "safa-77")).toBe("Rotule");
    expect(designationSansReference("SAFA77 - Rotule droite", "SAFA-77")).toBe("Rotule droite");
  });

  it("remplace une désignation qui n'est que la référence, garde le reste", () => {
    expect(designationSansReference("SAFA 77", "SAFA-77")).toBe("Pièce automobile");
    expect(designationSansReference("", "X-1")).toBe("Pièce automobile");
    expect(designationSansReference("Ampoule H7 (x2)", "H7")).toBe("Ampoule H7 (x2)");
    expect(designationSansReference("Kit 12345678 complet", "1234")).toBe("Kit 12345678 complet");
  });
});

describe("Documents du client sans référence", () => {
  it("lignes imprimées : aucun champ confidentiel", async () => {
    const d = await devis({ prixAchatHT: 1890, coefficient: 2, provenance: "NPS" });
    const lignes = lignesClient((await detailDevis(d.id))!.lignes);
    expect(Object.keys(lignes[0]).sort()).toEqual(["designation", "prixUnitaireHT", "quantite", "remisePct", "tauxTva"]);
    expect(JSON.stringify(lignes)).not.toMatch(/REF-A|NPS|1890/); // désignation de test : « Pièce REF-A »
  });

  it("suivi public : ni référence ni prix", async () => {
    const c = await unClient();
    const p = await unProduit("REF-A", 5, 5000);
    const cmd = await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 2 }] });
    const suivi = await commandeParJeton(cmd.jetonSuivi);
    expect(suivi!.lignes).toEqual([{ designation: "Pièce", quantite: 2 }]);
    expect(JSON.stringify(suivi)).not.toMatch(/REF-A|5000/);
    expect(await commandeParJeton("inconnu")).toBeNull();
  });
});

describe("Marge dans les commandes", () => {
  const commande = async (l: { prixAchatHT?: number; coefficient?: number; prixUnitaireHT?: number }) => {
    const c = await unClient();
    const p = await unProduit("REF-A", 5, 5000);
    return creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 2, ...l }] });
  };
  const ligne = (commandeId: string) => db.ligneCommande.findFirstOrThrow({ where: { commandeId } });

  it("même calcul que le devis, sans coefficient : prix catalogue", async () => {
    const cmd = await commande({ prixAchatHT: 1890, coefficient: 1.43, prixUnitaireHT: 1 });
    expect(cmd.totalHT).toBe(5406);
    expect(await ligne(cmd.id)).toMatchObject({ prixAchatHT: 1890, coefficient: 1.43, prixUnitaireHT: 2703, remisePct: 0 });
    await viderBase();
    expect((await commande({})).totalHT).toBe(10000);
  });

  it("refuse une marge hors bornes ou sans prix d'achat", async () => {
    await expect(commande({ prixAchatHT: 1000, coefficient: 11 })).rejects.toThrow(/Marge invalide/);
    await viderBase();
    await expect(commande({ coefficient: 2 })).rejects.toThrow(/prix d'achat/);
  });

  it("conservée du devis à la commande, et dans une commande dupliquée", async () => {
    const d = await devis({ prixAchatHT: 1890, coefficient: 2.5, provenance: "NPS" });
    const cmd = await passerEnCommande(d.id);
    expect(await ligne(cmd.id)).toMatchObject({ prixAchatHT: 1890, coefficient: 2.5, prixUnitaireHT: 4725, provenance: "NPS" });
    const copie = await dupliquerCommande(cmd.id);
    expect(copie.totalHT).toBe(cmd.totalHT);
    expect(await ligne(copie.id)).toMatchObject({ prixAchatHT: 1890, coefficient: 2.5, prixUnitaireHT: 4725 });
  });

  it("la facture reprend le prix de la commande", async () => {
    const cmd = await commande({ prixAchatHT: 1000, coefficient: 3 });
    expect((await facturerCommande(cmd.id)).totalHT).toBe(6000);
  });
});
