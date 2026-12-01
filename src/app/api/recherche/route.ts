import { NextResponse } from "next/server";
import { utilisateurCourant } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatEuros } from "@/lib/montants";
import { rechercherClients } from "@/services/clients";
import { disponible, quantitesReservees } from "@/services/reservations";
import { prixFournisseursPar, rechercherProduits, trouverParCode } from "@/services/produits";

// Recherche globale (barre du haut) et recherche de produits (formulaire de devis : ?type=produits)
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

  const produits = await rechercherProduits(q, { limite: 10 });
  const reserve = await quantitesReservees(produits.map((p) => p.id));
  if (url.searchParams.get("type") === "produits") {
    const prix = await prixFournisseursPar(produits.map((p) => p.id));
    return NextResponse.json({ produits: produits.map((p) => ({ ...p, stock: disponible(p.stock, reserve[p.id]), prixFournisseurs: prix[p.id] ?? {} })) });
  }

  const [clients, devis, factures] = await Promise.all([
    rechercherClients(q, 6),
    db.devis.findMany({
      where: { numero: { contains: q.toUpperCase() } },
      include: { client: true },
      take: 5,
    }),
    db.facture.findMany({ where: { numero: { contains: q.toUpperCase() } }, take: 5 }),
  ]);

  const resultats = [
    ...produits.map((p) => ({
      type: "Pièce",
      titre: `${p.reference} — ${p.designation}`,
      detail: `${p.categorie ? `${p.categorie} · ` : ""}Disponible : ${disponible(p.stock, reserve[p.id])} / ${p.stock}${p.emplacement ? ` · Empl. ${p.emplacement}` : ""} · ${formatEuros(p.prixVenteHT)} HT`,
      href: `/produits/${p.id}`,
    })),
    ...clients.map((c) => ({
      type: "Client",
      titre: c.entreprise ? `${c.nom} (${c.entreprise})` : c.nom,
      detail: [c.telephone, ...c.vehicules.map((v) => `${v.marque} ${v.modele} ${v.immatriculation ?? ""}`)]
        .filter(Boolean)
        .join(" · "),
      href: `/clients/${c.id}`,
    })),
    ...devis.map((d) => ({ type: "Devis", titre: d.numero, detail: d.client.nom, href: `/devis/${d.id}` })),
    ...factures.map((f) => ({ type: "Facture", titre: f.numero, detail: f.clientNom, href: `/factures/${f.id}` })),
  ];
  return NextResponse.json({ resultats });
}
