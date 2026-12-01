import Link from "next/link";
import { notFound } from "next/navigation";
import { creerAvoirAction, recevoirRetourAction, refuserRetourAction } from "@/app/actions/apres-vente";
import { Messages, PageHeader, StatusBadge } from "@/components/ui";
import { db } from "@/lib/db";
import { formatDate, formatDateHeure } from "@/lib/format";
import { formatEuros, versEurosSaisie } from "@/lib/montants";
import { exigerUtilisateur } from "@/lib/auth";

export default async function DetailRetour({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  await exigerUtilisateur();
  const { id } = await params;
  const { erreur, ok } = await searchParams;
  const r = await db.retour.findUnique({
    where: { id },
    include: { client: true, lignes: true, commande: true, facture: true, avoirs: true },
  });
  if (!r) notFound();
  const montantPropose = r.lignes.reduce((s, l) => s + l.quantite * l.prixUnitaireTTC, 0);

  return (
    <div>
      <PageHeader
        retour={{ href: "/retours" }}
        titre={
          <>
            <span className="font-mono">{r.numero}</span> <StatusBadge famille="retour" statut={r.statut} />
          </>
        }
        description={
          <>
            {r.client.nom} · créé le {formatDate(r.createdAt)} par {r.creePar ?? "—"}
            {r.commande && (
              <>
                {" "}
                · commande{" "}
                <Link href={`/commandes/${r.commande.id}`} className="lien font-mono">
                  {r.commande.numero}
                </Link>
              </>
            )}
            {r.facture && (
              <>
                {" "}
                · facture{" "}
                <Link href={`/factures/${r.facture.id}`} className="lien font-mono">
                  {r.facture.numero}
                </Link>
              </>
            )}
          </>
        }
      />
      <Messages erreur={erreur} ok={ok} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="carte space-y-4">
          <p className="text-sm">
            <span className="text-slate-500">Motif :</span> {r.motif}
          </p>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="tableau">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Référence</th>
                  <th>Désignation</th>
                  <th className="text-right">Qté</th>
                  <th className="text-right">PU TTC</th>
                </tr>
              </thead>
              <tbody>
                {r.lignes.map((l, i) => (
                  <tr key={l.id}>
                    <td className="text-slate-400">{i + 1}</td>
                    <td className="font-mono">{l.reference}</td>
                    <td>{l.designation}</td>
                    <td className="text-right">{l.quantite}</td>
                    <td className="text-right tabular-nums">{formatEuros(l.prixUnitaireTTC)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {r.dateReception && (
            <p className="text-sm text-slate-600">
              Reçu le {formatDateHeure(r.dateReception)} · {r.remisEnStock ? "remis en stock" : "non remis en stock"}
            </p>
          )}
        </section>

        <aside className="space-y-4">
          {r.statut === "DEMANDE" && (
            <section className="carte space-y-3">
              <h2>Réception</h2>
              <form action={recevoirRetourAction.bind(null, r.id)} className="space-y-3">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="stock" defaultChecked className="h-4 w-4 accent-[#F0763A]" />
                  Remettre les pièces en stock (revendables)
                </label>
                <button className="btn-succes w-full">Pièces reçues</button>
              </form>
              <form action={refuserRetourAction.bind(null, r.id)}>
                <button className="btn-danger w-full">Refuser le retour</button>
              </form>
            </section>
          )}
          {r.statut === "RECU" && (
            <section className="carte space-y-3">
              <h2>Avoir</h2>
              {r.avoirs.map((a) => (
                <p key={a.id} className="flex justify-between text-sm">
                  <span className="font-mono">{a.numero}</span>
                  <span className="tabular-nums">{formatEuros(a.montantTTC)}</span>
                </p>
              ))}
              {r.avoirs.length === 0 && (
                <form action={creerAvoirAction} className="space-y-2">
                  <input type="hidden" name="retourId" value={r.id} />
                  <input type="hidden" name="retour" value={`/retours/${r.id}`} />
                  <label className="block">
                    <span className="label">Montant TTC (€)</span>
                    <input name="montant" defaultValue={versEurosSaisie(montantPropose)} className="input" />
                  </label>
                  <input type="hidden" name="motif" value={`Retour ${r.numero} — ${r.motif}`} />
                  <button className="btn-primaire w-full">Émettre l'avoir</button>
                </form>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
