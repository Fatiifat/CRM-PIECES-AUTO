"use client";

import { useState } from "react";
import { CircleCheck, Copy, Equal, ImageOff, Info, ShoppingCart, TriangleAlert } from "lucide-react";
import { prixAvecCoefficient } from "@/config/marges";
import { libelles } from "@/config/statuts";
import type { ReglageDelai } from "@/lib/delais";
import { formatEuros } from "@/lib/montants";
import type { OffreVente } from "@/services/vente";

const PROVENANCES = libelles("provenance");
export const nomFournisseur = (code: string) => PROVENANCES[code] ?? code;

/** Prix d'achat net connu : celui payé pour la pièce du magasin (même pièce, même fournisseur). */
export const achatNet = (o: OffreVente) => o.magasin?.prixAchatHT || null;
export function venteHT(o: OffreVente, marge: number | null): number | null {
  const achat = achatNet(o);
  if (marge && achat) return prixAvecCoefficient(achat, marge);
  return o.magasin && o.magasin.prixVenteHT > o.magasin.prixAchatHT ? o.magasin.prixVenteHT : null;
}

export type PropsFiche = {
  o: OffreVente;
  marge: number | null;
  compact: boolean;
  images: boolean;
  coche: boolean;
  /** référence à relier avec « C'est la bonne pièce » ; null = recherche par nom, rien à relier */
  aRelier: string | null;
  /** aRelier est une autre référence que celle cherchée : toutes les pièces sont candidates */
  enLiaison: boolean;
  onCocher: (v: boolean) => void;
  onAjouter: (o: OffreVente, provenance: string, quantite: number) => void;
  onChercher: (q: string) => void;
  onConfirmer: (o: OffreVente, oui: boolean) => void;
  onReglerDelai: (fournisseur: string, r: ReglageDelai | null) => Promise<void>;
};

export function FicheOffre({ o, marge, compact, images, coche, aRelier, enLiaison, onCocher, onAjouter, onChercher, onConfirmer, onReglerDelai }: PropsFiche) {
  const [quantite, setQuantite] = useState(1);
  const [details, setDetails] = useState(false);
  const [reglage, setReglage] = useState<string | null>(null);
  const m = o.magasin;
  const f = o.fournisseurs[0] ?? null;
  const auMagasin = (m?.disponible ?? 0) > 0;
  const source = auMagasin ? "STOCK" : (f?.code ?? null); // le grand bouton prend le magasin d'abord
  const achat = achatNet(o);
  const vente = venteHT(o, marge);
  const chez = (col: "24h" | "48h") => {
    const l = o.fournisseurs.filter((x) => x.delai?.colonne === col && x.quantite !== 0);
    if (!l.length) return "--";
    const q = l.reduce((s, x) => s + (x.quantite ?? 0), 0);
    return l.some((x) => x.quantite === null) ? "?" : q > 10 ? ">10" : String(q);
  };

  return (
    <li className="relative px-3 py-4 text-[13px] sm:pl-4">
      <div className="flex gap-3">
        {/* Case, quantité, repères */}
        <div className="flex shrink-0 items-start gap-2">
          <input type="checkbox" checked={coche} onChange={(e) => onCocher(e.target.checked)} aria-label={`Comparer ${o.reference}`} className="mt-1.5 h-4 w-4 accent-red-700" />
          <input
            type="number"
            min={1}
            value={quantite}
            onChange={(e) => setQuantite(Math.max(1, Math.floor(Number(e.target.value)) || 1))}
            aria-label={`Quantité de ${o.reference}`}
            className="h-7 w-12 rounded border border-slate-300 px-1.5 text-center text-sm"
          />
          <div className="flex flex-col items-center gap-2 pt-1.5">
            <button type="button" onClick={() => setDetails((v) => !v)} aria-expanded={details} aria-label={`Détails de ${o.reference}`} className="text-slate-500 hover:text-red-700">
              <Info className="h-4 w-4" />
            </button>
            <span className={`h-2.5 w-2.5 rounded-full ${auMagasin ? "bg-emerald-600" : "bg-slate-300"}`} title={auMagasin ? "En stock au magasin" : "Pas en stock au magasin"} />
          </div>
        </div>

        <div className="grid min-w-0 flex-1 gap-x-5 gap-y-3 md:grid-cols-[7.5rem_11rem_minmax(0,1fr)] xl:grid-cols-[7.5rem_11rem_minmax(0,1fr)_13rem]">
          {/* Photo + disponibilité */}
          <div className="max-w-[12rem]">
            {!compact && images && (
              <div className="flex h-20 flex-col items-center justify-center gap-1 rounded border border-slate-200 bg-slate-50 text-xs text-slate-400">
                <ImageOff className="h-4 w-4" /> Sans photo
              </div>
            )}
            <table className="mt-1.5 w-full border border-slate-200 text-center text-[11px] first:mt-0">
              <thead className="bg-slate-200/70 text-slate-600">
                <tr>
                  <th className="py-0.5 font-medium">Magasin</th>
                  <th className="border-x border-slate-200 font-medium">24 h</th>
                  <th className="font-medium">48 h</th>
                </tr>
              </thead>
              <tbody>
                <tr className="tabular-nums">
                  <td className={`py-1 ${auMagasin ? "font-semibold" : "text-slate-400"}`}>{m ? m.disponible : "--"}</td>
                  <td className="border-x border-slate-200" title={chez("24h") === "?" ? "Livrable, stock du fournisseur non connecté" : undefined}>
                    {chez("24h")}
                  </td>
                  <td title={chez("48h") === "?" ? "Livrable, stock du fournisseur non connecté" : undefined}>{chez("48h")}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Référence et actions */}
          <div className="space-y-2">
            <p className="flex items-center gap-1.5">
              <span className="font-mono text-[15px] font-bold text-red-700">{m && !f ? m.reference : o.reference}</span>
              <button type="button" onClick={() => navigator.clipboard?.writeText(o.reference)} aria-label={`Copier ${o.reference}`} title="Copier" className="text-slate-400 hover:text-red-700">
                <Copy className="h-3.5 w-3.5" />
              </button>
            </p>
            {(o.lien !== "texte" || o.dejaChoisie) && (
              <p className="text-xs text-slate-500">{o.dejaChoisie ? "Déjà choisie au magasin" : o.lien === "exacte" ? "Référence demandée" : `Équivalent de ${(!enLiaison && aRelier) || o.equivalentDe}`}</p>
            )}
            {aRelier && (enLiaison || o.lien !== "exacte") && (
              <button
                type="button"
                aria-pressed={o.dejaChoisie}
                onClick={() => onConfirmer(o, !o.dejaChoisie)}
                title={o.dejaChoisie ? "Cliquer pour annuler ce choix" : `Retenir cette pièce pour ${aRelier}`}
                className={`flex w-full items-center gap-1.5 rounded border px-2 py-1 text-left text-xs font-semibold leading-tight ${o.dejaChoisie ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-300 hover:border-emerald-600"}`}
              >
                <CircleCheck className="h-3.5 w-3.5 shrink-0" /> C'est la bonne pièce
              </button>
            )}
            {o.equivalences.length > 0 && !compact && (
              <button type="button" onClick={() => onChercher(o.reference)} className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold hover:border-slate-500">
                Articles alternatifs
              </button>
            )}
          </div>

          {/* Description */}
          <div className="min-w-0 space-y-1.5">
            <p className="flex flex-wrap gap-2">
              {o.equivalentDe && (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-800">
                  <Equal className="h-3 w-3" /> Équivalent de {o.equivalentDe}
                </span>
              )}
              {o.lien === "equivalent" && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-900" title="Vérifiez le montage sur le véhicule avant de vendre">
                  <TriangleAlert className="h-3 w-3" /> À contrôler
                </span>
              )}
            </p>
            <p className="font-bold uppercase">{o.designation}</p>
            {o.famille && !compact && <p className="text-slate-600">{o.famille}</p>}
            {m && (
              <p className="text-slate-600">
                Article de la base : <strong className="text-marine-950">{m.reference}</strong>
              </p>
            )}
            {auMagasin && (
              <p className="font-semibold text-emerald-700">
                {m!.disponible} en stock au magasin, casier {m!.emplacement ?? "non renseigné"}
              </p>
            )}
            {o.observation && (
              <p className="font-semibold text-red-700">
                {o.observation.charAt(0) + o.observation.slice(1).toLowerCase()}
                {o.remplacePar && (
                  <>
                    {" "}: remplacée par{" "}
                    <button type="button" onClick={() => onChercher(o.remplacePar!)} className="font-mono underline">
                      {o.remplacePar}
                    </button>
                  </>
                )}
              </p>
            )}
            {!f && <p className="text-slate-600">Pas proposée par nos fournisseurs branchés.</p>}
          </div>

          {/* Prix et grand bouton */}
          <div className="md:col-span-3 xl:col-span-1">
            <dl className="ml-auto grid max-w-[13rem] grid-cols-[1fr_auto] gap-x-4 gap-y-1 tabular-nums">
              <dt className="text-slate-600">Achat net HT</dt>
              <dd className={`text-right ${achat ? "" : "text-slate-500"}`}>{achat ? formatEuros(achat) : "non défini"}</dd>
              <dt className="text-slate-600">Vente HT</dt>
              <dd className="text-right text-[15px] font-bold">{vente === null ? (achat ? "marge ?" : "à saisir") : formatEuros(vente)}</dd>
              {vente !== null && (
                <>
                  <dt className="text-slate-600">Vente TTC</dt>
                  <dd className="text-right font-semibold">{formatEuros(Math.round(vente * (1 + (m?.tauxTva ?? 20) / 100)))}</dd>
                </>
              )}
            </dl>
            {source && (
              <button
                type="button"
                onClick={() => onAjouter(o, source, quantite)}
                aria-label={`Ajouter ${o.reference}, ${source === "STOCK" ? "magasin" : nomFournisseur(source)}`}
                className="ml-auto mt-2 flex h-9 w-full max-w-[13rem] items-center justify-center gap-2 rounded bg-red-700 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
              >
                <ShoppingCart className="h-4 w-4" /> Ajouter
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Fournisseurs : stock, délai, livraison */}
      {o.fournisseurs.length > 0 && (
        <div className="mt-3 overflow-x-auto lg:ml-[7.5rem]">
          <table className="w-full min-w-[40rem] text-left">
            <thead className="text-[11px] text-slate-500">
              <tr>
                {["Fournisseur", "Stock", "Délai", "Livraison", "Tarif HT", "Achat net HT", "Vente HT", ""].map((t, i) => (
                  <th key={i} className={`px-2 py-1 font-medium ${i >= 4 && i <= 6 ? "text-right" : ""}`}>
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {o.fournisseurs.map((x) => (
                <tr key={x.code} className="border-y border-slate-200 bg-slate-50">
                  <td className="px-2 py-1.5 font-semibold">
                    <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${x.quantite === null ? "bg-slate-300" : x.quantite > 0 ? "bg-emerald-600" : "bg-red-600"}`} />
                    {nomFournisseur(x.code)} <span className="font-mono text-xs font-normal text-red-700">{x.reference}</span>
                  </td>
                  <td className="px-2">{x.quantite === null ? <span className="text-slate-500">non connecté</span> : x.quantite === 0 ? <span className="font-semibold text-red-700">rupture</span> : x.quantite}</td>
                  <td className="px-2">
                    <button
                      type="button"
                      onClick={() => setReglage(reglage === x.code ? null : x.code)}
                      title="Délai habituel de ce fournisseur : cliquer pour le régler"
                      className={`rounded px-1.5 py-0.5 text-xs font-semibold ${x.delai ? "bg-emerald-100 text-emerald-800" : "border border-dashed border-slate-400 text-slate-600 hover:border-red-700"}`}
                    >
                      {x.delai?.libelle ?? "à régler"}
                    </button>
                  </td>
                  <td className="px-2">{x.delai?.livraison ?? "--"}</td>
                  <td className="px-2 text-right tabular-nums text-slate-500" title="Tarif du fournisseur, avant votre remise">
                    {formatEuros(x.tarifHT)}
                  </td>
                  <td className="px-2 text-right tabular-nums">{achat ? formatEuros(achat) : "non défini"}</td>
                  <td className="px-2 text-right font-bold tabular-nums">{vente === null ? (achat ? "marge ?" : "à saisir") : formatEuros(vente)}</td>
                  <td className="py-1 pl-2 text-right">
                    <button
                      type="button"
                      onClick={() => onAjouter(o, x.code, quantite)}
                      aria-label={`Ajouter ${x.reference}, ${nomFournisseur(x.code)}`}
                      className="inline-flex h-7 items-center gap-1.5 rounded bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" /> Ajouter
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {reglage && (
        <FormulaireDelai
          fournisseur={reglage}
          initial={o.fournisseurs.find((x) => x.code === reglage)?.reglage ?? null}
          onFermer={() => setReglage(null)}
          onValider={async (r) => {
            await onReglerDelai(reglage, r);
            setReglage(null);
          }}
        />
      )}
      {details && (
        <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-3 lg:ml-[7.5rem]">
          <p className="mb-1 font-semibold">Références équivalentes dans les autres marques</p>
          {o.equivalences.length ? (
            <p className="flex flex-wrap gap-1.5">
              {o.equivalences.map((e) => (
                <span key={e} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-xs">
                  {e}
                </span>
              ))}
            </p>
          ) : (
            <p className="text-slate-500">Aucune connue du CRM.</p>
          )}
        </div>
      )}
    </li>
  );
}

function FormulaireDelai({ fournisseur, initial, onFermer, onValider }: { fournisseur: string; initial: ReglageDelai | null; onFermer: () => void; onValider: (r: ReglageDelai | null) => Promise<void> }) {
  const [jours, setJours] = useState(String(initial?.delaiJours ?? 1));
  const [limite, setLimite] = useState(initial?.heureLimite ? String(initial.heureLimite) : "");
  return (
    <div className="mt-2 flex flex-wrap items-end gap-3 rounded border border-slate-300 bg-white p-3 lg:ml-[7.5rem]">
      <p className="w-full font-semibold">Délai habituel de {nomFournisseur(fournisseur)} (pour toutes ses pièces)</p>
      <label className="text-xs text-slate-600">
        Livré
        <select value={jours} onChange={(e) => setJours(e.target.value)} className="input mt-1 h-8 w-auto py-0">
          <option value="0">le jour même</option>
          <option value="1">sous 24 h</option>
          <option value="2">sous 48 h</option>
          {[3, 4, 5, 7, 10].map((j) => (
            <option key={j} value={j}>
              sous {j} jours
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-slate-600">
        Si commandé avant
        <select value={limite} onChange={(e) => setLimite(e.target.value)} className="input mt-1 h-8 w-auto py-0">
          <option value="">pas d'heure limite</option>
          {Array.from({ length: 13 }, (_, i) => i + 8).map((h) => (
            <option key={h} value={h}>
              {h} h
            </option>
          ))}
        </select>
      </label>
      <button type="button" onClick={() => onValider({ delaiJours: Number(jours), heureLimite: limite ? Number(limite) : null })} className="btn-primaire h-8 px-3 text-xs">
        Enregistrer
      </button>
      {initial && (
        <button type="button" onClick={() => onValider(null)} className="btn-secondaire h-8 px-3 text-xs">
          Retirer
        </button>
      )}
      <button type="button" onClick={onFermer} className="h-8 text-xs text-slate-500 hover:underline">
        Annuler
      </button>
    </div>
  );
}
