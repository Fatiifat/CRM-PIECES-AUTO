import { Wrench } from "lucide-react";
import { BOUTIQUE } from "@/config/boutique";
import { libelleStatut } from "@/config/statuts";
import { formatDate, formatDateHeure } from "@/lib/format";
import { designationSansReference } from "@/lib/impression";
import { formatEuros, montantLigneHT } from "@/lib/montants";
import type { Alerte as AlerteType } from "@/services/commandes";
import { Alerte, StatusBadge } from "./ui";

type LigneDoc = { id: string; reference: string; designation: string; quantite: number; prixUnitaireHT: number; remisePct: number; tauxTva: number; provenance: string };

/** Bon de commande. À l'écran : références et alertes (équipe). À l'impression (client) : ni l'un ni l'autre. */
export function OrderDocument({
  c,
  alertes,
  qr,
}: {
  c: {
    numero: string;
    createdAt: Date;
    source: string;
    statut: string;
    creePar: string | null;
    referenceClient: string | null;
    dateEnvoiPreparation: Date | null;
    dateLivraisonPrevue: Date | null;
    dateArriveePiece: Date | null;
    dateArriveePrevue: Date | null;
    modeRemise: string;
    adresseLivraison: string | null;
    totalHT: number;
    totalTVA: number;
    totalTTC: number;
    notes: string | null;
    client: { nom: string; entreprise: string | null; telephone: string | null; email: string | null; adresse: string | null; codePostal: string | null; ville: string | null };
    vehicule: { marque: string; modele: string; annee: number | null; immatriculation: string | null; vin: string | null } | null;
    lignes: LigneDoc[];
  };
  alertes: AlerteType[];
  qr: string; // SVG
}) {
  const cl = c.client;
  return (
    <article className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-carte print:rounded-none print:border-0 print:shadow-none">
      {/* Bandeau émetteur */}
      <header className="flex flex-wrap items-center justify-between gap-4 bg-nuit px-6 py-5 text-white sm:px-8 print:[-webkit-print-color-adjust:exact] print:[print-color-adjust:exact]">
        <div className="flex items-center gap-3">
          {/* TODO (Sofiane) : logo de la boutique */}
          <div className="grid h-11 w-11 place-items-center rounded-lg bg-accent">
            <Wrench className="h-5 w-5" strokeWidth={2.5} />
          </div>
          <div>
            <p className="text-base font-semibold leading-tight">{BOUTIQUE.nom}</p>
            <p className="text-xs text-slate-300">
              {BOUTIQUE.adresse}, {BOUTIQUE.codePostal} {BOUTIQUE.ville}
            </p>
          </div>
        </div>
        <div className="text-right text-xs leading-relaxed text-slate-300">
          <p>{BOUTIQUE.telephone}</p>
          <p>{BOUTIQUE.email}</p>
          <p>SIRET {BOUTIQUE.siret}</p>
        </div>
      </header>

      <div className="space-y-6 px-6 py-6 sm:px-8">
        {/* Titre + QR */}
        <div className="flex items-start justify-between gap-6">
          <div>
            <h2 className="font-serif text-[26px] font-bold uppercase leading-none tracking-wide text-nuit sm:text-[30px]">Bon de commande</h2>
            <p className="mt-2 font-mono text-sm font-semibold text-accent">{c.numero}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Du {formatDate(c.createdAt)} · {libelleStatut("commande", c.statut)}
              {c.referenceClient && <> · Réf. client {c.referenceClient}</>}
            </p>
          </div>
          <figure className="shrink-0 text-center">
            <div className="h-[84px] w-[84px] rounded-md border border-slate-200 p-1.5 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
            <figcaption className="mt-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">Suivi commande</figcaption>
          </figure>
        </div>

        {/* Émis par / Client */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg bg-slate-50 p-4 text-sm">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Émis par</p>
            <p className="font-semibold">{BOUTIQUE.nom}</p>
            <p className="text-slate-600">
              {BOUTIQUE.adresse}
              <br />
              {BOUTIQUE.codePostal} {BOUTIQUE.ville}
              <br />
              {BOUTIQUE.telephone} · {BOUTIQUE.email}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-4 text-sm">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Client · {c.modeRemise === "LIVRAISON" ? "Livraison" : "Remise au comptoir"}
            </p>
            <p className="font-semibold">{cl.entreprise ? `${cl.entreprise} — ${cl.nom}` : cl.nom}</p>
            <p className="text-slate-600">
              {c.modeRemise === "LIVRAISON" && c.adresseLivraison ? (
                c.adresseLivraison
              ) : (
                <>
                  {cl.adresse}
                  {cl.adresse && <br />}
                  {[cl.codePostal, cl.ville].filter(Boolean).join(" ")}
                </>
              )}
              {(cl.telephone || cl.email) && <br />}
              {[cl.telephone, cl.email].filter(Boolean).join(" · ")}
            </p>
            {c.vehicule && (
              <p className="mt-1.5 text-xs text-slate-500">
                Véhicule : {c.vehicule.marque} {c.vehicule.modele}
                {c.vehicule.annee ? ` (${c.vehicule.annee})` : ""}
                {c.vehicule.immatriculation ? ` · ${c.vehicule.immatriculation}` : ""}
              </p>
            )}
          </div>
        </div>

        {/* Métadonnées */}
        <dl className="grid grid-cols-2 divide-slate-200 rounded-lg border border-slate-200 text-sm sm:grid-cols-5 sm:divide-x">
          {[
            ["Créé par", c.creePar ?? "—"],
            ["Source", libelleStatut("source", c.source)],
            ["Envoi en préparation", c.dateEnvoiPreparation ? formatDateHeure(c.dateEnvoiPreparation) : "—"],
            ["Pièce en magasin", c.dateArriveePiece ? `Arrivée le ${formatDate(c.dateArriveePiece)}` : c.dateArriveePrevue ? `Prévue le ${formatDate(c.dateArriveePrevue)}` : "—"],
            ["Livraison de la pièce", c.dateLivraisonPrevue ? formatDate(c.dateLivraisonPrevue) : "—"],
          ].map(([t, v]) => (
            <div key={t} className="px-3 py-2.5 sm:px-4">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{t}</dt>
              <dd className={`mt-0.5 font-medium ${t === "Source" ? "font-mono text-[13px]" : ""}`}>{v}</dd>
            </div>
          ))}
        </dl>

        {/* Alertes */}
        {alertes.length > 0 && (
          <div className="space-y-2 print:hidden">
            {alertes.map((a) => (
              <Alerte key={a.texte} niveau={a.niveau}>
                {a.texte}
              </Alerte>
            ))}
          </div>
        )}

        {/* Articles */}
        <div>
          <h3 className="mb-2 text-sm font-semibold">Articles commandés ({c.lignes.length})</h3>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="tableau">
              <thead>
                <tr>
                  <th className="w-10">#</th>
                  <th className="print:hidden">Référence</th>
                  <th>Désignation</th>
                  <th className="print:hidden">Provenance</th>
                  <th className="text-right">Qté</th>
                  <th className="text-right">Prix HT</th>
                  <th className="text-right">Total HT</th>
                </tr>
              </thead>
              <tbody>
                {c.lignes.map((l, i) => (
                  <tr key={l.id}>
                    <td className="text-slate-400 tabular-nums">{i + 1}</td>
                    <td className="font-mono print:hidden">{l.reference}</td>
                    <td className="min-w-48">
                      <span className="line-clamp-2 print:hidden">{l.designation}</span>
                      <span className="hidden print:inline">{designationSansReference(l.designation, l.reference)}</span>
                    </td>
                    <td className="print:hidden">
                      <StatusBadge famille="provenance" statut={l.provenance} />
                    </td>
                    <td className="text-right tabular-nums">{l.quantite}</td>
                    <td className="whitespace-nowrap text-right tabular-nums">
                      {formatEuros(l.prixUnitaireHT)}
                      {l.remisePct > 0 && <span className="block text-xs text-slate-500">−{l.remisePct} %</span>}
                    </td>
                    <td className="whitespace-nowrap text-right font-medium tabular-nums">{formatEuros(montantLigneHT(l))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="ml-auto mt-4 max-w-xs space-y-1 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">Total HT</dt>
              <dd className="tabular-nums">{formatEuros(c.totalHT)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">TVA</dt>
              <dd className="tabular-nums">{formatEuros(c.totalTVA)}</dd>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5 text-base font-bold">
              <dt>Total TTC</dt>
              <dd className="tabular-nums">{formatEuros(c.totalTTC)}</dd>
            </div>
          </dl>
        </div>

        {c.notes && (
          <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
            <span className="font-medium text-marine-950">Note : </span>
            {c.notes}
          </p>
        )}
      </div>
    </article>
  );
}
