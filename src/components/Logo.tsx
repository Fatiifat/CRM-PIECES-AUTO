import { Wrench } from "lucide-react";
import { BOUTIQUE } from "@/config/boutique";

// TODO (Sofiane) : remplacer l'icône par le vrai logo de la boutique (fichier dans public/, ex. public/logo.svg).
export function Logo({ sousTitre = "Gestion comptoir" }: { sousTitre?: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-orange-400 to-orange-600 shadow-lg shadow-orange-500/30">
        <Wrench className="h-[18px] w-[18px] text-white" strokeWidth={2.5} />
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold leading-tight text-white">{BOUTIQUE.nom}</p>
        <p className="text-[11px] text-slate-400">{sousTitre}</p>
      </div>
    </div>
  );
}
