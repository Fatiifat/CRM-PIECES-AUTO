import { notFound } from "next/navigation";
import { DocumentImprime } from "@/components/DocumentImprime";
import { exigerUtilisateur } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { designationSansReference } from "@/lib/impression";
import { detailDevis } from "@/services/devis";

export default async function ImpressionDevis({ params }: { params: Promise<{ id: string }> }) {
  await exigerUtilisateur();
  const { id } = await params;
  const d = await detailDevis(id);
  if (!d) notFound();
  const c = d.client;
  const v = d.vehicule;

  return (
    <DocumentImprime
      titre="Devis"
      sansReference
      numero={d.numero}
      date={d.createdAt}
      infos={[["Valable jusqu'au", formatDate(d.dateValidite)]]}
      clientNom={c.entreprise ? `${c.entreprise} — ${c.nom}` : c.nom}
      clientAdresse={[c.adresse, [c.codePostal, c.ville].filter(Boolean).join(" ")].filter(Boolean).join("\n")}
      vehicule={v ? `${v.marque} ${v.modele}${v.annee ? ` (${v.annee})` : ""}${v.immatriculation ? ` — ${v.immatriculation}` : ""}${v.vin ? ` — VIN ${v.vin}` : ""}` : null}
      // Ni référence, ni fournisseur, ni prix d'achat, ni marge ne doivent atteindre la page imprimée
      lignes={d.lignes.map((l) => ({
        reference: "",
        designation: designationSansReference(l.designation, l.reference),
        quantite: l.quantite,
        prixUnitaireHT: l.prixUnitaireHT,
        remisePct: l.remisePct,
        tauxTva: l.tauxTva,
      }))}
      totalHT={d.totalHT}
      totalTVA={d.totalTVA}
      totalTTC={d.totalTTC}
      piedDePage={`Devis gratuit, valable jusqu'au ${formatDate(d.dateValidite)}. Bon pour accord (date et signature) :`}
    />
  );
}
