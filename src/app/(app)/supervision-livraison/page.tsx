import Link from "next/link";
import { CheckCircle2, CircleAlert, Map, Truck } from "lucide-react";
import { Indicateur, PageHeader, StatusBadge, Vide } from "@/components/ui";
import { formatDate, formatDateHeure, versInputDate } from "@/lib/format";
import { supervisionLivraisons } from "@/services/commandes";
import { exigerUtilisateur } from "@/lib/auth";

export default async function Supervision({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await exigerUtilisateur();
  const { date } = await searchParams;
  const jour = date ? new Date(`${date}T12:00:00`) : new Date();
  const tournees = await supervisionLivraisons(jour);
  const total = tournees.reduce((s, t) => s + t.arrets.length, 0);
  const livrees = tournees.reduce((s, t) => s + t.livrees, 0);
  const echecs = tournees.reduce((s, t) => s + t.echecs, 0);

  return (
    <div>
      <PageHeader titre="Supervision livraison" description={`Avancement des tournées du ${formatDate(jour)}.`}>
        <form className="flex gap-2">
          <input type="date" name="date" defaultValue={versInputDate(jour)} className="input w-auto" />
          <button className="btn-secondaire">Afficher</button>
        </form>
      </PageHeader>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Indicateur titre="Livraisons prévues" valeur={total} icone={Truck} detail={`${tournees.length} tournée(s)`} />
        <Indicateur titre="Livrées" valeur={livrees} icone={CheckCircle2} detail={total ? `${Math.round((livrees / total) * 100)} % réalisées` : "—"} />
        <Indicateur titre="En cours" valeur={total - livrees - echecs} icone={Map} />
        <Indicateur titre="Échecs" valeur={echecs} icone={CircleAlert} accent={echecs > 0} href="/a-livrer" detail={echecs ? "À replanifier" : undefined} />
      </div>

      {tournees.length === 0 ? (
        <div className="carte">
          <Vide>Aucune livraison planifiée ce jour-là.</Vide>
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          {tournees.map((t) => {
            const pct = t.arrets.length ? Math.round(((t.livrees + t.echecs) / t.arrets.length) * 100) : 0;
            return (
              <section key={t.livreur} className="carte p-0">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-nuit text-sm font-semibold text-white">{t.livreur[0]}</span>
                    <div>
                      <h2>{t.livreur}</h2>
                      <p className="text-xs text-slate-500">
                        {t.livrees} livrée(s) · {t.enCours} en cours · {t.echecs} échec(s)
                      </p>
                    </div>
                  </div>
                  <Link href={`/carte-tournee?livreur=${encodeURIComponent(t.livreur)}&date=${versInputDate(jour)}`} className="btn-secondaire h-9">
                    <Map className="h-4 w-4" /> Carte
                  </Link>
                </div>
                <div className="px-5 pt-3">
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1 text-right text-xs text-slate-500">{pct} % de la tournée traitée</p>
                </div>
                <ol className="divide-y divide-slate-100">
                  {t.arrets.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 px-5 py-3">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold">{a.ordreTournee}</span>
                      <div className="min-w-0 flex-1">
                        <Link href={`/commandes/${a.id}`} className="lien text-sm">
                          {a.client.nom}
                        </Link>
                        <p className="truncate text-xs text-slate-500">{a.adresseLivraison}</p>
                        {a.motifEchec && <p className="text-xs text-red-600">{a.motifEchec}</p>}
                        {a.dateLivraison && <p className="text-xs text-emerald-700">Livrée à {formatDateHeure(a.dateLivraison).split(" ")[1]}</p>}
                      </div>
                      <StatusBadge famille="commande" statut={a.statut} />
                    </li>
                  ))}
                </ol>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
