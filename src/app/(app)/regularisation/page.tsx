import Link from "next/link";
import { AlarmClock, FileWarning, Wallet } from "lucide-react";
import { paiementAction } from "@/app/actions/factures";
import { Indicateur, Messages, PageHeader, StatusBadge, TitreCarte, Vide } from "@/components/ui";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { formatEuros, resteAPayer, versEurosSaisie } from "@/lib/montants";
import { AVEC_SOLDE, MODES_PAIEMENT } from "@/services/factures";
import { exigerUtilisateur } from "@/lib/auth";

const JOUR = 24 * 3600 * 1000;

export default async function Regularisation({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  await exigerUtilisateur();
  const { erreur, ok } = await searchParams;
  const maintenant = new Date();
  const [factures, nonFacturees] = await Promise.all([
    db.facture.findMany({ where: { statutPaiement: { not: "PAYEE" } }, include: AVEC_SOLDE, orderBy: { dateEcheance: "asc" } }),
    db.commande.findMany({
      where: { statut: { in: ["LIVREE", "RETIREE"] }, facture: null },
      include: { client: true },
      orderBy: { dateLivraison: "asc" },
    }),
  ]);
  const enRetard = factures.filter((f) => f.dateEcheance < maintenant);
  const resteTotal = factures.reduce((s, f) => s + resteAPayer(f), 0);
  const resteRetard = enRetard.reduce((s, f) => s + resteAPayer(f), 0);

  return (
    <div>
      <PageHeader titre="Régularisation paiements" description="Factures non soldées et commandes remises au client sans facture." />
      <Messages erreur={erreur} ok={ok} />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Indicateur titre="Reste à encaisser" valeur={formatEuros(resteTotal)} detail={`${factures.length} facture(s)`} icone={Wallet} />
        <Indicateur titre="Dont en retard" valeur={formatEuros(resteRetard)} detail={`${enRetard.length} facture(s) échue(s)`} icone={AlarmClock} accent={enRetard.length > 0} />
        <Indicateur titre="Commandes non facturées" valeur={nonFacturees.length} detail="livrées ou retirées" icone={FileWarning} accent={nonFacturees.length > 0} />
      </div>

      <section className="carte mb-6 overflow-x-auto p-0">
        <div className="px-5 pt-5">
          <TitreCarte titre="Factures à régulariser" compteur={factures.length} />
        </div>
        {factures.length === 0 ? (
          <Vide>Tout est encaissé.</Vide>
        ) : (
          <table className="tableau">
            <thead>
              <tr>
                <th>Facture</th>
                <th>Client</th>
                <th>Échéance</th>
                <th className="text-right">Total</th>
                <th className="text-right">Reste dû</th>
                <th>Statut</th>
                <th>Encaisser</th>
              </tr>
            </thead>
            <tbody>
              {factures.map((f) => {
                const reste = resteAPayer(f);
                const retard = f.dateEcheance < maintenant ? Math.floor((maintenant.getTime() - f.dateEcheance.getTime()) / JOUR) : 0;
                return (
                  <tr key={f.id}>
                    <td>
                      <Link href={`/factures/${f.id}`} className="lien font-mono">
                        {f.numero}
                      </Link>
                    </td>
                    <td>{f.clientNom}</td>
                    <td className={retard ? "font-medium text-red-600" : ""}>
                      {formatDate(f.dateEcheance)}
                      {retard > 0 && <span className="block text-xs">+{retard} j de retard</span>}
                    </td>
                    <td className="text-right tabular-nums">{formatEuros(f.totalTTC)}</td>
                    <td className="text-right font-semibold tabular-nums">{formatEuros(reste)}</td>
                    <td>
                      <StatusBadge famille="paiement" statut={f.statutPaiement} />
                    </td>
                    <td>
                      <form action={paiementAction.bind(null, f.id)} className="flex min-w-[300px] gap-1.5">
                        <input type="hidden" name="retour" value="/regularisation" />
                        <input name="montant" defaultValue={versEurosSaisie(reste)} className="input h-8 w-24 text-right" aria-label="Montant" />
                        <select name="mode" className="input h-8 w-auto" aria-label="Mode">
                          {MODES_PAIEMENT.map((m) => (
                            <option key={m}>{m}</option>
                          ))}
                        </select>
                        <button className="btn-succes h-8 px-3 text-xs">OK</button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className="carte overflow-x-auto p-0">
        <div className="px-5 pt-5">
          <TitreCarte titre="Commandes remises sans facture" compteur={nonFacturees.length} />
        </div>
        {nonFacturees.length === 0 ? (
          <Vide>Toutes les commandes remises sont facturées.</Vide>
        ) : (
          <table className="tableau">
            <thead>
              <tr>
                <th>Commande</th>
                <th>Client</th>
                <th>Remise le</th>
                <th className="text-right">Total TTC</th>
              </tr>
            </thead>
            <tbody>
              {nonFacturees.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/commandes/${c.id}`} className="lien font-mono">
                      {c.numero}
                    </Link>
                  </td>
                  <td>{c.client.nom}</td>
                  <td>{formatDate(c.dateLivraison)}</td>
                  <td className="text-right tabular-nums">{formatEuros(c.totalTTC)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
