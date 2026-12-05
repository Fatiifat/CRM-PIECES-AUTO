import Link from "next/link";
import { ChampSuggestions } from "@/components/ChampSuggestions";
import { notFound } from "next/navigation";
import { CalendarDays, Copy, ExternalLink, Link2, Receipt, RotateCcw, Truck } from "lucide-react";
import { dateCommandeAction, dupliquerCommandeAction, facturerCommandeAction, relierLigneAction, statutCommandeAction } from "@/app/actions/commandes";
import { BoutonImprimer } from "@/components/BoutonImprimer";
import { BoutonsLivraison } from "@/components/BoutonsLivraison";
import { OrderDocument } from "@/components/OrderDocument";
import { Messages, PageHeader, StatusBadge } from "@/components/ui";
import { libelleStatut } from "@/config/statuts";
import { formatDate, formatDateHeure, versInputDate } from "@/lib/format";
import { CLASSES_ETAT_PIECE, etatPiece } from "@/lib/piece";
import { formatEuros } from "@/lib/montants";
import { qrSvg, urlPublique } from "@/lib/qr";
import {
  alertesCommande,
  detailCommande,
  STATUTS_A_LIVRER,
  STATUTS_TERMINES,
  TRANSITIONS_COMMANDE,
  type StatutCommande,
} from "@/services/commandes";
import { exigerUtilisateur } from "@/lib/auth";

export default async function DetailCommande({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  await exigerUtilisateur();
  const { id } = await params;
  const { erreur, ok } = await searchParams;
  const c = await detailCommande(id);
  if (!c) notFound();

  const urlSuivi = await urlPublique(`/suivi/${c.jetonSuivi}`);
  const qr = await qrSvg(urlSuivi);
  const alertes = alertesCommande(c);
  const transitions = (TRANSITIONS_COMMANDE[c.statut as StatutCommande] ?? []).filter(
    (t) => t !== "EN_LIVRAISON" && t !== "ECHEC_LIVRAISON" && t !== "LIVREE",
  );
  // À relier : seulement les pièces censées venir du stock (les pièces fournisseur hors catalogue sont normales)
  const lignesInconnues = c.lignes.filter((l) => !l.produitId && l.provenance === "STOCK");
  const peutFacturer = !c.facture && c.statut !== "ANNULEE";
  // Pièces « stock magasin » pas encore toutes en rayon : la facture attend la réception
  const stockManquant = alertes.filter((a) => a.texte.startsWith("Stock insuffisant"));
  const piece = etatPiece(c);
  const livrable = c.modeRemise === "LIVRAISON" && STATUTS_A_LIVRER.includes(c.statut);

  return (
    <div>
      <PageHeader
        retour={{ href: "/commandes" }}
        titre={
          <>
            <span className="font-mono">{c.numero}</span>
            <StatusBadge famille="commande" statut={c.statut} />
          </>
        }
        description={
          <>
            <Link href={`/clients/${c.clientId}`} className="lien">
              {c.client.nom}
            </Link>{" "}
            · {formatEuros(c.totalTTC)} TTC · créée le {formatDateHeure(c.createdAt)}
            {c.devis && (
              <>
                {" "}· issue du devis{" "}
                <Link href={`/devis/${c.devis.id}`} className="lien">
                  {c.devis.numero}
                </Link>
              </>
            )}
          </>
        }
      >
        <BoutonImprimer libelle="Imprimer" secondaire />
        <form action={dupliquerCommandeAction.bind(null, c.id)}>
          <button className="btn-secondaire">
            <Copy className="h-4 w-4" /> Dupliquer
          </button>
        </form>
        {peutFacturer && (
          <form action={facturerCommandeAction.bind(null, c.id)}>
            <button
              className="btn-primaire"
              disabled={stockManquant.length > 0}
              title={stockManquant.length ? "Pièces pas encore en stock : enregistrez la réception avant de facturer" : undefined}
            >
              <Receipt className="h-4 w-4" /> {stockManquant.length ? "Facturer (stock manquant)" : "Facturer"}
            </button>
          </form>
        )}
        {c.facture && (
          <>
            <Link href={`/factures/${c.facture.id}`} className="btn-secondaire">
              <Receipt className="h-4 w-4" /> Facture {c.facture.numero}
            </Link>
            <Link href={`/impression/facture/${c.facture.id}`} target="_blank" className="btn-primaire">
              Imprimer la facture
            </Link>
          </>
        )}
      </PageHeader>
      <Messages erreur={erreur} ok={ok} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <OrderDocument c={c} alertes={alertes} qr={qr} />

        <aside className="space-y-4 print:hidden">
          {/* Facturation : action principale de la commande */}
          {c.facture ? (
            <section className="carte space-y-3 border-emerald-200 bg-emerald-50/50">
              <h2 className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-emerald-600" /> Facturée
              </h2>
              <p className="text-sm">
                Facture{" "}
                <Link href={`/factures/${c.facture.id}`} className="lien font-medium">
                  {c.facture.numero}
                </Link>{" "}
                <StatusBadge famille="paiement" statut={c.facture.statutPaiement} />
              </p>
              <Link href={`/impression/facture/${c.facture.id}`} target="_blank" className="btn-primaire w-full">
                Imprimer la facture
              </Link>
            </section>
          ) : (
            peutFacturer && (
              <section className="carte space-y-3 border-orange-200">
                <h2 className="flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-orange-500" /> Facturation
                </h2>
                {stockManquant.length > 0 ? (
                  <>
                    <ul className="space-y-1 text-sm text-amber-800">
                      {stockManquant.map((a) => (
                        <li key={a.texte}>{a.texte}</li>
                      ))}
                    </ul>
                    <p className="text-xs text-slate-500">Enregistrez la réception des pièces, puis facturez.</p>
                    <Link href="/stock/entree" className="btn-secondaire w-full">
                      Entrée de marchandise
                    </Link>
                  </>
                ) : (
                  <p className="text-sm text-slate-600">Toutes les pièces sont disponibles : la commande peut être facturée.</p>
                )}
                <form action={facturerCommandeAction.bind(null, c.id)}>
                  <button className="btn-succes w-full" disabled={stockManquant.length > 0}>
                    Passer en facturé
                  </button>
                </form>
              </section>
            )
          )}

          {!STATUTS_TERMINES.includes(c.statut as StatutCommande) && (
            <section className="carte space-y-4">
              <h2 className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-slate-500" /> Pièce
              </h2>
              {piece && <p className={`text-sm ${CLASSES_ETAT_PIECE[piece.ton]}`}>{piece.texte}</p>}
              {/* Pièce pas en stock : date à laquelle le fournisseur doit la livrer au magasin */}
              {!c.dateArriveePiece && (
                <div className="space-y-1.5">
                  <p className="text-sm font-medium">Arrivée en magasin prévue</p>
                  <form action={dateCommandeAction.bind(null, c.id, "dateArriveePrevue")} className="flex gap-2">
                    <input type="date" name="date" defaultValue={versInputDate(c.dateArriveePrevue)} className="input h-9" aria-label="Date d'arrivée prévue de la pièce" />
                    <button className="btn-secondaire h-9 shrink-0">Enregistrer</button>
                  </form>
                </div>
              )}
              {/* Arrivée en magasin : date du jour proposée, un clic suffit */}
              <div className="space-y-1.5 border-t border-slate-100 pt-3">
                <p className="text-sm font-medium">Arrivée en magasin</p>
                <form action={dateCommandeAction.bind(null, c.id, "dateArriveePiece")} className="flex gap-2">
                  <input type="date" name="date" required defaultValue={versInputDate(c.dateArriveePiece ?? new Date())} className="input h-9" aria-label="Date d'arrivée de la pièce" />
                  <button className={`${c.dateArriveePiece ? "btn-secondaire" : "btn-succes"} h-9 shrink-0`}>{c.dateArriveePiece ? "Modifier" : "Pièce arrivée"}</button>
                </form>
                {c.dateArriveePiece && (
                  <form action={dateCommandeAction.bind(null, c.id, "dateArriveePiece")}>
                    <input type="hidden" name="retirer" value="1" />
                    <button className="text-xs text-slate-500 hover:text-red-600 hover:underline">Annuler l'arrivée</button>
                  </form>
                )}
              </div>
              {/* Date de livraison au client */}
              <div className="space-y-1.5 border-t border-slate-100 pt-3">
                <p className="text-sm font-medium">
                  Livraison au client{" "}
                  <span className="ml-1 text-xs font-normal text-slate-500">
                    {c.dateLivraisonPrevue ? `prévue le ${formatDate(c.dateLivraisonPrevue)}` : "pas de date"}
                  </span>
                </p>
                <form action={dateCommandeAction.bind(null, c.id, "dateLivraisonPrevue")} className="flex gap-2">
                  <input type="date" name="date" defaultValue={versInputDate(c.dateLivraisonPrevue)} className="input h-9" aria-label="Date de livraison de la pièce" />
                  <button className="btn-secondaire h-9 shrink-0">Enregistrer</button>
                </form>
              </div>
            </section>
          )}

          {transitions.length > 0 && (
            <section className="carte space-y-3">
              <h2>Avancement</h2>
              <div className="flex flex-wrap gap-2">
                {transitions.map((t) => (
                  <form key={t} action={statutCommandeAction.bind(null, c.id, t)}>
                    <button className={t === "ANNULEE" ? "btn-danger" : t === "RETIREE" ? "btn-succes" : "btn-secondaire"}>{libelleStatut("commande", t)}</button>
                  </form>
                ))}
              </div>
            </section>
          )}

          {lignesInconnues.length > 0 && (
            <section className="carte space-y-3">
              <h2 className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-accent" /> Lignes à relier au catalogue
              </h2>
              {lignesInconnues.map((l) => (
                <form key={l.id} action={relierLigneAction.bind(null, c.id, l.id)} className="space-y-1.5">
                  <p className="text-xs text-slate-500">
                    <span className="font-mono font-medium text-marine-950">{l.reference}</span> — {l.designation}
                  </p>
                  <div className="flex gap-2">
                    <ChampSuggestions type="produits" mode="remplir" name="code" required placeholder="Réf. ou code-barres" className="flex-1" inputClassName="h-9" />
                    <button className="btn-secondaire h-9">Relier</button>
                  </div>
                </form>
              ))}
            </section>
          )}

          {c.modeRemise === "LIVRAISON" && (
            <section className="carte space-y-3 text-sm">
              <h2 className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-slate-500" /> Livraison
              </h2>
              <p className="text-slate-600">{c.adresseLivraison ?? "Adresse manquante"}</p>
              {c.dateLivraison && (
                <p className="text-emerald-700">
                  Livrée le {formatDateHeure(c.dateLivraison)}
                  {c.livreur && ` par ${c.livreur}`}
                </p>
              )}
              {c.motifEchec && <p className="text-red-700">Pas livrée : {c.motifEchec}</p>}
              {livrable && (
                <div className="border-t border-slate-100 pt-3">
                  <BoutonsLivraison id={c.id} retour={`/commandes/${c.id}`} />
                </div>
              )}
            </section>
          )}

          <section className="carte space-y-2 text-sm">
            <h2>Documents liés</h2>
            {c.facture ? (
              <p className="flex items-center justify-between gap-2">
                <Link href={`/factures/${c.facture.id}`} className="lien font-mono">
                  {c.facture.numero}
                </Link>
                <StatusBadge famille="paiement" statut={c.facture.statutPaiement} />
              </p>
            ) : (
              <p className="text-slate-500">Pas encore facturée.</p>
            )}
            {c.dupliqueDe && (
              <p>
                Doublon de{" "}
                <Link href={`/commandes/${c.dupliqueDe.id}`} className="lien font-mono">
                  {c.dupliqueDe.numero}
                </Link>
              </p>
            )}
            {c.doublons.map((d) => (
              <p key={d.id}>
                Copiée dans{" "}
                <Link href={`/commandes/${d.id}`} className="lien font-mono">
                  {d.numero}
                </Link>
              </p>
            ))}
            {c.retours.map((r) => (
              <p key={r.id} className="flex items-center justify-between gap-2">
                <Link href={`/retours/${r.id}`} className="lien font-mono">
                  {r.numero}
                </Link>
                <StatusBadge famille="retour" statut={r.statut} />
              </p>
            ))}
            {c.avoirs.map((a) => (
              <p key={a.id} className="flex items-center justify-between gap-2">
                <Link href="/avoirs" className="lien font-mono">
                  {a.numero}
                </Link>
                <span className="tabular-nums">{formatEuros(a.montantTTC)}</span>
              </p>
            ))}
            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              {c.facture && c.statut !== "ANNULEE" && (
                <Link href={`/retours/nouveau?commandeId=${c.id}`} className="btn-secondaire h-9">
                  <RotateCcw className="h-4 w-4" /> Créer un retour
                </Link>
              )}
              <a href={urlSuivi} target="_blank" className="btn-secondaire h-9">
                <ExternalLink className="h-4 w-4" /> Page de suivi
              </a>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
