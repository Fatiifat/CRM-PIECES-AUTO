import { beforeEach, describe, expect, it } from "vitest";
import { motsRecherche, normaliserRecherche } from "@/lib/recherche";
import { ajouterVehicule, creerClient, rechercherClients } from "@/services/clients";
import { creerDevis, listerDevis } from "@/services/devis";
import { creerProduit, rechercherProduits } from "@/services/produits";
import { suggestions } from "@/services/suggestions";
import { viderBase } from "./helpers";

beforeEach(viderBase);

const refs = async (q: string) => (await rechercherProduits(q)).map((p) => p.reference);

describe("Recherche sans contrainte (accents, majuscules, espaces, tirets)", () => {
  it("normalise la saisie", () => {
    expect(normaliserRecherche("  Frein-AV  Clio ")).toBe("freinavclio");
    expect(normaliserRecherche("ÉLOÏSE Bœuf")).toBe("eloisebo" + "euf");
    expect(motsRecherche("Tec-PF  0009 tec-pf")).toEqual(["tecpf", "0009"]);
  });

  it("pièces : accents, majuscules et séparateurs ne bloquent plus", async () => {
    const base = { prixAchatHT: 100, prixVenteHT: 200 };
    await creerProduit({ ...base, reference: "TECPF0009", designation: "PLAQUETTE DE FREIN TECHNIKIT", compatibilite: "Clio III" });
    await creerProduit({ ...base, reference: "PLAQ-123", designation: "Disque frein arrière", categorie: "Freinage" });
    await creerProduit({ ...base, reference: "NEON499", designation: "Lampe éclairage H7" });

    expect(await refs("tec pf 0009")).toEqual(["TECPF0009"]);
    expect(await refs("tecpf-0009")).toEqual(["TECPF0009"]);
    expect(await refs("plaq123")).toEqual(["PLAQ-123"]);
    expect(await refs("ARRIERE")).toEqual(["PLAQ-123"]);
    expect(await refs("arrière")).toEqual(["PLAQ-123"]);
    expect(await refs("ECLAIRAGE")).toEqual(["NEON499"]);
    expect(await refs("Éclairage")).toEqual(["NEON499"]);
    expect(await refs("fréin")).toEqual(["PLAQ-123", "TECPF0009"]);
    // plusieurs mots : tous doivent être trouvés, dans n'importe quel champ
    expect(await refs("plaquette clio")).toEqual(["TECPF0009"]);
    expect(await refs("plaquette golf")).toEqual([]);
  });

  it("clients : nom accentué, téléphone avec séparateurs, immatriculation sans tirets", async () => {
    const c = await creerClient({ nom: "Éloïse Bérénice", telephone: "06.12.34.56.78", ville: "Tourcoing" });
    await ajouterVehicule(c.id, { marque: "Renault", modele: "Clio", immatriculation: "EF-456-GH" });
    await creerClient({ nom: "Martin Paul", telephone: "0700000000" });
    const noms = async (q: string) => (await rechercherClients(q)).map((x) => x.nom);

    for (const q of ["eloise", "ELOISE", "bérénice", "Berenice eloise", "06 12 34", "0612", "ef456", "ef 456 gh", "clio", "tourcoing"]) {
      expect(await noms(q), q).toEqual(["ÉLOÏSE BÉRÉNICE"]);
    }
  });

  it("documents : par client ou véhicule, sans accents (listes et suggestions)", async () => {
    const c = await creerClient({ nom: "Hélène Dupré" });
    const v = await ajouterVehicule(c.id, { marque: "Peugeot", modele: "208", immatriculation: "AB-123-CD" });
    const p = await creerProduit({ reference: "F1", designation: "Filtre", prixAchatHT: 1, prixVenteHT: 2 });
    const d = await creerDevis({ clientId: c.id, vehiculeId: v.id, lignes: [{ produitId: p.id, quantite: 1 }] });

    for (const q of ["helene", "DUPRE", "ab123", "peugeot 208", d.numero.toLowerCase().replace(/-/g, " ")]) {
      expect((await listerDevis({ q })).map((x) => x.id), q).toEqual([d.id]);
      expect((await suggestions("devis", q)).map((x) => x.id), q).toEqual([d.id]);
    }
    expect(await listerDevis({ q: "renault" })).toEqual([]);
  });
});
