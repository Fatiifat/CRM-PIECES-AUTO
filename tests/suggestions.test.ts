import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { creerCommande } from "@/services/commandes";
import { creerDevis } from "@/services/devis";
import { facturerCommande } from "@/services/factures";
import { tracer } from "@/services/journal";
import { NB_SUGGESTIONS, rechercherDocuments, rechercherSources, SOURCES_EXTERNES, suggestions } from "@/services/suggestions";
import { creerAvoir, creerRetour } from "@/services/apres-vente";
import { unClient, unProduit, viderBase } from "./helpers";

beforeEach(viderBase);

async function jeuDeDonnees() {
  const c = await unClient("Dupont Jean");
  const p = await unProduit("PLAQ-123", 20, 1000);
  const cmd = await creerCommande({ clientId: c.id, referenceClient: "WEB-77", lignes: [{ produitId: p.id, quantite: 1 }] });
  const f = await facturerCommande(cmd.id);
  const d = await creerDevis({ clientId: c.id, lignes: [{ produitId: p.id, quantite: 1 }] });
  return { c, p, cmd, f, d };
}
const titres = async (...a: Parameters<typeof suggestions>) => (await suggestions(...a)).map((s) => s.titre);

describe("Suggestions des recherches", () => {
  it("rien avant 2 caractères, sauf la liste des plus récents (saisie vide)", async () => {
    const { f } = await jeuDeDonnees();
    expect(await suggestions("factures", "F")).toEqual([]);
    expect(await titres("factures", "")).toEqual([f.numero]);
  });

  it("factures : par n° (2 chiffres suffisent) ou par client, quelle que soit la casse", async () => {
    const { f } = await jeuDeDonnees();
    expect(await titres("factures", "00")).toEqual([f.numero]);
    expect(await titres("factures", "fa")).toEqual([f.numero]);
    expect(await titres("factures", "dupont")).toEqual([f.numero]);
    expect(await titres("factures", "zz")).toEqual([]);
    const s = (await suggestions("factures", "du"))[0];
    expect(s).toMatchObject({ id: f.id, valeur: f.numero });
    expect(s.detail).toContain("DUPONT JEAN");
  });

  it("devis, commandes, clients, produits", async () => {
    const { c, p, cmd, d } = await jeuDeDonnees();
    expect(await titres("devis", "dv")).toEqual([d.numero]);
    expect(await titres("commandes", "web")).toEqual([cmd.numero]);
    expect((await suggestions("clients", "06"))[0]).toMatchObject({ id: c.id, valeur: c.nom });
    expect((await suggestions("produits", "pl"))[0]).toMatchObject({ id: p.id, valeur: "PLAQ-123" });
  });

  it("journal : une ligne par référence", async () => {
    for (let i = 0; i < 3; i++) await tracer(db, { utilisateur: "Anna", action: "PAIEMENT", reference: "FA-1" });
    await tracer(db, { utilisateur: "Anna", action: "AVOIR_CREE", reference: "AV-1" });
    expect((await titres("journal", "")).sort()).toEqual(["AV-1", "FA-1"]);
  });

  it("au plus " + NB_SUGGESTIONS + " propositions", async () => {
    const c = await unClient();
    await db.facture.createMany({
      data: Array.from({ length: 12 }, (_, i) => ({
        numero: `FA-2026-${String(i + 1).padStart(6, "0")}`,
        clientId: c.id,
        clientNom: c.nom,
        dateEcheance: new Date(),
        totalHT: 100,
        totalTVA: 20,
        totalTTC: 120,
      })),
    });
    expect((await suggestions("factures", "fa")).length).toBe(NB_SUGGESTIONS);
  });
});

describe("Recherche du haut : tout le CRM et les API connectées", () => {
  it("trouve clients, commandes, devis, factures, retours et avoirs", async () => {
    const { f } = await jeuDeDonnees();
    const r = await creerRetour({ origine: { factureId: f.id }, motif: "Erreur de montage", quantites: { "PLAQ-123": 1 } });
    const a = await creerAvoir({ factureId: f.id, montantTTC: 100, motif: "Geste commercial" });
    const types = (await rechercherDocuments("dupont")).map((x) => x.type);
    expect([...new Set(types)].sort()).toEqual(["Avoir", "Client", "Commande", "Devis", "Facture", "Retour"]);
    expect((await rechercherDocuments("montage"))[0]).toMatchObject({ type: "Retour", titre: r.numero, href: `/retours/${r.id}` });
    expect((await rechercherDocuments(a.numero))[0].href).toBe(`/avoirs?q=${encodeURIComponent(a.numero)}`);
  });

  it("une API lente ou en panne n'empêche pas les autres de répondre", async () => {
    const sources = [
      { nom: "Fournisseur A", chercher: async (q: string) => [{ type: "", titre: `A-${q}`, detail: "Prix 10 €" }] },
      { nom: "En panne", chercher: async () => Promise.reject(new Error("hors ligne")) },
      { nom: "Lente", chercher: () => new Promise<never>(() => {}) },
    ];
    const debut = Date.now();
    const r = await rechercherSources("plaq", sources, 200);
    expect(r).toEqual([{ type: "Fournisseur A", titre: "A-plaq", detail: "Prix 10 €" }]);
    expect(Date.now() - debut).toBeLessThan(1500);
  });

  it("garde la réponse d'une API 5 min en mémoire : la même recherche répond sans la réinterroger", async () => {
    let appels = 0;
    SOURCES_EXTERNES.push({ nom: "Fournisseur test", chercher: async (q) => (appels++, [{ type: "", titre: `X-${q}`, detail: "" }]) });
    try {
      expect(await rechercherSources("kit distri")).toHaveLength(1);
      expect(await rechercherSources("KIT DISTRI ")).toHaveLength(1);
      expect(appels).toBe(1);
    } finally {
      SOURCES_EXTERNES.pop();
    }
  });
});