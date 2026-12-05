import Link from "next/link";
import { Navigation as Itineraire, Phone } from "lucide-react";
import { statutCommandeAction } from "@/app/actions/commandes";
import { BoutonsLivraison } from "@/components/BoutonsLivraison";
import { Messages, PageHeader, StatusBadge, Vide } from "@/components/ui";
import { exigerUtilisateur } from "@/lib/auth";
import { formatDate, formatDateHeure } from "@/lib/format";
import { CLASSES_ETAT_PIECE, etatPiece } from "@/lib/piece";
import { formatEuros } from "@/lib/montants";
import { livraisons } from "@/services/commandes";
import { minuitParis } from "@/services/kpi";

// Livraisons (clients pro uniquement) : une seule page, pensée aussi pour le téléphone.
export default async function Livraisons({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  await exigerUtilisateur();
  const { erreur, ok } = await searchParams;
  const { aLivrer, enPreparation, livrees } = await livraisons(minuitParis(new Date()));

  return (
    <div className="max-w-5xl space-y-8">
      <PageHeader titre="Livraisons" description="Commandes des clients pro à livrer. Un clic quand c'est livré." />
      <Messages erreur={erreur} ok={ok} />

      <section>
        <h2 className="mb-3">À livrer ({aLivrer.length})</h2>
        {aLivrer.length === 0 ? (
          <div className="carte">
            <Vide>Rien à livrer pour le moment.</Vide>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {aLivrer.map((c) => (
              <article key={c.id} className="carte flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{c.client.entreprise || c.client.nom}</p>
                    <p className="text-xs text-slate-500">
                      <Link href={`/commandes/${c.id}`} className="lien font-mono">
                        {c.numero}
                      </Link>{" "}
                      · {c._count.lignes} article(s) · {formatEuros(c.totalTTC)}
                    </p>
                  </div>
                  <StatusBadge famille="commande" statut={c.statut} />
                </div>
                <p className="text-sm text-slate-600">{c.adresseLivraison ?? <em className="text-red-600">Adresse manquante</em>}</p>
                <p className="flex flex-wrap gap-x-3 text-xs">
                  {c.dateLivraisonPrevue && <span className="font-medium text-marine-950">Prévue le {formatDate(c.dateLivraisonPrevue)}</span>}
                  {(c.dateArriveePiece || c.dateArriveePrevue) && (
                    <span className={CLASSES_ETAT_PIECE[etatPiece(c)!.ton]}>Pièce : {etatPiece(c)!.texte.toLowerCase()}</span>
                  )}
                </p>
                {c.motifEchec && <p className="rounded-md bg-red-50 px-2.5 py-1.5 text-xs text-red-700">Pas livrée la dernière fois : {c.motifEchec}</p>}
                <div className="grid grid-cols-2 gap-2">
                  {c.client.telephone ? (
                    <a href={`tel:${c.client.telephone}`} className="btn-secondaire h-9">
                      <Phone className="h-4 w-4" /> Appeler
                    </a>
                  ) : (
                    <span className="btn-secondaire h-9 opacity-50">Pas de téléphone</span>
                  )}
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(c.adresseLivraison ?? "")}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondaire h-9"
                  >
                    <Itineraire className="h-4 w-4" /> Itinéraire
                  </a>
                </div>
                <div className="mt-auto border-t border-slate-100 pt-3">
                  <BoutonsLivraison id={c.id} retour="/livraisons" />
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3">En préparation ({enPreparation.length})</h2>
        <div className="carte overflow-x-auto p-0">
          {enPreparation.length === 0 ? (
            <Vide>Rien en préparation.</Vide>
          ) : (
            <table className="tableau">
              <thead>
                <tr>
                  <th>N°</th>
                  <th className="hidden md:table-cell">Prévue le</th>
                  <th>Client</th>
                  <th>Statut</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {enPreparation.map((c) => {
                  const suivant = c.statut === "NOUVELLE" ? "EN_PREPARATION" : "PRETE";
                  return (
                    <tr key={c.id}>
                      <td>
                        <Link href={`/commandes/${c.id}`} className="lien font-mono">
                          {c.numero}
                        </Link>
                      </td>
                      <td className="hidden md:table-cell">{c.dateLivraisonPrevue ? formatDate(c.dateLivraisonPrevue) : "—"}</td>
                      <td>{c.client.entreprise || c.client.nom}</td>
                      <td>
                        <StatusBadge famille="commande" statut={c.statut} />
                      </td>
                      <td className="text-right">
                        <form action={statutCommandeAction.bind(null, c.id, suivant)}>
                          <input type="hidden" name="retour" value="/livraisons" />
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

      <section>
        <h2 className="mb-3">Livrées aujourd'hui ({livrees.length})</h2>
        <div className="carte p-0">
          {livrees.length === 0 ? (
            <Vide>Aucune livraison terminée aujourd'hui.</Vide>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {livrees.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <span>
                    <Link href={`/commandes/${c.id}`} className="lien font-mono">
                      {c.numero}
                    </Link>{" "}
                    · {c.client.entreprise || c.client.nom}
                  </span>
                  <span className="text-xs text-slate-500">
                    {formatDateHeure(c.dateLivraison).split(" ")[1]}
                    {c.livreur && ` · ${c.livreur}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
