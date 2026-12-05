import { livraisonAction, statutCommandeAction } from "@/app/actions/commandes";

const MOTIFS = ["Garage fermé", "Personne pour réceptionner", "Adresse introuvable", "Refusé", "Autre"];

/** « Livrée » en un clic, ou « Pas livrée » avec la raison (la commande reste à livrer). */
export function BoutonsLivraison({ id, retour }: { id: string; retour: string }) {
  return (
    <div className="space-y-2">
      <form action={livraisonAction.bind(null, id, true)}>
        <input type="hidden" name="retour" value={retour} />
        <button className="btn-succes w-full">Livrée</button>
      </form>
      <form action={livraisonAction.bind(null, id, false)} className="flex gap-2">
        <input type="hidden" name="retour" value={retour} />
        <select name="motif" required defaultValue="" className="input h-9" aria-label="Raison">
          <option value="" disabled>
            Pas livrée, raison…
          </option>
          {MOTIFS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <button className="btn-secondaire h-9 shrink-0">Pas livrée</button>
      </form>
      {/* Le client pro est passé prendre sa pièce lui-même */}
      <form action={statutCommandeAction.bind(null, id, "RETIREE")}>
        <input type="hidden" name="retour" value={retour} />
        <button className="w-full text-center text-xs text-slate-500 underline-offset-2 hover:text-marine-950 hover:underline">Remis en main propre au comptoir</button>
      </form>
    </div>
  );
}
