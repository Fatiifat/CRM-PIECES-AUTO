import { notFound, redirect } from "next/navigation";
import { FormulaireDevis } from "@/components/FormulaireDevis";
import { LienRetour } from "@/components/ui";
import { disponible, quantitesReservees } from "@/services/reservations";
import { detailDevis, STATUTS_OUVERTS, type StatutDevis } from "@/services/devis";
import { exigerUtilisateur } from "@/lib/auth";

export default async function ModifierDevis({ params }: { params: Promise<{ id: string }> }) {
  await exigerUtilisateur();
  const { id } = await params;
  const d = await detailDevis(id);
  if (!d) notFound();
  if (!STATUTS_OUVERTS.includes(d.statut as StatutDevis)) {
    redirect(`/devis/${id}?erreur=${encodeURIComponent("Ce devis ne peut plus être modifié.")}`);
  }
  const reserve = await quantitesReservees(d.lignes.flatMap((l) => l.produitId ?? []));
  return (
    <div>
      <LienRetour href={`/devis/${id}`}>Retour au devis</LienRetour>
      <h1 className="mb-4">
        Modifier {d.numero} — {d.client.nom}
      </h1>
      <FormulaireDevis
        devisId={d.id}
        clientId={d.clientId}
        vehiculeIdInitial={d.vehiculeId}
        vehicules={d.client.vehicules.map((v) => ({
          id: v.id,
          libelle: `${v.marque} ${v.modele}${v.immatriculation ? ` — ${v.immatriculation}` : ""}`,
        }))}
        lignesInitiales={d.lignes.map((l) => ({
          produitId: l.produitId,
          reference: l.reference,
          designation: l.designation,
          stock: l.produit ? disponible(l.produit.stock, reserve[l.produit.id]) : 0,
          prixFournisseurs: Object.fromEntries((l.produit?.prixFournisseurs ?? []).map((x) => [x.fournisseur, x.prixAchatHT])),
          quantite: l.quantite,
          prixAchatStock: l.produit?.prixAchatHT ?? 0,
          prixCatalogueHT: l.produit?.prixVenteHT ?? null,
          prixAchatHT:
            l.prixAchatHT ??
            ((l.provenance === "STOCK"
              ? l.produit?.prixAchatHT
              : l.produit?.prixFournisseurs.find((x) => x.fournisseur === l.provenance)?.prixAchatHT) ||
              null),
          coefficient: l.coefficient,
          // Anciens devis : la remise (supprimée) est intégrée au prix unitaire
          prixUnitaireHT: Math.round(l.prixUnitaireHT * (1 - l.remisePct / 100)),
          remisePct: 0,
          tauxTva: l.tauxTva,
          provenance: l.provenance,
        }))}
      />
    </div>
  );
}
