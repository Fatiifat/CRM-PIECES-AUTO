import Link from "next/link";
import { effectuerRemboursementAction } from "@/app/actions/apres-vente";
import { Filtres, Messages, PageHeader, StatusBadge, Vide } from "@/components/ui";
import { STATUTS } from "@/config/statuts";
import { db } from "@/lib/db";
import { formatDate, formatDateHeure } from "@/lib/format";
import { formatEuros } from "@/lib/montants";
import { exigerUtilisateur } from "@/lib/auth";

export default async function Remboursements({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string; statut?: string }> }) {
  await exigerUtilisateur();
  const { erreur, ok, statut } = await searchParams;
  const liste = await db.remboursement.findMany({
    where: statut ? { statut } : {},
    include: { client: true, avoir: { select: { numero: true } }, commande: { select: { id: true, numero: true } } },
    orderBy: [{ statut: "asc" }, { createdAt: "desc" }],
    take: 200,
  });

  return (
    <div>
      <PageHeader titre="Remboursements" description="Créés depuis un avoir. Cliquez sur « Effectué » une fois le client remboursé." />
      <Messages erreur={erreur} ok={ok} />
      <Filtres base="/remboursements" actif={statut} options={Object.entries(STATUTS.remboursement).map(([v, d]) => ({ valeur: v, label: d.libelle }))} />
      <div className="carte overflow-x-auto p-0">
        {liste.length === 0 ? (
          <Vide>Aucun remboursement.</Vide>
        ) : (
          <table className="tableau">
            <thead>
              <tr>
                <th>N°</th>
                <th>Créé le</th>
                <th>Client</th>
                <th>Avoir / commande</th>
                <th>Mode</th>
                <th className="text-right">Montant</th>
                <th>Statut</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {liste.map((r) => (
                <tr key={r.id}>
                  <td className="font-mono font-semibold">{r.numero}</td>
                  <td>{formatDate(r.createdAt)}</td>
                  <td>{r.client.nom}</td>
                  <td className="font-mono text-xs">
                    {r.avoir?.numero}
                    {r.commande && (
                      <Link href={`/commandes/${r.commande.id}`} className="lien block">
                        {r.commande.numero}
                      </Link>
                    )}
                  </td>
                  <td>{r.mode}</td>
                  <td className="text-right font-medium tabular-nums">{formatEuros(r.montant)}</td>
                  <td>
                    <StatusBadge famille="remboursement" statut={r.statut} />
                    {r.dateEffectue && <span className="block text-xs text-slate-500">{formatDateHeure(r.dateEffectue)}</span>}
                  </td>
                  <td className="text-right">
                    {r.statut === "A_EFFECTUER" && (
                      <form action={effectuerRemboursementAction.bind(null, r.id)}>
                        <button className="btn-succes h-8 px-3 text-xs">Effectué</button>
                      </form>
                    )}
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
