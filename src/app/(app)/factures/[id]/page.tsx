import Link from "next/link";
import { notFound } from "next/navigation";
import { paiementAction } from "@/app/actions/factures";
import { BadgePaiement, LienRetour, Messages, StatusBadge } from "@/components/ui";
import { formatDate, formatDateHeure } from "@/lib/format";
import { formatEuros, resteAPayer, versEurosSaisie } from "@/lib/montants";
import { detailFacture, MODES_PAIEMENT } from "@/services/factures";
import { exigerUtilisateur } from "@/lib/auth";

export default async function DetailFacture({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  await exigerUtilisateur();
  const { id } = await params;
  const { erreur, ok } = await searchParams;
  const f = await detailFacture(id);
  if (!f) notFound();
  const reste = resteAPayer(f);
  const totalAvoirs = f.avoirs.reduce((s, a) => s + a.montantTTC, 0);

  return (
    <div className="space-y-6">
      <div>
        <LienRetour href="/factures">Factures</LienRetour>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-3">
            Facture {f.numero} <BadgePaiement statut={f.statutPaiement} />
          </h1>
          <div className="flex flex-wrap gap-2">
            <Link href={`/retours/nouveau?factureId=${f.id}`} className="btn-secondaire">
              Retour
            </Link>
            <Link href={`/avoirs?factureId=${f.id}`} className="btn-secondaire">
              Avoir
            </Link>
            <Link href={`/impression/facture/${f.id}`} target="_blank" className="btn-primaire">
              Imprimer / PDF
            </Link>
          </div>
        </div>
        <p className="mt-1 text-sm text-slate-500">
          Client :{" "}
          <Link href={`/clients/${f.clientId}`} className="lien">
            {f.clientNom}
          </Link>{" "}
          · émise le {formatDate(f.dateEmission)} · échéance {formatDate(f.dateEcheance)} ·{" "}
          {f.devis ? (
            <Link href={`/devis/${f.devis.id}`} className="lien">
              devis {f.devis.numero}
            </Link>
          ) : f.commande ? (
            <Link href={`/commandes/${f.commande.id}`} className="lien">
              commande {f.commande.numero}
            </Link>
          ) : null}
        </p>
      </div>
      <Messages erreur={erreur} ok={ok} />

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="carte overflow-x-auto p-0 lg:col-span-2">
          <table className="tableau">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Désignation</th>
                <th>Provenance</th>
                <th className="text-right">Qté</th>
                <th className="text-right">PU HT</th>
                <th className="text-right">Remise</th>
                <th className="text-right">Total HT</th>
              </tr>
            </thead>
            <tbody>
              {f.lignes.map((l) => (
                <tr key={l.id}>
                  <td className="font-mono">{l.reference}</td>
                  <td>{l.designation}</td>
                  <td>
                    <StatusBadge famille="provenance" statut={l.provenance} />
                  </td>
                  <td className="text-right">{l.quantite}</td>
                  <td className="text-right">{formatEuros(l.prixUnitaireHT)}</td>
                  <td className="text-right">{l.remisePct ? `${l.remisePct} %` : ""}</td>
                  <td className="text-right">{formatEuros(l.totalHT)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="ml-auto max-w-xs space-y-1 p-4 text-sm">
            <div className="flex justify-between">
              <dt>Total HT</dt>
              <dd>{formatEuros(f.totalHT)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>TVA</dt>
              <dd>{formatEuros(f.totalTVA)}</dd>
            </div>
            <div className="flex justify-between border-t pt-1 text-base font-bold">
              <dt>Total TTC</dt>
              <dd>{formatEuros(f.totalTTC)}</dd>
            </div>
          </dl>
        </section>

        <section className="carte space-y-3">
          <h2>Paiement</h2>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between">
              <dt>Déjà payé</dt>
              <dd>{formatEuros(f.montantPaye)}</dd>
            </div>
            {totalAvoirs > 0 && (
              <div className="flex justify-between">
                <dt>Avoirs</dt>
                <dd>{formatEuros(totalAvoirs)}</dd>
              </div>
            )}
            <div className="flex justify-between font-bold">
              <dt>Reste à payer</dt>
              <dd>{formatEuros(reste)}</dd>
            </div>
            {f.datePaiement && (
              <p className="text-xs text-slate-500">
                Dernier paiement : {formatDateHeure(f.datePaiement)} ({f.modePaiement})
              </p>
            )}
          </dl>
          {reste > 0 && (
            <form action={paiementAction.bind(null, f.id)} className="space-y-2 border-t border-slate-100 pt-3">
              <label className="block">
                <span className="label">Montant encaissé (€)</span>
                <input name="montant" defaultValue={versEurosSaisie(reste)} required className="input" />
              </label>
              <label className="block">
                <span className="label">Mode</span>
                <select name="mode" className="input">
                  {MODES_PAIEMENT.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <button className="btn-succes w-full">Enregistrer le paiement</button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
