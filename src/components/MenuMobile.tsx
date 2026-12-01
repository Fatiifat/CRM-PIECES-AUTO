"use client";

import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { Navigation, type Compteurs } from "./Navigation";

/** Menu tiroir pour téléphone (la barre latérale est masquée sur petit écran). */
export function MenuMobile({ compteurs, pied }: { compteurs: Compteurs; pied: React.ReactNode }) {
  const [ouvert, setOuvert] = useState(false);
  const chemin = usePathname();
  useEffect(() => setOuvert(false), [chemin]);

  return (
    <div className="lg:hidden">
      <button type="button" onClick={() => setOuvert(true)} className="btn-secondaire btn-icone" aria-label="Ouvrir le menu">
        <Menu className="h-5 w-5" />
      </button>
      {ouvert && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-marine-950/60 backdrop-blur-sm" onClick={() => setOuvert(false)} />
          <div className="relative flex w-72 flex-col gap-6 bg-nuit p-5 shadow-flottant">
            <div className="flex items-center justify-between">
              <Logo />
              <button type="button" onClick={() => setOuvert(false)} className="text-marine-300 hover:text-white" aria-label="Fermer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="-mx-2 flex-1 overflow-y-auto">
              <Navigation compteurs={compteurs} />
            </div>
            <div>{pied}</div>
          </div>
        </div>
      )}
    </div>
  );
}
