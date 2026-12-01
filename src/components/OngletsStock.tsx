import Link from "next/link";
import { ClipboardCheck, History, LayoutGrid, PackagePlus } from "lucide-react";

const ONGLETS = [
  { href: "/stock", label: "Vue d'ensemble", icone: LayoutGrid },
  { href: "/stock/entree", label: "Entrée de marchandise", icone: PackagePlus },
  { href: "/stock/inventaire", label: "Inventaire", icone: ClipboardCheck },
  { href: "/stock/mouvements", label: "Journal des mouvements", icone: History },
];

export function OngletsStock({ actif }: { actif: string }) {
  return (
    <div className="mb-6 inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-slate-200/80 bg-white p-1 shadow-carte">
      {ONGLETS.map(({ href, label, icone: Icone }) => (
        <Link
          key={href}
          href={href}
          className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
            actif === href ? "bg-marine-900 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-marine-900"
          }`}
        >
          <Icone className={`h-4 w-4 ${actif === href ? "text-orange-400" : "text-slate-400"}`} />
          {label}
        </Link>
      ))}
    </div>
  );
}
