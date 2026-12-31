"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, ShoppingCart, Trash2, Truck, X } from "lucide-react";
import { COEFFICIENTS, libelleCoefficient } from "@/config/marges";
import { calculerTotaux, formatEuros } from "@/lib/montants";
import { aCommander, prixVente, type LignePanier } from "@/lib/panier";
import { nomFournisseur } from "./FicheOffre";

export const totauxPanier = (panier: LignePanier[]) =>
  calculerTotaux(panier.map((l) => ({ quantite: l.quantite, prixUnitaireHT: prixVente(l) ?? 0, remisePct: 0, tauxTva: l.tauxTva })));

export function ChoixMarge({ marge, onChange, className = "" }: { marge: number | null; onChange: (m: number | null) => void; className?: string }) {
  return (
    <select value={marge ?? ""} onChange={(e) => onChange(Number(e.target.value) || null)} aria-label="Marge appliquée à toutes les pièces" className={`input h-8 w-auto py-0 text-xs text-marine-950 ${className}`}>
      <option value="">Choisir…</option>
      {COEFFICIENTS.map((c) => (
        <option key={c} value={c}>
          {libelleCoefficient(c)}
        </option>
      ))}
    </select>
  );
}

/** Panier ouvert sur le côté : quantités, prix nets, marges, liste à commander, puis devis ou commande. */
export function PanneauPanier(p: {
  panier: LignePanier[];
  marge: number | null;
  client: { nom: string; pro: boolean } | null;
  livraison: boolean;
  arriveePrevue: string;
  bloque: string | null;
  erreur: string;
  enCours: boolean;
  onFermer: () => void;
  onMarge: (m: number | null) => void;
  onModifier: (cle: string, c: Partial<LignePanier>) => void;
  onRetirer: (cle: string) => void;
  onLivraison: (v: boolean) => void;
  onArrivee: (v: string) => void;
  onEnregistrer: (type: "devis" | "commande") => void;
}) {
  const [copie, setCopie] = useState("");
  const fermer = useRef<HTMLButtonElement>(null);
  const { onFermer } = p;
  useEffect(() => {
    fermer.current?.focus();
    const echap = (e: KeyboardEvent) => e.key === "Escape" && onFermer();
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  const totaux = totauxPanier(p.panier);
  const commandes = Object.entries(aCommander(p.panier));

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-marine-950/50" onClick={onFermer} />
      <div role="dialog" aria-modal="true" aria-label="Panier" className="relative flex w-full max-w-md flex-col bg-white shadow-flottant">
        <header className="flex items-center justify-between gap-3 bg-nuit px-4 py-3 text-white">
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-semibold">
              <ShoppingCart className="h-4 w-4" /> Panier
            </p>
            <p className="truncate text-xs text-slate-300">{p.client?.nom ?? "Client à choisir"}</p>
          </div>
          <label className="ml-auto flex items-center gap-1.5 text-xs">
            Marge <ChoixMarge marge={p.marge} onChange={p.onMarge} />
          </label>
          <button ref={fermer} type="button" onClick={onFermer} aria-label="Fermer le panier" className="rounded p-1 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {p.panier.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Le panier est vide.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {p.panier.map((l) => (
                <Ligne key={l.cle} l={l} onModifier={(c) => p.onModifier(l.cle, c)} onRetirer={() => p.onRetirer(l.cle)} />
              ))}
            </ul>
          )}
          {commandes.map(([code, pieces]) => (
            <div key={code} className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-amber-900">À commander chez {nomFournisseur(code)}</p>
                <button
                  type="button"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(pieces.map((x) => `${x.reference} x ${x.quantite}`).join("\n"))
                      .then(() => setCopie(code))
                      .catch(() => setCopie(""))
                  }
                  className="inline-flex items-center gap-1 font-medium text-amber-900 hover:underline"
                >
                  <Copy className="h-3 w-3" /> {copie === code ? "Copié" : "Copier la liste"}
                </button>
              </div>
              <p className="mt-1 select-all font-mono">{pieces.map((x) => `${x.reference} × ${x.quantite}`).join(", ")}</p>
              <p className="mt-1.5 text-amber-800">Pas encore envoyé automatiquement : passez cette commande chez {nomFournisseur(code)}.</p>
            </div>
          ))}
          {p.panier.length > 0 && p.client?.pro && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={p.livraison} onChange={(e) => p.onLivraison(e.target.checked)} className="h-4 w-4 accent-red-700" />
              <Truck className="h-4 w-4 text-slate-400" /> Livrer ce client (commande)
            </label>
          )}
          {commandes.length > 0 && (
            <label className="block text-xs text-slate-500">
              Arrivée prévue au magasin (commande)
              <input type="date" value={p.arriveePrevue} onChange={(e) => p.onArrivee(e.target.value)} className="input mt-1 h-9" />
            </label>
          )}
        </div>
        <footer className="space-y-3 border-t border-slate-200 p-4">
          <dl className="space-y-1 text-sm tabular-nums">
            <div className="flex justify-between text-slate-500">
              <dt>Total HT</dt>
              <dd>{formatEuros(totaux.totalHT)}</dd>
            </div>
            <div className="flex justify-between text-base font-semibold">
              <dt>Total TTC</dt>
              <dd>{formatEuros(totaux.totalTTC)}</dd>
            </div>
          </dl>
          {(p.erreur || p.bloque) && (
            <p role="alert" className={`text-sm ${p.erreur ? "text-red-700" : "text-amber-700"}`}>
              {p.erreur || p.bloque}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => p.onEnregistrer("devis")} disabled={p.enCours || !!p.bloque} className="btn-secondaire">
              Faire le devis
            </button>
            <button type="button" onClick={() => p.onEnregistrer("commande")} disabled={p.enCours || !!p.bloque} className="btn-primaire">
              {p.enCours ? "Un instant…" : "Créer la commande"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function Ligne({ l, onModifier, onRetirer }: { l: LignePanier; onModifier: (c: Partial<LignePanier>) => void; onRetirer: () => void }) {
  const [achat, setAchat] = useState(l.prixAchatHT ? (l.prixAchatHT / 100).toFixed(2).replace(".", ",") : "");
  const vente = prixVente(l);
  return (
    <li className="space-y-2 py-3 text-sm first:pt-0">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[13px] font-semibold text-red-700">{l.reference}</p>
          <p className="truncate text-xs text-slate-500" title={l.designation}>
            {nomFournisseur(l.provenance)} · {l.designation}
          </p>
        </div>
        <button type="button" onClick={onRetirer} aria-label={`Retirer ${l.reference}`} className="shrink-0 rounded p-1 text-slate-400 hover:text-red-600">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-[4rem_6.5rem_1fr] gap-2">
        <label className="text-[11px] text-slate-500">
          Qté
          <input type="number" min={1} value={l.quantite} onChange={(e) => onModifier({ quantite: Math.max(1, Math.floor(Number(e.target.value)) || 1) })} className="input h-8 px-2" />
        </label>
        <label className="text-[11px] text-slate-500">
          Achat net HT
          <input
            inputMode="decimal"
            value={achat}
            placeholder="à saisir"
            onChange={(e) => {
              setAchat(e.target.value);
              const n = Number(e.target.value.replace(/\s/g, "").replace(",", "."));
              onModifier({ prixAchatHT: e.target.value.trim() && Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null });
            }}
            className={`input h-8 px-2 ${l.prixAchatHT ? "" : "border-amber-400"}`}
          />
        </label>
        <label className="text-[11px] text-slate-500">
          Marge
          <select value={l.coefficient ?? ""} onChange={(e) => onModifier({ coefficient: Number(e.target.value) || null })} className={`input h-8 px-2 ${vente === null && !l.coefficient ? "border-amber-400" : ""}`}>
            <option value="">{l.prixVenteFiche ? "Prix de la fiche" : "Choisir…"}</option>
            {COEFFICIENTS.map((c) => (
              <option key={c} value={c}>
                {libelleCoefficient(c)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex justify-between text-xs">
        <span className={l.disponible !== null && l.quantite > l.disponible ? "text-red-600" : "text-slate-500"}>
          {l.disponible !== null && l.quantite > l.disponible
            ? `Seulement ${l.disponible} en stock`
            : l.provenance !== "STOCK" && l.tarifHT
              ? `Tarif avant remise : ${formatEuros(l.tarifHT)}`
              : ""}
        </span>
        <span className="font-semibold tabular-nums">{vente === null ? "—" : `${formatEuros(vente * l.quantite)} HT`}</span>
      </div>
    </li>
  );
}
