import { Check, X } from "lucide-react";
import { livraisonAction } from "@/app/actions/commandes";

const MOTIFS = ["Garage fermé", "Personne pour réceptionner", "Adresse introuvable", "Refusé", "Autre"];

/** Deux boutons : « Livrée » ou « Pas livrée » (raison facultative ; la commande reste alors à livrer). */
export function BoutonsLivraison({ id, retour }: { id: string; retour: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <form action={livraisonAction.bind(null, id, true)}>
        <input type="hidden" name="retour" value={retour} />
        <button className="btn-succes h-8 px-3 text-xs">
          <Check className="h-3.5 w-3.5" /> Livrée
        </button>
      </form>
      <form action={livraisonAction.bind(null, id, false)} className="flex items-center gap-1.5">
        <input type="hidden" name="retour" value={retour} />
        <select name="motif" defaultValue="" className="input h-8 w-auto py-0 text-xs" aria-label="Raison (facultatif)">
          <option value="">Raison…</option>
          {MOTIFS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <button className="btn-secondaire h-8 px-3 text-xs">
          <X className="h-3.5 w-3.5" /> Pas livrée
        </button>
      </form>
    </div>
  );
}
