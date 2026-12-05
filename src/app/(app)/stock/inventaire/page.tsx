import { inventaireAction } from "@/app/actions/produits";
import { OngletsStock } from "@/components/OngletsStock";
import { ChampSuggestions } from "@/components/ChampSuggestions";
import { ScanInventaire } from "@/components/ScanInventaire";
import { Messages, Vide } from "@/components/ui";
import { rechercherProduits } from "@/services/produits";
import { exigerUtilisateur } from "@/lib/auth";

// Inventaire ponctuel : filtrer (ex. une allée), saisir les quantités comptées, valider.
export default async function Inventaire({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; erreur?: string; ok?: string }>;
}) {
  await exigerUtilisateur();
  const { q, erreur, ok } = await searchParams;
  const produits = (await rechercherProduits(q, { limite: 500 })).sort((a, b) =>
    (a.emplacement ?? "~").localeCompare(b.emplacement ?? "~"),
  );

  return (
    <div>
      <h1 className="mb-6">Stock magasin</h1>
      <OngletsStock actif="/stock/inventaire" />
      <Messages erreur={erreur} ok={ok} />

      <form className="mb-4 flex flex-wrap gap-2">
        <ChampSuggestions type="produits" mode="remplir" soumettre name="q" defaultValue={q} placeholder="Filtrer : emplacement (ex. A3), famille, référence…" className="w-full max-w-md" />
        <button className="btn-secondaire">Filtrer</button>
      </form>
      <ScanInventaire />

      <form action={inventaireAction} className="carte overflow-x-auto p-0">
        <input type="hidden" name="filtre" value={q ?? ""} />
        {produits.length === 0 ? (
          <Vide>Aucun produit.</Vide>
        ) : (
          <>
            <table className="tableau">
              <thead>
                <tr>
                  <th>Emplacement</th>
                  <th>Référence</th>
                  <th>Désignation</th>
                  <th className="text-right">Stock théorique</th>
                  <th className="w-36">Quantité comptée</th>
                </tr>
              </thead>
              <tbody>
                {produits.map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono">{p.emplacement}</td>
                    <td className="font-mono">{p.reference}</td>
                    <td>{p.designation}</td>
                    <td className="text-right font-semibold">{p.stock}</td>
                    <td>
                      <input
                        name={`compte_${p.id}`}
                        type="number"
                        min={0}
                        className="input py-1"
                        data-codes={[p.reference, p.codeBarre].filter(Boolean).join("|")}
                        data-libelle={p.reference}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex items-center justify-between p-4">
              <p className="text-xs text-slate-500">
                Seules les lignes renseignées sont prises en compte. Chaque écart crée un ajustement dans le journal.
              </p>
              <button className="btn-primaire">Valider l'inventaire</button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
