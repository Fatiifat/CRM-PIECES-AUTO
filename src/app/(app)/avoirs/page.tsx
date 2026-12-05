import Link from "next/link";
import { ChampSuggestions } from "@/components/ChampSuggestions";
import { creerAvoirAction, creerRemboursementAction } from "@/app/actions/apres-vente";
import { Messages, PageHeader, StatusBadge, TitreCarte, Vide } from "@/components/ui";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { formatEuros, tropPercu } from "@/lib/montants";
import { AVEC_SOLDE, MODES_PAIEMENT } from "@/services/factures";
import { exigerUtilisateur } from "@/lib/auth";

export default async function Avoirs({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string; factureId?: string; q?: string }> }) {
  await exigerUtilisateur();
  const { erreur, ok, factureId, q } = await searchParams;
  const [avoirs, facture] = await Promise.all([
    db.avoir.findMany({
      include: { client: true, facture: { include: AVEC_SOLDE }, retour: { select: { id: true, numero: true } }, remboursements: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    factureId ? db.facture.findUnique({ where: { id: factureId }, select: { id: true, numero: true, clientNom: true, totalTTC: true } }) : null,
  ]);

  return (
    <div>
      <PageHeader titre="Avoirs" description="Un avoir annule tout ou partie d'une facture. Il peut ensuite être remboursé." />
      <Messages erreur={erreur} ok={ok} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="carte overflow-x-auto p-0">
          {avoirs.length === 0 ? (
            <Vide>Aucun avoir.</Vide>
          ) : (
            <table className="tableau">
              <thead>
                <tr>
                  <th>N°</th>
                  <th>Date</th>
                  <th>Client</th>
                  <th>Origine</th>
                  <th className="text-right">Montant TTC</th>
                  <th>Statut</th>
                  <th>Remboursement</th>
                </tr>
              </thead>
              <tbody>
                {avoirs.map((a) => {
                  const prevu = a.remboursements.reduce((s, r) => s + r.montant, 0);
                  const remboursable = a.facture ? Math.min(a.montantTTC - prevu, tropPercu(a.facture)) : 0;
                  return (
                    <tr key={a.id} className={q && a.numero === q ? "bg-orange-50" : undefined}>
                      <td className="font-mono font-semibold">{a.numero}</td>
                      <td>{formatDate(a.createdAt)}</td>
                      <td>
                        {a.client.nom}
                        <span className="block max-w-56 truncate text-xs text-slate-500">{a.motif}</span>
                      </td>
                      <td className="text-xs">
                        {a.facture && (
                          <Link href={`/factures/${a.facture.id}`} className="lien font-mono">
                            {a.facture.numero}
                          </Link>
                        )}
                        {a.retour && (
                          <Link href={`/retours/${a.retour.id}`} className="lien ml-1 block font-mono">
                            {a.retour.numero}
                          </Link>
                        )}
                      </td>
                      <td className="text-right font-medium tabular-nums">{formatEuros(a.montantTTC)}</td>
                      <td>
                        <StatusBadge famille="avoir" statut={a.statut} />
                      </td>
                      <td>
                        {remboursable > 0 ? (
                          <form action={creerRemboursementAction.bind(null, a.id)} className="flex gap-1.5">
                            <select name="mode" className="input h-8 w-auto" aria-label="Mode">
                              {MODES_PAIEMENT.map((m) => (
                                <option key={m}>{m}</option>
                              ))}
                            </select>
                            <button className="btn-secondaire h-8 px-3 text-xs">Rembourser</button>
                          </form>
                        ) : prevu === 0 ? (
                          <span className="text-xs text-slate-500">{a.facture ? "Déduit de la facture" : "Sans facture"}</span>
                        ) : (
                          <Link href="/remboursements" className="text-xs text-slate-500 hover:text-accent">
                            Voir le remboursement
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <section className="carte">
          <TitreCarte titre="Nouvel avoir sur facture" />
          <form action={creerAvoirAction} className="space-y-3">
            <div className="block">
              <span className="label">Facture * (n° ou client, puis choisir)</span>
              <ChampSuggestions
                type="factures"
                mode="choisir"
                champId="factureId"
                required
                idInitial={facture?.id}
                defaultValue={facture ? `${facture.numero} — ${facture.clientNom} · ${formatEuros(facture.totalTTC)}` : ""}
                placeholder="Ex. FA-2026, Dupont…"
              />
            </div>
            <label className="block">
              <span className="label">Montant TTC (€) *</span>
              <input name="montant" required className="input" placeholder="0,00" />
            </label>
            <label className="block">
              <span className="label">Motif *</span>
              <input name="motif" required className="input" placeholder="Geste commercial, erreur de prix…" />
            </label>
            <button className="btn-primaire w-full">Émettre l'avoir</button>
          </form>
        </section>
      </div>
    </div>
  );
}
