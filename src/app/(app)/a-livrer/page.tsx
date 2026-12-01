import Link from "next/link";
import { MapPinOff } from "lucide-react";
import { planifierLivraisonAction, statutCommandeAction } from "@/app/actions/commandes";
import { Messages, PageHeader, StatusBadge, Vide } from "@/components/ui";
import { formatDate, versInputDate } from "@/lib/format";
import { formatEuros } from "@/lib/montants";
import { commandesALivrer, livreursDisponibles } from "@/services/commandes";
import { exigerUtilisateur } from "@/lib/auth";

export default async function ALivrer({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  await exigerUtilisateur();
  const { erreur, ok } = await searchParams;
  const [commandes, livreurs] = await Promise.all([commandesALivrer(), livreursDisponibles()]);
  const aujourdhui = versInputDate(new Date());
  const pretes = commandes.filter((c) => c.statut === "PRETE" || c.statut === "ECHEC_LIVRAISON");
  const enAmont = commandes.filter((c) => c.statut === "NOUVELLE" || c.statut === "EN_PREPARATION");

  return (
    <div>
      <PageHeader
        titre="À livrer"
        description="Commandes en livraison pas encore parties : planifiez le livreur et la date, elles rejoignent sa tournée."
      />
      <Messages erreur={erreur} ok={ok} />

      <section className="mb-8">
        <h2 className="mb-3">Prêtes à partir ({pretes.length})</h2>
        {pretes.length === 0 ? (
          <div className="carte">
            <Vide>Aucune commande prête à livrer.</Vide>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {pretes.map((c) => (
              <article key={c.id} className="carte flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/commandes/${c.id}`} className="lien font-mono text-sm font-semibold">
                      {c.numero}
                    </Link>
                    <p className="truncate text-sm font-medium">{c.client.nom}</p>
                  </div>
                  <StatusBadge famille="commande" statut={c.statut} />
                </div>
                <p className="flex items-start gap-1.5 text-sm text-slate-600">
                  {c.latitude == null && <MapPinOff className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-label="Non localisée" />}
                  {c.adresseLivraison ?? <em className="text-red-600">Adresse manquante</em>}
                </p>
                {c.motifEchec && <p className="rounded-md bg-red-50 px-2.5 py-1.5 text-xs text-red-700">Échec précédent : {c.motifEchec}</p>}
                <p className="text-xs text-slate-500">
                  {c._count.lignes} article(s) · {formatEuros(c.totalTTC)} · {c.client.telephone ?? "pas de téléphone"}
                </p>
                <form action={planifierLivraisonAction.bind(null, c.id)} className="mt-auto grid grid-cols-[1fr_auto] gap-2 border-t border-slate-100 pt-3">
                  <select name="livreur" required defaultValue={c.livreur ?? ""} className="input h-9">
                    <option value="" disabled>
                      Livreur…
                    </option>
                    {livreurs.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                  <input type="date" name="date" required defaultValue={aujourdhui} className="input h-9 w-36" />
                  <button className="btn-primaire col-span-2 h-9">Planifier</button>
                </form>
              </article>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3">En préparation ({enAmont.length})</h2>
        <div className="carte overflow-x-auto p-0">
          {enAmont.length === 0 ? (
            <Vide>Rien en préparation.</Vide>
          ) : (
            <table className="tableau">
              <thead>
                <tr>
                  <th>N°</th>
                  <th className="hidden xl:table-cell">Date</th>
                  <th>Client</th>
                  <th>Adresse</th>
                  <th>Statut</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {enAmont.map((c) => {
                  const suivant = c.statut === "NOUVELLE" ? "EN_PREPARATION" : "PRETE";
                  return (
                    <tr key={c.id}>
                      <td>
                        <Link href={`/commandes/${c.id}`} className="lien font-mono">
                          {c.numero}
                        </Link>
                      </td>
                      <td className="hidden xl:table-cell">{formatDate(c.createdAt)}</td>
                      <td>{c.client.nom}</td>
                      <td className="max-w-[14rem] truncate text-slate-600">{c.adresseLivraison}</td>
                      <td>
                        <StatusBadge famille="commande" statut={c.statut} />
                      </td>
                      <td className="text-right">
                        <form action={statutCommandeAction.bind(null, c.id, suivant)}>
                          <input type="hidden" name="retour" value="/a-livrer" />
                          <button className="btn-secondaire h-8 px-3 text-xs">{suivant === "PRETE" ? "Marquer prête" : "Lancer la préparation"}</button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
