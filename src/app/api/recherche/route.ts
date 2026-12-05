import { NextResponse } from "next/server";
import { utilisateurCourant } from "@/lib/auth";
import { formatEuros } from "@/lib/montants";
import { disponible, quantitesReservees } from "@/services/reservations";
import { prixFournisseursPar, rechercherProduits, trouverParCode } from "@/services/produits";
import { rechercherDocuments, rechercherSources } from "@/services/suggestions";
import { rechercherCatalogue, type ResultatCatalogue } from "@/services/catalogue-fournisseur";
import { libelleStatut } from "@/config/statuts";
import { formatDateHeure } from "@/lib/format";

/** « Technikit · achat 29,22 € HT · équiv. TRW GDB1330 · stock 12 (05/12 08:00) · arrêt de gamme → PF0100 » */
function detailCatalogue(a: ResultatCatalogue): string {
  return [
    a.marque,
    `achat ${formatEuros(a.prixAchatHT)} HT`,
    a.correspondance && `équiv. ${a.correspondance}`,
    a.quantite != null && `stock ${a.quantite}${a.majStock ? ` (${formatDateHeure(a.majStock)})` : ""}`,
    a.observation && `${a.observation.toLowerCase()}${a.remplacePar ? ` → ${a.remplacePar}` : ""}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

// Recherche globale (barre du haut : pièces, clients, tous les documents, API connectées)
// et recherche de produits (formulaire de devis : ?type=produits)
export async function GET(req: Request) {
  const u = await utilisateurCourant();
  if (!u || u.doitChangerMotDePasse) return NextResponse.json({ erreur: "Non connecté" }, { status: 401 });
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();

  // Scan douchette : correspondance exacte sur code-barres ou référence
  if (url.searchParams.get("type") === "code") {
    const produit = await trouverParCode(q);
    if (!produit) return NextResponse.json({ produit: null });
    const [prix, reserve] = await Promise.all([prixFournisseursPar([produit.id]), quantitesReservees([produit.id])]);
    const stock = disponible(produit.stock, reserve[produit.id]); // stock vendable
    return NextResponse.json({ produit: { ...produit, stock, prixFournisseurs: prix[produit.id] ?? {} } });
  }

  if (q.length < 2) return NextResponse.json({ resultats: [], produits: [] });

  const [produits, catalogue] = await Promise.all([rechercherProduits(q, { limite: 10 }), rechercherCatalogue(q)]);
  const reserve = await quantitesReservees(produits.map((p) => p.id));
  if (url.searchParams.get("type") === "produits") {
    const prix = await prixFournisseursPar(produits.map((p) => p.id));
    return NextResponse.json({
      produits: produits.map((p) => ({ ...p, stock: disponible(p.stock, reserve[p.id]), prixFournisseurs: prix[p.id] ?? {} })),
      fournisseurs: catalogue,
    });
  }

  // Une seule liste complète : CRM et fournisseurs connectés interrogés en même temps (attente max DELAI_SOURCE_MS)
  const [documents, externes] = await Promise.all([rechercherDocuments(q), rechercherSources(q)]);

  const resultats = [
    ...produits.map((p) => ({
      type: "Pièce",
      titre: `${p.reference} — ${p.designation}`,
      detail: `${p.categorie ? `${p.categorie} · ` : ""}Disponible : ${disponible(p.stock, reserve[p.id])} / ${p.stock}${p.emplacement ? ` · Empl. ${p.emplacement}` : ""} · ${formatEuros(p.prixVenteHT)} HT`,
      href: `/produits/${p.id}`,
    })),
    // Pièces que les fournisseurs peuvent fournir (catalogue importé) : prix d'achat, équivalence trouvée
    ...catalogue.map((a) => ({
      type: libelleStatut("provenance", a.fournisseur),
      titre: `${a.reference} — ${a.designation}`,
      detail: detailCatalogue(a),
    })),
    ...externes,
    ...documents,
  ];
  return NextResponse.json({ resultats });
}
