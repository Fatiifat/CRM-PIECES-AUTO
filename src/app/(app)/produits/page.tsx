import Link from "next/link";
import { ChampSuggestions } from "@/components/ChampSuggestions";
import { Plus } from "lucide-react";
import { BadgeStock, EnTete, Vide } from "@/components/ui";
import { formatEuros } from "@/lib/montants";
import { compterParCategorie, rechercherProduits, TRIS } from "@/services/produits";
import { exigerUtilisateur } from "@/lib/auth";

type Filtres = { q?: string; alerte?: string; categorie?: string; tri?: string };

function lien(f: Filtres, changement: Partial<Filtres>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...changement })) if (v) p.set(k, v);
  const s = p.toString();
  return `/produits${s ? `?${s}` : ""}`;
}

export default async function PageProduits({ searchParams }: { searchParams: Promise<Filtres> }) {
  await exigerUtilisateur();
  const f = await searchParams;
  const [produits, compte] = await Promise.all([
    rechercherProduits(f.q, { alerte: f.alerte === "1", categorie: f.categorie, tri: f.tri }),
    compterParCategorie(),
  ]);

  const itemFamille = (valeur: string | undefined, libelle: string, nombre: number) => {
    const actif = (f.categorie ?? "") === (valeur ?? "");
    return (
      <li key={libelle} className={`shrink-0 ${nombre === 0 && !actif ? "hidden lg:block" : ""}`}>
        <Link
          href={lien(f, { categorie: valeur })}
          className={`flex items-center justify-between gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors ${
            actif ? "bg-orange-50 font-semibold text-orange-700" : "text-marine-800 hover:bg-slate-50"
          } ${nombre === 0 && !actif ? "opacity-45" : ""}`}
        >
          <span className="truncate">{libelle}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
              actif ? "bg-orange-500 text-white" : "bg-slate-100 text-slate-500"
            }`}
          >
            {nombre}
          </span>
        </Link>
      </li>
    );
  };

  return (
    <div>
      <EnTete
        titre={f.categorie && f.categorie !== "AUCUNE" ? f.categorie : "Produits"}
        description={`${produits.length} pièce(s) · recherche par référence, code-barres, nom ou véhicule`}
      >
        <Link href="/produits/nouveau" className="btn-primaire">
          <Plus className="h-4 w-4" strokeWidth={2.5} /> Nouveau produit
        </Link>
      </EnTete>

      <div className="flex flex-col gap-4 lg:flex-row">
        {/* Familles de pièces */}
        <aside className="carte h-fit min-w-0 shrink-0 p-2 lg:sticky lg:top-24 lg:w-64">
          <p className="hidden px-3 pb-2 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 lg:block">
            Familles de pièces
          </p>
          {/* Téléphone : pastilles défilantes ; ordinateur : liste verticale */}
          <ul className="flex gap-1 overflow-x-auto lg:block lg:space-y-0.5">
            {itemFamille(undefined, "Toutes les pièces", compte.total)}
            {compte.categories.map((c) => itemFamille(c.nom, c.nom, c.nombre))}
            {compte.sansCategorie > 0 && itemFamille("AUCUNE", "Non classé", compte.sansCategorie)}
          </ul>
        </aside>

        <div className="min-w-0 flex-1">
          <form className="mb-4 flex flex-wrap items-center gap-2">
            {f.categorie && <input type="hidden" name="categorie" value={f.categorie} />}
            <ChampSuggestions
              type="produits"
              name="q"
              defaultValue={f.q}
              placeholder="Référence, code-barres, pièce, marque, véhicule (ex. clio)…"
              className="min-w-[14rem] flex-1"
              autoFocus
            />
            <select name="tri" defaultValue={f.tri ?? "reference"} className="input w-auto">
              {Object.entries(TRIS).map(([v, l]) => (
                <option key={v} value={v}>
                  Trier : {l}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="alerte" value="1" defaultChecked={f.alerte === "1"} /> En alerte
            </label>
            <button className="btn-secondaire">Rechercher</button>
          </form>

          <div className="carte overflow-x-auto p-0">
            {produits.length === 0 ? (
              <Vide>Aucun produit.</Vide>
            ) : (
              <table className="tableau">
                <thead>
                  <tr>
                    <th>Référence</th>
                    <th>Désignation</th>
                    <th>Famille</th>
                    <th>Marque</th>
                    <th>Empl.</th>
                    <th className="text-right">Prix HT</th>
                    <th className="text-right">Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {produits.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <Link href={`/produits/${p.id}`} className="lien font-mono">
                          {p.reference}
                        </Link>
                      </td>
                      <td>
                        {p.designation}
                        {p.compatibilite && <span className="block text-xs text-slate-500">{p.compatibilite}</span>}
                      </td>
                      <td className="whitespace-nowrap text-xs text-slate-600">{p.categorie ?? <span className="text-slate-400">—</span>}</td>
                      <td>{p.marque}</td>
                      <td className="font-mono">{p.emplacement}</td>
                      <td className="text-right">{formatEuros(p.prixVenteHT)}</td>
                      <td className="text-right">
                        <BadgeStock stock={p.stock} seuil={p.seuilAlerte} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-500">{produits.length} produit(s)</p>
        </div>
      </div>
    </div>
  );
}
