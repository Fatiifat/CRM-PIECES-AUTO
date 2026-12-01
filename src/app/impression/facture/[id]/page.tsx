import { notFound } from "next/navigation";
import { DocumentImprime } from "@/components/DocumentImprime";
import { BOUTIQUE } from "@/config/boutique";
import { exigerUtilisateur } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { formatEuros } from "@/lib/montants";
import { detailFacture } from "@/services/factures";

export default async function ImpressionFacture({ params }: { params: Promise<{ id: string }> }) {
  await exigerUtilisateur();
  const { id } = await params;
  const f = await detailFacture(id);
  if (!f) notFound();
  const v = f.devis?.vehicule ?? f.commande?.vehicule;
  const paiement =
    f.statutPaiement === "PAYEE"
      ? `Facture acquittée le ${formatDate(f.datePaiement)} (${f.modePaiement}).`
      : `Reste à payer : ${formatEuros(f.totalTTC - f.montantPaye)} avant le ${formatDate(f.dateEcheance)}.`;

  return (
    <DocumentImprime
      titre="Facture"
      numero={f.numero}
      date={f.dateEmission}
      infos={[
        ["Échéance", formatDate(f.dateEcheance)],
        f.devis ? ["Réf. devis", f.devis.numero] : ["Réf. commande", f.commande?.numero ?? "—"],
      ]}
      clientNom={f.clientNom}
      clientAdresse={f.clientAdresse}
      vehicule={v ? `${v.marque} ${v.modele}${v.immatriculation ? ` — ${v.immatriculation}` : ""}` : null}
      lignes={f.lignes}
      totalHT={f.totalHT}
      totalTVA={f.totalTVA}
      totalTTC={f.totalTTC}
      piedDePage={`${paiement} ${BOUTIQUE.mentionsFacture}`}
    />
  );
}
