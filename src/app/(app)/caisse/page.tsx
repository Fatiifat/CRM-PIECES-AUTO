import Link from "next/link";
import { AlarmClock, CheckCircle2, Hourglass } from "lucide-react";
import { paiementAction } from "@/app/actions/factures";
import { Filtres, Indicateur, Messages, PageHeader, StatusBadge, Vide } from "@/components/ui";
import { STATUTS } from "@/config/statuts";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { formatEuros, resteAPayer, versEurosSaisie } from "@/lib/montants";
import { AVEC_SOLDE, MODES_PAIEMENT } from "@/services/factures";
import { exigerUtilisateur } from "@/lib/auth";

// « Caisse » = suivi du statut de paiement des factures (payée / partielle / en attente).
// Ce n'est pas un logiciel de caisse enregistreuse : pas de fond de caisse ni de mouvements manuels.
export default async function Caisse({
  searchParams,
}: {
  searchParams: Promise<{ statut?: string; mois?: string; erreur?: string; ok?: string }>;
}) {
  await exigerUtilisateur();
  const sp = await searchParams;
  const maintenant = new Date();
  const mois = sp.mois ?? `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, "0")}`;
  const [a, m] = mois.split("-").map(Number);
  const debut = new Date(a, m - 1, 1);
  const fin = new Date(a, m, 1);

  const duMois = await db.facture.findMany({
    where: { dateEmission: { gte: debut, lt: fin } },
    include: AVEC_SOLDE,
    orderBy: { numero: "desc" },
  });
  const factures = sp.statut ? duMois.filter((f) => f.statutPaiement === sp.statut) : duMois;
  const encaisse = duMois.reduce((s, f) => s + f.montantPaye, 0);
  const enAttente = duMois.reduce((s, f) => s + resteAPayer(f), 0);
  const enRetard = duMois.filter((f) => f.statutPaiement !== "PAYEE" && f.dateEcheance < maintenant);
  const nb = (st: string) => duMois.filter((f) => f.statutPaiement === st).length;
  const base = `/caisse?mois=${mois}`;

  return (
    <div>
      <PageHeader titre="Caisse" description="Statut de paiement des factures du mois : payées, partiellement payées ou en attente.">
        <form className="flex gap-2">
          <input type="month" name="mois" defaultValue={mois} className="input w-auto" />
          <button className="btn-secondaire">Afficher</button>
        </form>
      </PageHeader>
      <Messages erreur={sp.erreur} ok={sp.ok} />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Indicateur titre="Encaissé" valeur={formatEuros(encaisse)} detail={`${nb("PAYEE")} facture(s) payée(s)`} icone={CheckCircle2} />
        <Indicateur
          titre="En attente"
          valeur={formatEuros(enAttente)}
          detail={`${nb("NON_PAYEE")} en attente, ${nb("PARTIELLE")} partielle(s)`}
          icone={Hourglass}
          accent={enAttente > 0}
        />
        <Indicateur
          titre="En retard"
          valeur={enRetard.length}
          detail="échéance dépassée"
          icone={AlarmClock}
          href="/regularisation"
          accent={enRetard.length > 0}
        />
      </div>

      <Filtres
        base={base}
        actif={sp.statut}
        options={Object.entries(STATUTS.paiement).map(([v, d]) => ({ valeur: v, label: d.libelle, nb: nb(v) }))}
      />

      <div className="carte overflow-x-auto p-0">
        {factures.length === 0 ? (
          <Vide>Aucune facture pour ce mois.</Vide>
        ) : (
          <table className="tableau">
            <thead>
              <tr>
                <th>Facture</th>
                <th>Client</th>
                <th className="hidden 2xl:table-cell">Émise le</th>
                <th>Échéance</th>
                <th className="text-right">Total TTC</th>
                <th className="text-right">Reste</th>
                <th>Statut</th>
                <th>Encaisser</th>
              </tr>
            </thead>
            <tbody>
              {factures.map((f) => {
                const reste = resteAPayer(f);
                const retard = reste > 0 && f.dateEcheance < maintenant;
                return (
                  <tr key={f.id}>
                    <td>
                      <Link href={`/factures/${f.id}`} className="lien font-mono">
                        {f.numero}
                      </Link>
                    </td>
                    <td className="min-w-[11rem]">{f.clientNom}</td>
                    <td className="hidden 2xl:table-cell">{formatDate(f.dateEmission)}</td>
                    <td className={retard ? "font-medium text-red-600" : ""}>{formatDate(f.dateEcheance)}</td>
                    <td className="text-right tabular-nums">{formatEuros(f.totalTTC)}</td>
                    <td className="text-right font-semibold tabular-nums">{reste > 0 ? formatEuros(reste) : "—"}</td>
                    <td>
                      <StatusBadge famille="paiement" statut={f.statutPaiement} />
                      {f.datePaiement && f.statutPaiement === "PAYEE" && (
                        <span className="block text-xs text-slate-500">
                          {formatDate(f.datePaiement)} · {f.modePaiement}
                        </span>
                      )}
                    </td>
                    <td>
                      {reste > 0 && (
                        <form action={paiementAction.bind(null, f.id)} className="flex gap-1.5">
                          <input type="hidden" name="retour" value={`${base}${sp.statut ? `&statut=${sp.statut}` : ""}`} />
                          <input name="montant" defaultValue={versEurosSaisie(reste)} className="input h-8 w-24 text-right" aria-label="Montant" />
                          <select name="mode" className="input h-8 w-32" aria-label="Mode">
                            {MODES_PAIEMENT.map((x) => (
                              <option key={x}>{x}</option>
                            ))}
                          </select>
                          <button className="btn-succes h-8 px-3 text-xs">OK</button>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
