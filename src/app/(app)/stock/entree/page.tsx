import { entreeRapideAction } from "@/app/actions/produits";
import { OngletsStock } from "@/components/OngletsStock";
import { ChampSuggestions } from "@/components/ChampSuggestions";
import { BoutonScanSoumettre } from "@/components/ScannerCamera";
import { Messages } from "@/components/ui";
import { exigerUtilisateur } from "@/lib/auth";

// Saisie rapide de réception : référence (ou douchette code-barres) + quantité, Entrée, suivante.
export default async function EntreeStock({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; ok?: string; motif?: string }>;
}) {
  await exigerUtilisateur();
  const { erreur, ok, motif } = await searchParams;
  return (
    <div className="max-w-3xl">
      <h1 className="mb-6">Stock magasin</h1>
      <OngletsStock actif="/stock/entree" />
      <Messages erreur={erreur} ok={ok} />
      <form action={entreeRapideAction} className="carte space-y-3">
        <h2>Entrée de marchandise</h2>
        <p className="text-sm text-slate-500">
          Scannez la pièce (ou tapez sa référence) : l'entrée est enregistrée aussitôt avec la quantité indiquée (1 par
          défaut). Pour 5 pièces identiques : mettez 5, puis scannez une fois. Le motif est conservé pour la ligne suivante.
        </p>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="block sm:col-span-2">
            <span className="label">Code-barres ou référence *</span>
            <ChampSuggestions type="produits" mode="remplir" name="reference" required autoFocus inputClassName="font-mono" />
          </label>
          <label className="block">
            <span className="label">Quantité *</span>
            <input name="quantite" type="number" min={1} defaultValue={1} required className="input" />
          </label>
          <label className="block">
            <span className="label">Motif / BL</span>
            <input name="motif" defaultValue={motif ?? ""} className="input" />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-succes">+ Enregistrer l'entrée</button>
          <BoutonScanSoumettre champ="reference" />
        </div>
      </form>
    </div>
  );
}
