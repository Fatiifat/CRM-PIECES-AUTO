"use client";

import { Printer } from "lucide-react";

export function BoutonImprimer({ libelle = "Imprimer / Enregistrer en PDF", secondaire }: { libelle?: string; secondaire?: boolean }) {
  return (
    <button onClick={() => window.print()} className={`${secondaire ? "btn-secondaire" : "btn-primaire"} print:hidden`}>
      <Printer className="h-4 w-4" /> {libelle}
    </button>
  );
}
