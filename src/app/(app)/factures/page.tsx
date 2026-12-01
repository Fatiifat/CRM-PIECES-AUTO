import Link from "next/link";
import { BadgePaiement, EnTete, Vide } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { formatEuros } from "@/lib/montants";
import { LIBELLES_PAIEMENT, listerFactures } from "@/services/factures";

export default async function PageFactures({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; paiement?: string }>;
}) {
  const { q, paiement } = await searchParams;
  const factures = await listerFactures({ q, statutPaiement: paiement });
  const total = factures.reduce((s, f) => s + f.totalTTC, 0);
  const reste = factures.reduce((s, f) => s + f.totalTTC - f.montantPaye, 0);

  return (
    <div>
      <EnTete titre="Factures" description="Numérotation continue · suivi des encaissements." />
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="N° facture, client…" className="input max-w-md" />
        <select name="paiement" defaultValue={paiement ?? ""} className="input w-auto">
          <option value="">Tous les paiements</option>
          {Object.entries(LIBELLES_PAIEMENT).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button className="btn-secondaire">Filtrer</button>
      </form>
      <p className="mb-2 text-sm text-slate-500">
        {factures.length} facture(s) · {formatEuros(total)} TTC · reste à encaisser {formatEuros(reste)}
      </p>
      <div className="carte overflow-x-auto p-0">
        {factures.length === 0 ? (
          <Vide>Aucune facture. Une facture se crée depuis un devis accepté.</Vide>
        ) : (
          <table className="tableau">
            <thead>
              <tr>
                <th>N°</th>
                <th>Date</th>
                <th>Client</th>
                <th className="text-right">Total TTC</th>
                <th className="text-right">Reste dû</th>
                <th>Échéance</th>
                <th>Paiement</th>
              </tr>
            </thead>
            <tbody>
              {factures.map((f) => (
                <tr key={f.id}>
                  <td>
                    <Link href={`/factures/${f.id}`} className="lien font-medium">
                      {f.numero}
                    </Link>
                  </td>
                  <td>{formatDate(f.dateEmission)}</td>
                  <td>{f.clientNom}</td>
                  <td className="text-right">{formatEuros(f.totalTTC)}</td>
                  <td className="text-right">{formatEuros(f.totalTTC - f.montantPaye)}</td>
                  <td className={f.statutPaiement !== "PAYEE" && f.dateEcheance < new Date() ? "text-red-700" : ""}>
                    {formatDate(f.dateEcheance)}
                  </td>
                  <td>
                    <BadgePaiement statut={f.statutPaiement} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
