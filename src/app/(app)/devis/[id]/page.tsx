import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ajouterNoteAction,
  changerStatutAction,
  convertirEnFactureAction,
  passerEnCommandeAction,
  relanceAction,
} from "@/app/actions/devis";
import { BadgeStatut, LienRetour, Messages, StatusBadge, Vide } from "@/components/ui";
import { formatDate, formatDateHeure, versInputDate } from "@/lib/format";
import { formatEuros, montantLigneHT } from "@/lib/montants";
import { libelleCoefficient } from "@/config/marges";
import { disponible, quantitesReservees } from "@/services/reservations";
import { detailDevis, LIBELLES_STATUT, STATUTS_OUVERTS, TRANSITIONS, type StatutDevis } from "@/services/devis";
import { exigerUtilisateur } from "@/lib/auth";

const STYLE_BOUTON: Partial<Record<StatutDevis, string>> = {
  ACCEPTE: "btn-succes",
  REFUSE: "btn-danger",
};

const LIBELLE_ACTION: Partial<Record<StatutDevis, string>> = {
  ENVOYE: "Marquer envoyé",
  EN_SUIVI: "Passer en suivi",
  ACCEPTE: "Accepté par le client",
  REFUSE: "Refusé par le client",
  EXPIRE: "Marquer expiré",
};

export default async function DetailDevis({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  await exigerUtilisateur();
  const { id } = await params;
  const { erreur, ok } = await searchParams;
  const d = await detailDevis(id);
  if (!d) notFound();

  const statut = d.statut as StatutDevis;
  const ouvert = STATUTS_OUVERTS.includes(statut);
  const transitions = TRANSITIONS[statut].filter((s) => s !== "FACTURE" && s !== "COMMANDE");
  const peutCommander = TRANSITIONS[statut].includes("COMMANDE") && !d.commande && !d.facture;
  const reserve = await quantitesReservees(d.lignes.flatMap((l) => l.produitId ?? []));
  const dispo = (p: { id: string; stock: number }) => disponible(p.stock, reserve[p.id]);
  const manquants = d.lignes.flatMap((l) =>
    l.provenance === "STOCK" && l.produit && l.quantite > dispo(l.produit) ? [{ ...l, produit: l.produit }] : [],
  );

  return (
    <div className="space-y-6">
      <div>
        <LienRetour href="/devis">Devis</LienRetour>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-3">
            Devis {d.numero} <BadgeStatut statut={d.statut} />
          </h1>
          <div className="flex flex-wrap gap-2">
            <Link href={`/impression/devis/${d.id}`} target="_blank" className="btn-secondaire">
              Imprimer / PDF
            </Link>
            {ouvert && (
              <Link href={`/devis/${d.id}/modifier`} className="btn-secondaire">
                Modifier
              </Link>
            )}
          </div>
        </div>
        <p className="mt-1 text-sm text-slate-500">
          Client :{" "}
          <Link href={`/clients/${d.clientId}`} className="lien">
            {d.client.nom}
          </Link>
          {d.client.telephone && ` · ${d.client.telephone}`}
          {d.vehicule && ` · ${d.vehicule.marque} ${d.vehicule.modele} ${d.vehicule.immatriculation ?? ""}`} · créé le{" "}
          {formatDate(d.createdAt)} · valable jusqu'au {formatDate(d.dateValidite)}
        </p>
      </div>
      <Messages erreur={erreur} ok={ok} />

      {/* Actions de workflow */}
      {(transitions.length > 0 || statut === "ACCEPTE" || d.facture || d.commande || peutCommander) && (
        <section className="carte space-y-3">
          <h2>Suivi du devis</h2>
          {peutCommander && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-orange-200 bg-orange-50 p-3">
              <form action={passerEnCommandeAction.bind(null, d.id)}>
                <button className="btn-primaire">Passer en commande</button>
              </form>
              <p className="text-sm text-orange-900">
                Le client confirme : la commande reprend les pièces, prix et provenances du devis. Elle se facture ensuite
                dès que les pièces sont en magasin.
              </p>
            </div>
          )}
          {d.commande && (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              Commande :{" "}
              <Link href={`/commandes/${d.commande.id}`} className="lien font-medium">
                {d.commande.numero}
              </Link>
              {d.commande.facture ? (
                <>
                  · facturée{" "}
                  <Link href={`/factures/${d.commande.facture.id}`} className="lien font-medium">
                    {d.commande.facture.numero}
                  </Link>
                  <Link href={`/impression/facture/${d.commande.facture.id}`} target="_blank" className="btn-secondaire ml-2 h-8">
                    Imprimer la facture
                  </Link>
                </>
              ) : (
                <span className="text-slate-500">· à facturer depuis la commande</span>
              )}
            </p>
          )}
          {statut === "ACCEPTE" && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3">
              {manquants.length > 0 && (
                <p className="mb-2 text-sm text-amber-800">
                  Stock insuffisant pour : {manquants.map((l) => `${l.reference} (dispo ${dispo(l.produit)}, demandé ${l.quantite})`).join(", ")}.
                  Enregistrez la réception avant de facturer.
                </p>
              )}
              <form action={convertirEnFactureAction.bind(null, d.id)}>
                <button className="btn-succes" disabled={manquants.length > 0}>
                  Convertir en facture (le stock sera décrémenté)
                </button>
              </form>
            </div>
          )}
          {d.facture && (
            <p className="text-sm">
              Facturé :{" "}
              <Link href={`/factures/${d.facture.id}`} className="lien font-medium">
                {d.facture.numero}
              </Link>
            </p>
          )}
          {transitions.length > 0 && (
            <div className="flex flex-wrap items-end gap-2">
              {transitions.map((s) => (
                <form key={s} action={changerStatutAction.bind(null, d.id, s)} className="flex gap-2">
                  <input type="hidden" name="commentaire" value="" />
                  <button className={STYLE_BOUTON[s] ?? "btn-secondaire"}>{LIBELLE_ACTION[s] ?? LIBELLES_STATUT[s]}</button>
                </form>
              ))}
            </div>
          )}
          {ouvert && (
            <form action={relanceAction.bind(null, d.id)} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
              <label className="block">
                <span className="label">Date de relance</span>
                <input type="date" name="dateRelance" defaultValue={versInputDate(d.dateRelance)} className="input" />
              </label>
              <button className="btn-secondaire">Planifier la relance</button>
              {d.dateRelance && (
                <span className="text-sm text-slate-500">Prévue le {formatDate(d.dateRelance)} (vider le champ pour annuler)</span>
              )}
            </form>
          )}
        </section>
      )}

      <section className="carte overflow-x-auto p-0">
        <table className="tableau">
          <thead>
            <tr>
              <th>Référence</th>
              <th>Désignation</th>
              <th>Provenance</th>
              <th className="text-right">Qté</th>
              <th className="text-right">Achat HT</th>
              <th className="text-right">Marge</th>
              <th className="text-right">PU HT</th>
              <th className="text-right">TVA</th>
              <th className="text-right">Total HT</th>
              <th className="text-right">Disponible</th>
            </tr>
          </thead>
          <tbody>
            {d.lignes.map((l) => (
              <tr key={l.id}>
                <td className="font-mono">{l.reference}</td>
                <td>{l.designation}</td>
                <td>
                  <StatusBadge famille="provenance" statut={l.provenance} />
                </td>
                <td className="text-right">{l.quantite}</td>
                <td className="text-right text-slate-500">{l.prixAchatHT === null ? "—" : formatEuros(l.prixAchatHT)}</td>
                <td className="whitespace-nowrap text-right">{l.coefficient ? libelleCoefficient(l.coefficient) : "—"}</td>
                <td className="text-right">
                  {formatEuros(l.prixUnitaireHT)}
                  {l.remisePct > 0 && <span className="block text-xs text-slate-500">−{l.remisePct} %</span>}
                </td>
                <td className="text-right">{l.tauxTva} %</td>
                <td className="text-right font-medium">{formatEuros(montantLigneHT(l))}</td>
                <td className={`text-right ${l.provenance === "STOCK" && l.produit && l.quantite > dispo(l.produit) ? "font-semibold text-red-700" : "text-slate-500"}`}>
                  {l.produit ? dispo(l.produit) : <span title="Pièce hors catalogue">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="text-sm">
            <tr>
              <td colSpan={8} className="px-3 py-1 text-right">Total HT</td>
              <td className="px-3 py-1 text-right">{formatEuros(d.totalHT)}</td>
              <td />
            </tr>
            <tr>
              <td colSpan={8} className="px-3 py-1 text-right">TVA</td>
              <td className="px-3 py-1 text-right">{formatEuros(d.totalTVA)}</td>
              <td />
            </tr>
            <tr className="text-base font-bold">
              <td colSpan={8} className="px-3 py-2 text-right">Total TTC</td>
              <td className="px-3 py-2 text-right">{formatEuros(d.totalTTC)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="carte space-y-3">
          <h2>Notes de suivi</h2>
          <form action={ajouterNoteAction.bind(null, d.id)} className="flex gap-2">
            <input name="contenu" required placeholder="Ex. : client appelé, rappelle vendredi" className="input" />
            <button className="btn-secondaire shrink-0">Ajouter</button>
          </form>
          {d.notes.length === 0 ? (
            <Vide>Aucune note.</Vide>
          ) : (
            <ul className="space-y-2 text-sm">
              {d.notes.map((n) => (
                <li key={n.id} className="border-l-2 border-orange-300 pl-3">
                  <p>{n.contenu}</p>
                  <p className="text-xs text-slate-500">
                    {formatDateHeure(n.date)} · {n.utilisateur}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="carte">
          <h2 className="mb-3">Historique des statuts</h2>
          <ol className="space-y-2 text-sm">
            {d.historique.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-2">
                <span className="w-32 shrink-0 text-xs text-slate-500">{formatDateHeure(h.date)}</span>
                {h.ancien && (
                  <>
                    <BadgeStatut statut={h.ancien} /> →
                  </>
                )}
                <BadgeStatut statut={h.nouveau} />
                <span className="text-xs text-slate-500">
                  {h.utilisateur}
                  {h.commentaire && ` — ${h.commentaire}`}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
