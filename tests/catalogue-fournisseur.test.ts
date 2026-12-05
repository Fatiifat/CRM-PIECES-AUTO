import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { importerCatalogue, lireCatalogueTechnikit, rechercherCatalogue, type FeuilleExcel } from "@/services/catalogue-fournisseur";
import { viderBase } from "./helpers";

beforeEach(viderBase);

// Extrait du vrai fichier tarif Technikit (même disposition : titre, en-tête en ligne 2, données ensuite)
const FICHIER: FeuilleExcel[] = [
  {
    feuille: "RECAP",
    lignes: [
      { n: 1, c: { A: "TARIF TECHNIKIT COMPLET au 01-12-2026" } },
      { n: 2, c: { A: "FAMILLES", B: "REF", C: "LIBELLE", D: "GENCODE", E: "TARIF", F: "CR", G: "OBS", H: "REMPLACE PAR" } },
      { n: 3, c: { A: "PLAQUETTES", B: "PF0001", C: "PLAQUETTE DE FREIN TECHNIKIT", D: "3700561024770", E: "29.219999999999999", F: "TKPF" } },
      { n: 4, c: { A: "AMORTISSEURS", B: "AM002AVGD", C: "AMORTISSEUR TECHNIKIT", D: "3700561033833", E: "55.6", F: "TKAMO" } },
      { n: 5, c: { A: "CABLES", B: "CE001", C: "CABLE EMBRAYAGE TECHNIKIT", E: "48.535380000000004", G: "ARRET DE GAMME", H: "ce002" } },
      { n: 6, c: { A: "PLAQUETTES", B: "PF0001", C: "DOUBLON", E: "1" } },
      { n: 7, c: { A: "BEG", B: "BEG35", C: "BALAI ESSUIE-GLACE AVANT 350MM (X1)", E: "" } },
    ],
  },
  {
    feuille: "PLAQUETTES",
    lignes: [
      { n: 1, c: { A: "PLAQUETTES" } },
      { n: 2, c: { A: "REF", B: "LIBELLE", C: "GENCODE", D: "TARIF", E: "POIDS", F: "EQUIV DELPHI", G: "EQUIV TRW", H: "CR" } },
      { n: 3, c: { A: "PF0001", B: "PLAQUETTE", C: "3700561024770", D: "29.22", E: "0.87", F: "LP565", G: "GDB1330", H: "TKPF" } },
    ],
  },
  {
    feuille: "AMORTISSEURS",
    lignes: [
      { n: 2, c: { A: "REF", B: "LIBELLE", D: "TARIF", E: "PRINCIPALES AFFECTIONS", F: "POSITION", H: "KYB1" } },
      { n: 3, c: { A: "AM002AVGD", B: "AMORTISSEUR", D: "55.6", E: "RENAULT CLIO II", F: "AVT", H: "633708" } },
    ],
  },
  {
    // Deux tableaux côte à côte : le second commence à sa propre colonne « REF »
    feuille: "BEG",
    lignes: [
      { n: 2, c: { A: "REF", B: "LIBELLE", E: "VALEO", I: "REF", J: "LIBELLE", M: "VALEO" } },
      { n: 3, c: { A: "CE001", E: "578500", I: "AM002AVGD", M: "579738" } },
    ],
  },
];

describe("Catalogue fournisseur (Safa / Technikit)", () => {
  it("lit le tarif : prix d'achat en centimes, équivalences, véhicules, arrêt de gamme", () => {
    const { articles, alertes } = lireCatalogueTechnikit(FICHIER);
    expect(articles.map((a) => a.reference)).toEqual(["PF0001", "AM002AVGD", "CE001"]);
    expect(alertes).toEqual(["BEG35 : tarif absent ou invalide, pièce ignorée."]);
    const [pf, am, ce] = articles;
    expect(pf).toMatchObject({ marque: "Technikit", famille: "PLAQUETTES", gencode: "3700561024770", prixAchatHT: 2922, equivalences: ["DELPHI LP565", "TRW GDB1330"] });
    expect(am).toMatchObject({ prixAchatHT: 5560, vehicules: "RENAULT CLIO II", equivalences: ["KYB1 633708", "VALEO 579738"] });
    expect(ce).toMatchObject({ prixAchatHT: 4854, observation: "ARRET DE GAMME", remplacePar: "CE002", equivalences: ["VALEO 578500"] });
  });

  it("importe, retrouve par réf., code-barres, autre marque ou véhicule, et garde le stock fournisseur", async () => {
    const { articles } = lireCatalogueTechnikit(FICHIER);
    expect(await importerCatalogue("SAFA", articles)).toEqual({ avant: 0, apres: 3 });

    expect((await rechercherCatalogue("pf 0001"))[0]).toMatchObject({ reference: "PF0001", fournisseur: "SAFA", correspondance: null });
    expect((await rechercherCatalogue("3700561033833"))[0].reference).toBe("AM002AVGD");
    expect((await rechercherCatalogue("gdb-1330"))[0]).toMatchObject({ reference: "PF0001", correspondance: "TRW GDB1330" });
    expect((await rechercherCatalogue("amortisseur clio")).map((a) => a.reference)).toEqual(["AM002AVGD"]);
    expect(await rechercherCatalogue("introuvable")).toEqual([]);

    // Quantité venue du fichier de stock (SFTP) : conservée quand le tarif est réimporté
    await db.articleFournisseur.updateMany({ where: { reference: "PF0001" }, data: { quantite: 12 } });
    expect(await importerCatalogue("SAFA", articles.slice(0, 2))).toEqual({ avant: 3, apres: 2 });
    expect((await rechercherCatalogue("PF0001"))[0].quantite).toBe(12);
    expect(await rechercherCatalogue("CE001")).toEqual([]); // retirée du fichier = retirée du catalogue

    await expect(importerCatalogue("INCONNU", articles)).rejects.toThrow(/inconnu/);
    await expect(importerCatalogue("SAFA", [])).rejects.toThrow(/Aucune pièce/);
  });
});
