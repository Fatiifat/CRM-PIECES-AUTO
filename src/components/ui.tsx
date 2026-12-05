import Link from "next/link";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Inbox, TriangleAlert, type LucideIcon } from "lucide-react";
import { CLASSES_TON, libelleStatut, tonStatut, type FamilleStatut } from "@/config/statuts";
import { ChampSuggestions, type TypeSuggestion } from "./ChampSuggestions";

/** Affiche ?erreur= et ?ok= transmis après une action. */
export function Messages({ erreur, ok }: { erreur?: string; ok?: string }) {
  return (
    <>
      {erreur && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 print:hidden">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{erreur}</span>
        </div>
      )}
      {ok && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 print:hidden">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{ok}</span>
        </div>
      )}
    </>
  );
}

const pastille = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset";

/** Badge de statut unique pour toute l'application (couleurs dans src/config/statuts.ts). */
export function StatusBadge({ famille, statut }: { famille: FamilleStatut; statut: string }) {
  return (
    <span className={`${pastille} ${CLASSES_TON[tonStatut(famille, statut)]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {libelleStatut(famille, statut)}
    </span>
  );
}

export function BadgeStatut({ statut }: { statut: string }) {
  return <StatusBadge famille="devis" statut={statut} />;
}

export function BadgePaiement({ statut }: { statut: string }) {
  return <StatusBadge famille="paiement" statut={statut} />;
}

export function BadgeStock({ stock, seuil }: { stock: number; seuil: number }) {
  const cls =
    stock === 0
      ? "bg-red-50 text-red-700 ring-red-600/20"
      : stock <= seuil
        ? "bg-amber-50 text-amber-700 ring-amber-600/25"
        : "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
  return (
    <span className={`inline-flex min-w-9 justify-center rounded-md px-2 py-0.5 text-sm font-semibold tabular-nums ring-1 ring-inset ${cls}`}>
      {stock}
    </span>
  );
}

export function EnTete({
  titre,
  description,
  children,
}: {
  titre: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1>{titre}</h1>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

/** Carte chiffre clé avec icône (tableau de bord, stock…). */
export function Indicateur({
  titre,
  valeur,
  detail,
  icone: Icone,
  href,
  accent,
}: {
  titre: string;
  valeur: React.ReactNode;
  detail?: string;
  icone: LucideIcon;
  href?: string;
  accent?: boolean;
}) {
  const contenu = (
    <>
      {accent && <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-400 to-orange-600" />}
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{titre}</p>
        <span
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${
            accent ? "bg-orange-50 text-orange-600" : "bg-marine-50 text-marine-700"
          }`}
        >
          <Icone className="h-[18px] w-[18px]" />
        </span>
      </div>
      <p className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums">{valeur}</p>
      {detail && <p className="mt-2 text-xs text-slate-500">{detail}</p>}
    </>
  );
  const cls = "carte relative block overflow-hidden";
  return href ? (
    <Link href={href} className={`${cls} transition duration-200 hover:-translate-y-0.5 hover:shadow-flottant`}>
      {contenu}
    </Link>
  ) : (
    <div className={cls}>{contenu}</div>
  );
}

/** En-tête d'une carte : icône, titre, lien « Tout voir ». */
export function TitreCarte({
  titre,
  icone: Icone,
  lien,
  libelleLien = "Tout voir",
  compteur,
}: {
  titre: string;
  icone?: LucideIcon;
  lien?: string;
  libelleLien?: string;
  compteur?: number;
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        {Icone && (
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-marine-50 text-marine-700">
            <Icone className="h-4 w-4" />
          </span>
        )}
        <h2>{titre}</h2>
        {compteur !== undefined && compteur > 0 && (
          <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-700">{compteur}</span>
        )}
      </div>
      {lien && (
        <Link href={lien} className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-orange-600">
          {libelleLien} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}

export function Champ({
  label,
  name,
  defaultValue,
  type = "text",
  required,
  placeholder,
  step,
  min,
  autoFocus,
  className,
}: {
  label: string;
  name: string;
  defaultValue?: string | number | null;
  type?: string;
  required?: boolean;
  placeholder?: string;
  step?: string;
  min?: string | number;
  autoFocus?: boolean;
  className?: string;
}) {
  return (
    <label className="block">
      <span className="label">
        {label}
        {required && <span className="text-orange-500"> *</span>}
      </span>
      <input
        className={`input ${className ?? ""}`}
        name={name}
        type={type}
        defaultValue={defaultValue ?? ""}
        required={required}
        placeholder={placeholder}
        step={step}
        min={min}
        autoFocus={autoFocus}
      />
    </label>
  );
}

export function Recherche({
  q,
  placeholder,
  type,
  children,
}: {
  q?: string;
  placeholder: string;
  type: TypeSuggestion;
  children?: React.ReactNode;
}) {
  return (
    <form className="mb-5 flex flex-wrap gap-2">
      <ChampSuggestions type={type} name="q" defaultValue={q} placeholder={placeholder} className="w-full max-w-md" autoFocus />
      {children}
      <button className="btn-secondaire">Rechercher</button>
    </form>
  );
}

export function Vide({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <span className="grid h-10 w-10 place-items-center rounded-full bg-slate-100 text-slate-400">
        <Inbox className="h-5 w-5" />
      </span>
      <p className="text-sm text-slate-500">{children}</p>
    </div>
  );
}

export function LienRetour({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="btn-secondaire mb-4 h-9 px-3 print:hidden"
      title={typeof children === "string" ? `Retour : ${children}` : undefined}
    >
      <ArrowLeft className="h-4 w-4" /> Retour
    </Link>
  );
}

/** En-tête de page : bouton « Retour » (pages détail), titre, description, actions à droite. */
export function PageHeader({
  titre,
  description,
  retour,
  children,
}: {
  titre: React.ReactNode;
  description?: React.ReactNode;
  retour?: { href: string; label?: string };
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-6">
      {retour && (
        <Link href={retour.href} className="btn-secondaire mb-4 h-9 px-3 print:hidden">
          <ArrowLeft className="h-4 w-4" /> {retour.label ?? "Retour"}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-3">{titre}</h1>
          {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
        </div>
        {children && <div className="flex flex-wrap gap-2 print:hidden">{children}</div>}
      </div>
    </div>
  );
}

/** Encadré d'alerte orange avec triangle (doublon, erreur de données…). */
export function Alerte({ children, niveau = "attention" }: { children: React.ReactNode; niveau?: "attention" | "erreur" }) {
  return (
    <div
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${
        niveau === "erreur" ? "border-orange-400 bg-orange-50 font-medium text-orange-900" : "border-orange-300 bg-orange-50/70 text-orange-900"
      }`}
    >
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
      <span>{children}</span>
    </div>
  );
}

export type Colonne<T> = {
  titre: string;
  rendu: (ligne: T) => React.ReactNode;
  className?: string;
};

/** Tableau de données dans une carte blanche (liste → lien vers le détail). */
export function DataTable<T extends { id: string }>({
  colonnes,
  lignes,
  lien,
  vide = "Aucun élément.",
}: {
  colonnes: Colonne<T>[];
  lignes: T[];
  lien?: (ligne: T) => string;
  vide?: string;
}) {
  return (
    <div className="carte overflow-x-auto p-0">
      {lignes.length === 0 ? (
        <Vide>{vide}</Vide>
      ) : (
        <table className="tableau">
          <thead>
            <tr>
              {colonnes.map((c) => (
                <th key={c.titre} className={c.className}>
                  {c.titre}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.id} className={lien ? "relative" : undefined}>
                {colonnes.map((c, i) => (
                  <td key={c.titre} className={c.className}>
                    {i === 0 && lien ? (
                      <Link href={lien(l)} className="lien after:absolute after:inset-0">
                        {c.rendu(l)}
                      </Link>
                    ) : (
                      c.rendu(l)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** Filtres en pastilles (statuts…) sous forme de liens. */
export function Filtres({ options, actif, base }: { options: { valeur: string; label: string; nb?: number }[]; actif?: string; base: string }) {
  return (
    <div className="mb-5 flex flex-wrap gap-2">
      {[{ valeur: "", label: "Tous" }, ...options].map((o) => {
        const sel = (actif ?? "") === o.valeur;
        return (
          <Link
            key={o.valeur}
            href={o.valeur ? `${base}${base.includes("?") ? "&" : "?"}statut=${o.valeur}` : base}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset transition ${
              sel ? "bg-nuit text-white ring-nuit" : "bg-white text-slate-600 ring-slate-200 hover:ring-slate-300"
            }`}
          >
            {o.label}
            {o.nb !== undefined && <span className={`text-xs ${sel ? "text-orange-300" : "text-slate-400"}`}>{o.nb}</span>}
          </Link>
        );
      })}
    </div>
  );
}
