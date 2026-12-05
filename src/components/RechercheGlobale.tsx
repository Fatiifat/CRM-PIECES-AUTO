"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { BoutonScanCamera } from "./ScannerCamera";

type Resultat = { type: string; titre: string; detail: string; href?: string };

/** Barre de recherche comptoir : touche « / » pour y accéder, Entrée ouvre le 1er résultat. */
export function RechercheGlobale() {
  const [q, setQ] = useState("");
  const [resultats, setResultats] = useState<Resultat[]>([]);
  const [ouvert, setOuvert] = useState(false);
  const [actif, setActif] = useState(0);
  const [enCours, setEnCours] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const raccourci = (e: KeyboardEvent) => {
      const cible = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(cible.tagName)) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", raccourci);
    return () => window.removeEventListener("keydown", raccourci);
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResultats([]);
      setEnCours(false);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setEnCours(true);
      try {
        // Une seule liste complète : stock, documents et fournisseurs connectés, affichés ensemble
        const r = await fetch(`/api/recherche?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (r.ok) {
          setResultats((await r.json()).resultats);
          setActif(0);
        }
      } catch {
        /* requête annulée */
      } finally {
        if (!ctrl.signal.aborted) setEnCours(false);
      }
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  /** Scan douchette : code-barres exact → fiche produit directement ; sinon résultat sélectionné. */
  async function scanOuOuvrir(codeCamera?: string) {
    const code = (codeCamera ?? q).trim();
    if (code) {
      try {
        const r = await fetch(`/api/recherche?type=code&q=${encodeURIComponent(code)}`);
        const { produit } = r.ok ? await r.json() : { produit: null };
        if (produit) return ouvrir({ type: "Pièce", titre: produit.reference, detail: "", href: `/produits/${produit.id}` });
      } catch {
        /* on retombe sur la liste */
      }
    }
    if (codeCamera) {
      // Code inconnu : on l'affiche dans la recherche pour que le vendeur voie ce qui a été lu
      setQ(codeCamera);
      setOuvert(true);
      return;
    }
    ouvrir(resultats[actif]);
  }

  function ouvrir(r?: Resultat) {
    if (!r?.href) return;
    setOuvert(false);
    setQ("");
    router.push(r.href);
  }

  return (
    <div className="relative flex min-w-0 flex-1 gap-2 lg:max-w-xl">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <kbd className="pointer-events-none absolute right-14 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 bg-slate-50 px-1.5 font-mono text-[11px] text-slate-500 md:block">
        /
      </kbd>
      <input
        ref={ref}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOuvert(true);
        }}
        onFocus={() => setOuvert(true)}
        onBlur={() => setTimeout(() => setOuvert(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setActif((a) => Math.min(a + 1, resultats.length - 1));
          if (e.key === "ArrowUp") setActif((a) => Math.max(a - 1, 0));
          if (e.key === "Enter") scanOuOuvrir();
          if (e.key === "Escape") ref.current?.blur();
        }}
        placeholder="Tout rechercher : pièce, client, immat, n° de document…"
        className="input bg-slate-50/80 pl-9 md:pr-10"
      />
      <BoutonScanCamera libelle="" onScan={(code) => scanOuOuvrir(code)} />
      {ouvert && (resultats.length > 0 || enCours) && (
        <ul className="absolute top-full z-40 mt-2 max-h-[28rem] w-full overflow-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-flottant">
          {resultats.map((r, i) => (
            <li key={(r.href ?? r.titre) + i}>
              <button
                type="button"
                onMouseDown={() => ouvrir(r)}
                onMouseEnter={() => setActif(i)}
                className={`flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left text-sm ${i === actif ? "bg-orange-50" : ""}`}
              >
                <span
                  className={`mt-0.5 w-16 shrink-0 rounded px-1.5 py-0.5 text-center text-[10px] font-semibold uppercase tracking-wide ${
                    i === actif ? "bg-orange-100 text-orange-700" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {r.type}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-marine-950">{r.titre}</span>
                  <span className="block truncate text-xs text-slate-500">{r.detail}</span>
                </span>
              </button>
            </li>
          ))}
          {enCours && resultats.length === 0 && <li className="px-3 py-2 text-xs text-slate-400">Recherche…</li>}
        </ul>
      )}
    </div>
  );
}
