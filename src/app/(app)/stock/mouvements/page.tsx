import Link from "next/link";
import { OngletsStock } from "@/components/OngletsStock";
import { ChampSuggestions } from "@/components/ChampSuggestions";
import { Vide } from "@/components/ui";
import { formatDateHeure } from "@/lib/format";
import { journalMouvements, LIBELLES_MOUVEMENT } from "@/services/stock";
import { exigerUtilisateur } from "@/lib/auth";

export default async function JournalMouvements({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string }>;
}) {
  await exigerUtilisateur();
  const { q, type } = await searchParams;
  const mouvements = await journalMouvements({ q, type });

  return (
    <div>
      <h1 className="mb-6">Stock magasin</h1>
      <OngletsStock actif="/stock/mouvements" />
      <form className="mb-4 flex flex-wrap gap-2">
        <ChampSuggestions type="produits" mode="remplir" soumettre name="q" defaultValue={q} placeholder="Référence, désignation, motif, n° facture…" className="w-full max-w-md" />
        <select name="type" defaultValue={type ?? ""} className="input w-auto">
          <option value="">Tous les types</option>
          {Object.entries(LIBELLES_MOUVEMENT).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button className="btn-secondaire">Filtrer</button>
      </form>
      <div className="carte overflow-x-auto p-0">
        {mouvements.length === 0 ? (
          <Vide>Aucun mouvement.</Vide>
        ) : (
          <table className="tableau">
            <thead>
              <tr>
                <th>Date</th>
                <th>Référence</th>
                <th>Désignation</th>
                <th>Type</th>
                <th className="text-right">Quantité</th>
                <th className="text-right">Stock après</th>
                <th>Motif</th>
                <th>Par</th>
              </tr>
            </thead>
            <tbody>
              {mouvements.map((m) => (
                <tr key={m.id}>
                  <td>{formatDateHeure(m.date)}</td>
                  <td>
                    <Link href={`/produits/${m.produitId}`} className="lien font-mono">
                      {m.produit.reference}
                    </Link>
                  </td>
                  <td>{m.produit.designation}</td>
                  <td>{LIBELLES_MOUVEMENT[m.type] ?? m.type}</td>
                  <td className={`text-right font-semibold ${m.quantite > 0 ? "text-emerald-700" : "text-red-700"}`}>
                    {m.quantite > 0 ? `+${m.quantite}` : m.quantite}
                  </td>
                  <td className="text-right">{m.stockApres}</td>
                  <td>{m.motif}</td>
                  <td className="text-slate-500">{m.utilisateur}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
