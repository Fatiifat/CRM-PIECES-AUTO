import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { aCommander, ajouterAuPanier, blocage, lignesAEnregistrer, prixVente, type LignePanier } from "@/lib/panier";
import { importerCatalogue, type ArticleCatalogue } from "@/services/catalogue-fournisseur";
import { creerCommande } from "@/services/commandes";
import { creerDevis } from "@/services/devis";
import { creerProduit } from "@/services/produits";
import { delaiLivraison, estFerie } from "@/lib/delais";
import { confirmerPiece, rechercherVente, reglerDelai } from "@/services/vente";
import { unClient, unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

const article = (reference: string, equivalences: string[], prixAchatHT = 11500): ArticleCatalogue => ({
  reference,
  marque: "Technikit",
  designation: "JEU 2 DISQUES DE FREIN TECHNIKIT",
  famille: "DISQUES",
  gencode: null,
  prixAchatHT,
  equivalences,
  vehicules: null,
  observation: null,
  remplacePar: null,
});

async function catalogue() {
  await importerCatalogue("SAFA", [
    article("DF0011", ["TRW DF4110", "MINTEX MDC2515C"]),
    article("DF0145", ["TRW DF4110"], 13600),
    article("DF0200", ["TRW DF41107"]),
  ]);
  return creerProduit({ reference: "TECDF0011", designation: "Disque de frein", prixAchatHT: 2875, prixVenteHT: 2875, emplacement: "rdc", categorie: "Freinage" }, 1);
}

describe("Nouvelle vente : recherche magasin + fournisseurs", () => {
  it("réunit la pièce du magasin (TEC…) et celle de Safa sur une seule fiche", async () => {
    const p = await catalogue();
    const { offres } = await rechercherVente("trw df4110");
    const o = offres.find((x) => x.reference === "DF0011")!;
    expect(offres.filter((x) => x.magasin?.produitId === p.id)).toHaveLength(1);
    expect(o).toMatchObject({ lien: "equivalent", equivalentDe: "TRW DF4110", famille: "Disques", magasin: { reference: "TECDF0011", disponible: 1, emplacement: "RDC", prixAchatHT: 2875 } });
    expect(o.fournisseurs).toMatchObject([{ code: "SAFA", reference: "DF0011", tarifHT: 11500, quantite: null }]);
    expect(offres[0].reference).toBe("DF0011"); // servable tout de suite : en premier
  });

  it("référence exacte (magasin ou Safa) : la pièce d'abord, puis ses équivalents stricts", async () => {
    await catalogue();
    for (const q of ["TECDF0011", "df 0011"]) {
      const { offres } = await rechercherVente(q);
      expect(offres.map((o) => [o.reference, o.lien])).toEqual([
        ["DF0011", "exacte"],
        ["DF0145", "equivalent"], // DF0200 (DF41107) n'est pas la même pièce
      ]);
    }
  });

  it("stock réservé par une commande déduit ; pièce du magasin sans fournisseur ; saisie trop courte", async () => {
    const p = await catalogue();
    const c = await unClient();
    await creerCommande({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }] });
    expect((await rechercherVente("DF0011")).offres[0].magasin?.disponible).toBe(0);
    await unProduit("APL-1", 3);
    expect((await rechercherVente("apl1")).offres).toMatchObject([{ reference: "APL-1", lien: "exacte", fournisseurs: [], magasin: { disponible: 3 } }]);
    expect(await rechercherVente("a")).toEqual({ offres: [], total: 0 });
  });
});

describe("Nouvelle vente : mémoire et délais", () => {
  it("« C'est la bonne pièce » : une référence constructeur inconnue est retrouvée ensuite, avec ses équivalents", async () => {
    await catalogue();
    expect((await rechercherVente("402069518R")).offres).toEqual([]);
    await confirmerPiece("40 20 695-18r", "DF0011", true, "Admin");
    await confirmerPiece("402069518R", "DF0011", true); // deux fois : un seul lien
    const { offres } = await rechercherVente("402069518R");
    expect(offres.map((o) => [o.reference, o.lien, o.dejaChoisie])).toEqual([["DF0011", "choisie", true], ["DF0145", "equivalent", false]]);
    expect(offres[0].magasin?.reference).toBe("TECDF0011");
    await confirmerPiece("402069518R", "DF0011", false);
    expect((await rechercherVente("402069518R")).offres).toEqual([]);
    await unProduit("APL-9", 1); // pièce du magasin sans fournisseur
    await confirmerPiece("7701208265", "APL-9", true);
    expect((await rechercherVente("7701208265")).offres).toMatchObject([{ reference: "APL-9", lien: "choisie" }]);
    await expect(confirmerPiece("plaquette", "DF0011", true)).rejects.toThrow(/référence/);
    await expect(confirmerPiece("402069518R", "INCONNUE", true)).rejects.toThrow(/inconnue/);
  });

  it("délai du fournisseur : heure limite, dimanches et jours fériés sautés, heure de Paris", () => {
    const jeudi10h = new Date("2026-12-31T09:00:00Z");
    expect(delaiLivraison({ delaiJours: 0, heureLimite: 11 }, jeudi10h)).toEqual({ libelle: "Aujourd'hui", livraison: "jeu. 31 déc.", colonne: "24h" });
    expect(delaiLivraison({ delaiJours: 0, heureLimite: 10 }, jeudi10h)).toMatchObject({ libelle: "Sous 48 h", livraison: "sam. 2 janv." });
    const samedi = new Date("2027-01-02T09:00:00Z");
    expect(delaiLivraison({ delaiJours: 1, heureLimite: null }, samedi)).toEqual({ libelle: "Sous 48 h", livraison: "lun. 4 janv.", colonne: "48h" });
    expect(delaiLivraison({ delaiJours: 4, heureLimite: null }, jeudi10h)).toMatchObject({ libelle: "Sous 6 jours", colonne: null });
    const feries2027 = ["2027-03-29", "2027-05-06", "2027-05-17", "2027-07-14"];
    expect(feries2027.map((j) => estFerie(new Date(`${j}T12:00:00Z`)))).toEqual([true, true, true, true]);
    expect(estFerie(new Date("2027-03-30T12:00:00Z"))).toBe(false);
    expect(delaiLivraison({ delaiJours: 0, heureLimite: null }, new Date("2026-07-01T22:30:00Z")).livraison).toBe("jeu. 2 juil."); // déjà le 2 à Paris
  });

  it("le délai réglé s'affiche sur les pièces du fournisseur, et rien tant qu'il n'est pas réglé", async () => {
    await catalogue();
    expect((await rechercherVente("DF0011")).offres[0].fournisseurs[0].delai).toBeNull();
    await reglerDelai("SAFA", { delaiJours: 1, heureLimite: 16 });
    expect((await rechercherVente("DF0011")).offres[0].fournisseurs[0]).toMatchObject({ reglage: { delaiJours: 1, heureLimite: 16 }, delai: { libelle: expect.any(String) } });
    await reglerDelai("SAFA", null);
    expect((await rechercherVente("DF0011")).offres[0].fournisseurs[0].delai).toBeNull();
    await expect(reglerDelai("STOCK", { delaiJours: 1, heureLimite: null })).rejects.toThrow(/inconnu/);
    await expect(reglerDelai("SAFA", { delaiJours: -1, heureLimite: null })).rejects.toThrow(/Délai/);
  });
});

const ligne = (c: Partial<LignePanier> = {}): LignePanier => ({
  cle: "STOCK:A",
  produitId: null,
  reference: "A",
  refFournisseur: null,
  designation: "Pièce A",
  quantite: 1,
  provenance: "STOCK",
  prixAchatHT: 1000,
  coefficient: 1.5,
  prixVenteFiche: null,
  tarifHT: null,
  tauxTva: 20,
  disponible: 5,
  ...c,
});

describe("Panier de la vente", () => {
  it("prix de vente : marge sur le prix net, jamais sur le tarif du fournisseur", () => {
    expect(prixVente(ligne())).toBe(1500);
    expect(prixVente(ligne({ prixAchatHT: null, tarifHT: 11500 }))).toBeNull();
    expect(prixVente(ligne({ coefficient: null }))).toBeNull();
    expect(prixVente(ligne({ coefficient: null, prixVenteFiche: 1990 }))).toBe(1990);
  });

  it("cumule la même pièce, sépare magasin et fournisseur, dit ce qui bloque", () => {
    let p = ajouterAuPanier(ajouterAuPanier([], ligne()), ligne());
    expect(p).toMatchObject([{ quantite: 2 }]);
    p = ajouterAuPanier(p, ligne({ cle: "SAFA:A", provenance: "SAFA", refFournisseur: "DF1", prixAchatHT: null }));
    expect(p).toHaveLength(2);
    expect(aCommander(p)).toEqual({ SAFA: [{ reference: "DF1", quantite: 1 }] });
    expect(blocage([], "c")).toMatch(/vide/);
    expect(blocage(p, null)).toMatch(/client/);
    expect(blocage(p, "c")).toMatch(/prix net pour A/);
    expect(blocage([ligne({ coefficient: null })], "c")).toMatch(/marge pour A/);
    expect(blocage([ligne()], "c")).toBeNull();
  });

  it("le panier devient un devis et une commande avec les bons prix et provenances", async () => {
    const produit = await catalogue();
    const c = await unClient();
    const panier = [
      ligne({ produitId: produit.id, reference: "TECDF0011", prixAchatHT: 2875 }),
      ligne({ cle: "SAFA:DF0145", reference: "DF0145", refFournisseur: "DF0145", provenance: "SAFA", prixAchatHT: 3400, quantite: 2 }),
    ];
    const attendu = [
      expect.objectContaining({ reference: "TECDF0011", provenance: "STOCK", prixAchatHT: 2875, prixUnitaireHT: 4313 }),
      expect.objectContaining({ reference: "DF0145", provenance: "SAFA", produitId: null, quantite: 2, prixUnitaireHT: 5100 }),
    ];
    const d = await creerDevis({ clientId: c.id, lignes: lignesAEnregistrer(panier) });
    expect(await db.ligneDevis.findMany({ where: { devisId: d.id } })).toEqual(expect.arrayContaining(attendu));
    const cmd = await creerCommande({ clientId: c.id, lignes: lignesAEnregistrer(panier) });
    expect(await db.ligneCommande.findMany({ where: { commandeId: cmd.id } })).toEqual(expect.arrayContaining(attendu));
    expect(cmd.totalHT).toBe(4313 + 2 * 5100);
  });
});
