import { describe, expect, it } from "vitest";
import { calculerTotaux, montantLigneHT, recapTva, versCentimes } from "@/lib/montants";

describe("Calculs de montants", () => {
  it("calcule une ligne avec quantité et remise", () => {
    // 2 x 45,00 € avec 10 % de remise = 81,00 €
    expect(montantLigneHT({ quantite: 2, prixUnitaireHT: 4500, remisePct: 10, tauxTva: 20 })).toBe(8100);
  });

  it("calcule HT, TVA et TTC sur plusieurs lignes", () => {
    const t = calculerTotaux([
      { quantite: 2, prixUnitaireHT: 4500, remisePct: 10, tauxTva: 20 }, // 81,00
      { quantite: 1, prixUnitaireHT: 1999, remisePct: 0, tauxTva: 20 }, // 19,99
    ]);
    expect(t.totalHT).toBe(10099);
    expect(t.totalTVA).toBe(1620 + 400); // 16,20 + 4,00 (3,998 arrondi)
    expect(t.totalTTC).toBe(10099 + 2020);
  });

  it("regroupe la TVA par taux", () => {
    const r = recapTva([
      { quantite: 1, prixUnitaireHT: 1000, remisePct: 0, tauxTva: 20 },
      { quantite: 1, prixUnitaireHT: 1000, remisePct: 0, tauxTva: 5.5 },
    ]);
    expect(r).toEqual([
      { taux: 20, base: 1000, tva: 200 },
      { taux: 5.5, base: 1000, tva: 55 },
    ]);
  });

  it("convertit une saisie en euros vers des centimes", () => {
    expect(versCentimes("12,50")).toBe(1250);
    expect(versCentimes("1 234.5")).toBe(123450);
    expect(() => versCentimes("abc")).toThrow("Montant invalide");
  });
});
