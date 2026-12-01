import { BOUTIQUE } from "@/config/boutique";
import { formatDate } from "@/lib/format";
import { formatEuros, montantLigneHT, recapTva } from "@/lib/montants";
import { BoutonImprimer } from "./BoutonImprimer";

type Ligne = {
  reference: string;
  designation: string;
  quantite: number;
  prixUnitaireHT: number;
  remisePct: number;
  tauxTva: number;
};

/**
 * Mise en page A4 commune au devis et à la facture.
 * sansReference (devis) : seulement désignation, quantité et prix, pour que le client ne retrouve pas la pièce ailleurs.
 */
export function DocumentImprime(p: {
  titre: string;
  numero: string;
  date: Date;
  infos: [string, string][];
  clientNom: string;
  clientAdresse?: string | null;
  vehicule?: string | null;
  lignes: Ligne[];
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  piedDePage: string;
  sansReference?: boolean;
}) {
  const complet = !p.sansReference;
  const colonneTva = complet || new Set(p.lignes.map((l) => l.tauxTva)).size > 1;
  return (
    <div className="mx-auto max-w-[210mm] bg-white p-8 text-sm text-marine-950 print:p-0">
      <div className="mb-6 flex justify-end print:hidden">
        <BoutonImprimer />
      </div>

      <header className="mb-8 flex justify-between gap-8 border-b-4 border-orange-500 pb-4">
        <div>
          <p className="text-xl font-bold text-marine-900">{BOUTIQUE.nom}</p>
          <p>{BOUTIQUE.adresse}</p>
          <p>
            {BOUTIQUE.codePostal} {BOUTIQUE.ville}
          </p>
          <p>
            {BOUTIQUE.telephone} · {BOUTIQUE.email}
          </p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-bold uppercase text-marine-900">{p.titre}</p>
          <p className="font-mono text-lg">{p.numero}</p>
          <p>Date : {formatDate(p.date)}</p>
          {p.infos.map(([k, v]) => (
            <p key={k}>
              {k} : {v}
            </p>
          ))}
        </div>
      </header>

      <div className="mb-6 flex justify-end">
        <div className="w-72 rounded border border-slate-300 p-3">
          <p className="font-semibold">{p.clientNom}</p>
          {p.clientAdresse && <p className="whitespace-pre-line">{p.clientAdresse}</p>}
          {p.vehicule && <p className="mt-2 text-xs text-slate-600">Véhicule : {p.vehicule}</p>}
        </div>
      </div>

      <table className="mb-4 w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-marine-900 text-left text-xs uppercase">
            {complet && <th className="py-1">Référence</th>}
            <th className="py-1">Désignation</th>
            <th className="py-1 text-right">Qté</th>
            <th className="py-1 text-right">PU HT</th>
            {complet && <th className="py-1 text-right">Remise</th>}
            {colonneTva && <th className="py-1 text-right">TVA</th>}
            <th className="py-1 text-right">Total HT</th>
          </tr>
        </thead>
        <tbody>
          {p.lignes.map((l, i) => (
            <tr key={i} className="border-b border-slate-200">
              {complet && <td className="py-1 font-mono">{l.reference}</td>}
              <td className="py-1">{l.designation}</td>
              <td className="py-1 text-right">{l.quantite}</td>
              {/* Sans colonne remise, le prix unitaire affiché est net */}
              <td className="py-1 text-right">{formatEuros(complet ? l.prixUnitaireHT : Math.round(l.prixUnitaireHT * (1 - l.remisePct / 100)))}</td>
              {complet && <td className="py-1 text-right">{l.remisePct ? `${l.remisePct} %` : ""}</td>}
              {colonneTva && <td className="py-1 text-right">{l.tauxTva} %</td>}
              <td className="py-1 text-right">{formatEuros(montantLigneHT(l))}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mb-8 flex justify-between gap-8">
        <table className="text-xs">
          <thead>
            <tr className="text-left">
              <th className="pr-4">Taux TVA</th>
              <th className="pr-4 text-right">Base HT</th>
              <th className="text-right">Montant TVA</th>
            </tr>
          </thead>
          <tbody>
            {recapTva(p.lignes).map((r) => (
              <tr key={r.taux}>
                <td className="pr-4">{r.taux} %</td>
                <td className="pr-4 text-right">{formatEuros(r.base)}</td>
                <td className="text-right">{formatEuros(r.tva)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="w-64 space-y-1">
          <div className="flex justify-between">
            <dt>Total HT</dt>
            <dd>{formatEuros(p.totalHT)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Total TVA</dt>
            <dd>{formatEuros(p.totalTVA)}</dd>
          </div>
          <div className="flex justify-between border-t-2 border-marine-900 pt-1 text-base font-bold">
            <dt>Total TTC</dt>
            <dd>{formatEuros(p.totalTTC)}</dd>
          </div>
        </dl>
      </div>

      <footer className="border-t border-slate-300 pt-3 text-xs text-slate-600">
        <p className="mb-2">{p.piedDePage}</p>
        <p>
          {BOUTIQUE.nom} — {BOUTIQUE.formeJuridique} — SIRET {BOUTIQUE.siret} — TVA intracom. {BOUTIQUE.tvaIntra}
        </p>
      </footer>
    </div>
  );
}
