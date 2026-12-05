import { notFound } from "next/navigation";
import { ajusterStockAction, entreeStockAction, modifierProduitAction, prixFournisseursAction } from "@/app/actions/produits";
import { libelles } from "@/config/statuts";
import { ChampsProduit } from "@/components/FormulaireProduit";
import { BadgeStock, LienRetour, Messages, Vide } from "@/components/ui";
import { formatDateHeure } from "@/lib/format";
import { formatEuros, versEurosSaisie } from "@/lib/montants";
import { ficheProduit } from "@/services/produits";
import { disponible, quantitesReservees } from "@/services/reservations";
import { LIBELLES_MOUVEMENT } from "@/services/stock";
import { exigerUtilisateur } from "@/lib/auth";

export default async function FicheProduit({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  await exigerUtilisateur();
  const { id } = await params;
  const { erreur, ok } = await searchParams;
  const p = await ficheProduit(id);
  if (!p) notFound();
  const reserve = (await quantitesReservees([p.id]))[p.id] ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <LienRetour href="/produits">Produits</LienRetour>
        <h1>
          <span className="font-mono">{p.reference}</span> — {p.designation}
        </h1>
      </div>
      <Messages erreur={erreur} ok={ok} />

      {/* Suivi en magasin : où est la pièce, combien, quelle valeur */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="carte">
          <p className="label">Stock en magasin</p>
          <p className="text-3xl">
            <BadgeStock stock={p.stock} seuil={p.seuilAlerte} />
          </p>
          <p className="mt-1 text-xs text-slate-500">Seuil d'alerte : {p.seuilAlerte}</p>
          {reserve > 0 && (
            <p className="mt-1 text-xs font-medium text-amber-800">
              {reserve} réservé(s) · {disponible(p.stock, reserve)} disponible(s)
            </p>
          )}
        </div>
        <div className="carte">
          <p className="label">Emplacement</p>
          <p className="font-mono text-2xl font-bold">{p.emplacement ?? "—"}</p>
        </div>
        <div className="carte">
          <p className="label">Prix vente HT</p>
          <p className="text-2xl font-bold">{formatEuros(p.prixVenteHT)}</p>
          <p className="mt-1 text-xs text-slate-500">Achat : {formatEuros(p.prixAchatHT)}</p>
        </div>
        <div className="carte">
          <p className="label">Valeur du stock (achat)</p>
          <p className="text-2xl font-bold">{formatEuros(p.stock * p.prixAchatHT)}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form action={entreeStockAction.bind(null, p.id)} className="carte space-y-3">
          <h2>Entrée de marchandise</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="label">Quantité reçue *</span>
              <input name="quantite" type="number" min={1} required className="input" />
            </label>
            <label className="block sm:col-span-2">
              <span className="label">Motif / fournisseur</span>
              <input name="motif" placeholder="Livraison fournisseur, BL n°…" className="input" />
            </label>
          </div>
          <button className="btn-succes">+ Ajouter au stock</button>
        </form>

        <form action={ajusterStockAction.bind(null, p.id)} className="carte space-y-3">
          <h2>Inventaire / ajustement</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="label">Quantité comptée *</span>
              <input name="stockCompte" type="number" min={0} required className="input" />
            </label>
            <label className="block sm:col-span-2">
              <span className="label">Motif</span>
              <input name="motif" placeholder="Inventaire, casse, perte…" className="input" />
            </label>
          </div>
          <button className="btn-secondaire">Corriger le stock</button>
        </form>
      </div>

      <form action={prixFournisseursAction.bind(null, p.id)} className="carte space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2>Prix d'achat chez les fournisseurs</h2>
          <p className="text-xs text-slate-500">Prix de vente HT : {formatEuros(p.prixVenteHT)} · laisser vide si non référencé</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          {Object.entries(libelles("provenance"))
            .filter(([code]) => code !== "STOCK")
            .map(([code, nom]) => {
              const prix = p.prixFournisseurs.find((x) => x.fournisseur === code)?.prixAchatHT;
              const meilleur = prix != null && prix === Math.min(...p.prixFournisseurs.map((x) => x.prixAchatHT));
              const marge = prix != null && p.prixVenteHT > 0 ? Math.round(((p.prixVenteHT - prix) / p.prixVenteHT) * 100) : null;
              return (
                <label
                  key={code}
                  className={`block rounded-lg border p-3 ${meilleur ? "border-emerald-300 bg-emerald-50/60" : "border-slate-200"}`}
                >
                  <span className="label flex justify-between">
                    {nom} (€ HT)
                    {meilleur && <span className="text-emerald-700">meilleur prix</span>}
                  </span>
                  <input
                    name={`prix_${code}`}
                    defaultValue={prix != null ? versEurosSaisie(prix) : ""}
                    inputMode="decimal"
                    className="input"
                  />
                  {marge != null && <span className="mt-1 block text-xs text-slate-500">marge {marge} %</span>}
                </label>
              );
            })}
        </div>
        <button className="btn-secondaire">Enregistrer les prix</button>
      </form>

      <section className="carte overflow-x-auto">
        <h2 className="mb-2">Journal des mouvements</h2>
        {p.mouvements.length === 0 ? (
          <Vide>Aucun mouvement.</Vide>
        ) : (
          <table className="tableau">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th className="text-right">Quantité</th>
                <th className="text-right">Stock après</th>
                <th>Motif</th>
                <th>Par</th>
              </tr>
            </thead>
            <tbody>
              {p.mouvements.map((m) => (
                <tr key={m.id}>
                  <td>{formatDateHeure(m.date)}</td>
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
      </section>

      <form action={modifierProduitAction.bind(null, p.id)} className="carte space-y-3">
        <h2>Fiche produit</h2>
        <ChampsProduit p={p} />
        <p className="text-xs text-slate-500">Le stock ne se modifie pas ici : utilisez une entrée ou un inventaire (traçabilité).</p>
        <button className="btn-secondaire">Enregistrer</button>
      </form>
    </div>
  );
}
