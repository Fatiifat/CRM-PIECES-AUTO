"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  FileMinus,
  FileText,
  Landmark,
  Mail,
  Map,
  MonitorDot,
  PackageCheck,
  PackagePlus,
  Receipt,
  RotateCcw,
  ScanLine,
  ShoppingCart,
  Truck,
  Undo2,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

/** Clés des compteurs rouges (éléments en attente), calculés dans le layout. */
export type Compteurs = Partial<Record<"aLivrer" | "regularisation" | "retours" | "remboursements" | "messages", number>>;

type Lien = { href: string; label: string; icone: LucideIcon; compteur?: keyof Compteurs };

export const GROUPES: { titre: string; liens: Lien[] }[] = [
  {
    titre: "Commercial",
    liens: [
      { href: "/commandes", label: "Commandes", icone: ShoppingCart },
      { href: "/a-livrer", label: "À livrer", icone: PackageCheck, compteur: "aLivrer" },
      { href: "/supervision-livraison", label: "Supervision livraison", icone: MonitorDot },
      { href: "/devis", label: "Devis", icone: FileText },
      { href: "/factures", label: "Factures", icone: Receipt },
      { href: "/regularisation", label: "Régularisation paiements", icone: Wallet, compteur: "regularisation" },
      { href: "/retours", label: "Retours", icone: RotateCcw, compteur: "retours" },
      { href: "/avoirs", label: "Avoirs", icone: FileMinus },
      { href: "/remboursements", label: "Remboursements", icone: Undo2, compteur: "remboursements" },
      { href: "/messagerie", label: "Messagerie", icone: Mail, compteur: "messages" },
      { href: "/clients", label: "Clients", icone: Users },
    ],
  },
  {
    titre: "Opérations",
    liens: [
      { href: "/stock", label: "Stock", icone: Boxes },
      { href: "/stock/entree", label: "Réception (saisie terrain)", icone: ScanLine },
      { href: "/produits/nouveau", label: "Créer un article", icone: PackagePlus },
      { href: "/stock/inventaire", label: "Inventaire", icone: ClipboardCheck },
      { href: "/livraison", label: "Livraison", icone: Truck },
      { href: "/carte-tournee", label: "Carte de tournée", icone: Map },
      { href: "/produits", label: "Catalogue articles", icone: ClipboardList },
    ],
  },
  {
    titre: "Pilotage",
    liens: [
      { href: "/", label: "KPI Dashboard", icone: BarChart3 },
      { href: "/caisse", label: "Caisse", icone: Landmark },
    ],
  },
];

const TOUS = GROUPES.flatMap((g) => g.liens.map((l) => l.href));

/** Lien actif = le plus long préfixe correspondant (/stock/entree n'active pas /stock). */
function lienActif(chemin: string): string | undefined {
  return TOUS.filter((h) => (h === "/" ? chemin === "/" : chemin === h || chemin.startsWith(h + "/")))
    .sort((a, b) => b.length - a.length)[0];
}

export function Navigation({ compteurs = {} }: { compteurs?: Compteurs }) {
  const actif = lienActif(usePathname());

  return (
    <nav className="space-y-6">
      {GROUPES.map((g) => (
        <div key={g.titre}>
          <p className="mb-1.5 px-3 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-slate-400/70">{g.titre}</p>
          <ul className="space-y-0.5">
            {g.liens.map((l) => {
              const estActif = l.href === actif;
              const Icone = l.icone;
              const nb = l.compteur ? compteurs[l.compteur] ?? 0 : 0;
              return (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    aria-current={estActif ? "page" : undefined}
                    className={`relative flex items-center gap-3 rounded-lg px-3 py-[7px] text-[13.5px] font-medium transition-colors ${
                      estActif ? "bg-accent/10 text-accent" : "text-slate-300 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    {estActif && <span className="absolute inset-y-1 left-0 w-[3px] rounded-r-full bg-accent" />}
                    <Icone className={`h-[17px] w-[17px] shrink-0 ${estActif ? "text-accent" : "text-slate-400"}`} strokeWidth={2} />
                    <span className="flex-1 truncate">{l.label}</span>
                    {nb > 0 && (
                      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1.5 text-[11px] font-semibold text-white">
                        {nb > 99 ? "99+" : nb}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
