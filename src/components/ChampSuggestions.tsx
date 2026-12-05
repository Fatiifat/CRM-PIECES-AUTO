"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";

type Suggestion = { id: string; titre: string; detail: string; valeur: string };
export type TypeSuggestion = "factures" | "devis" | "commandes" | "clients" | "produits" | "retours" | "avoirs" | "journal";

const LIENS: Record<TypeSuggestion, string | null> = {
  factures: "/factures/{id}",
  devis: "/devis/{id}",
  commandes: "/commandes/{id}",
  clients: "/clients/{id}",
  produits: "/produits/{id}",
  retours: "/retours/{id}",
  avoirs: null,
  journal: null,
};

/**
 * Champ de recherche avec menu déroulant : on tape librement (Entrée = recherche habituelle),
 * et dès 2 caractères les correspondances s'affichent ; le bouton ▾ montre les plus récentes.
 * Choisir une suggestion :
 * - "ouvrir"  : ouvre la fiche (lien, {id} remplacé) ;
 * - "remplir" : met sa valeur dans le champ (et lance la recherche si soumettre) ;
 * - "choisir" : enregistre son identifiant dans un champ caché (champId), pour un formulaire.
 */
export function ChampSuggestions({
  type,
  name,
  defaultValue = "",
  placeholder,
  className = "",
  inputClassName = "",
  mode = "ouvrir",
  lien,
  soumettre = false,
  champId,
  idInitial = "",
  required,
  autoFocus,
}: {
  type: TypeSuggestion;
  name?: string;
  defaultValue?: string;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  mode?: "ouvrir" | "remplir" | "choisir";
  lien?: string;
  soumettre?: boolean;
  champId?: string;
  idInitial?: string;
  required?: boolean;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState(defaultValue);
  const [choisi, setChoisi] = useState(idInitial);
  const [liste, setListe] = useState<Suggestion[]>([]);
  const [ouvert, setOuvert] = useState(false);
  const [recents, setRecents] = useState(false);
  const [actif, setActif] = useState(-1);
  const [charge, setCharge] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const idListe = useId();

  const cherche = recents ? "" : q.trim();
  const actifRecherche = recents || cherche.length >= 2;

  useEffect(() => {
    if (!actifRecherche) {
      setListe([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setCharge(true);
      try {
        const r = await fetch(`/api/suggestions?type=${type}&q=${encodeURIComponent(cherche)}`, { signal: ctrl.signal });
        if (r.ok) {
          setListe((await r.json()).suggestions);
          setActif(-1);
        }
      } catch {
        /* requête remplacée par une plus récente */
      } finally {
        setCharge(false);
      }
    }, recents ? 0 : 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [type, cherche, actifRecherche, recents]);

  function prendre(s: Suggestion) {
    setOuvert(false);
    setRecents(false);
    if (mode === "ouvrir") {
      const modele = lien ?? LIENS[type];
      if (modele) return router.push(modele.replace("{id}", encodeURIComponent(s.id)));
    }
    setQ(mode === "choisir" ? `${s.titre} — ${s.detail}` : s.valeur);
    setChoisi(s.id);
    if (mode !== "choisir" && soumettre) {
      const form = input.current?.form;
      if (input.current) input.current.value = s.valeur; // la valeur choisie part avec le formulaire
      setTimeout(() => form?.requestSubmit(), 0);
    } else {
      input.current?.focus();
    }
  }

  const visible = ouvert && (liste.length > 0 || (actifRecherche && !charge));

  return (
    <div className={`relative flex gap-1 ${className}`}>
      <input
        ref={input}
        name={mode === "choisir" ? undefined : name}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setRecents(false);
          setOuvert(true);
          if (mode === "choisir") setChoisi("");
        }}
        onFocus={() => setOuvert(true)}
        onBlur={() => setTimeout(() => setOuvert(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && liste.length) {
            e.preventDefault();
            setOuvert(true);
            setActif((a) => Math.min(a + 1, liste.length - 1));
          } else if (e.key === "ArrowUp" && liste.length) {
            e.preventDefault();
            setActif((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && visible && actif >= 0 && liste[actif]) {
            // Entrée sans flèche : recherche habituelle (et douchette)
            e.preventDefault();
            prendre(liste[actif]);
          } else if (e.key === "Enter" && mode === "choisir") {
            e.preventDefault();
            if (liste.length === 1) prendre(liste[0]);
          } else if (e.key === "Escape") {
            setOuvert(false);
          }
        }}
        placeholder={placeholder}
        required={required && mode !== "choisir"}
        autoFocus={autoFocus}
        autoComplete="off"
        role="combobox"
        aria-expanded={visible}
        aria-controls={idListe}
        aria-autocomplete="list"
        className={`input min-w-0 flex-1 ${inputClassName}`}
      />
      {mode === "choisir" && champId && (
        <>
          <input type="hidden" name={champId} value={choisi} />
          {/* Formulaire bloqué tant qu'aucune ligne du menu n'est choisie */}
          {required && !choisi && (
            <input
              tabIndex={-1}
              aria-hidden
              required
              value=""
              onChange={() => {}}
              onInvalid={(e) => e.currentTarget.setCustomValidity("Choisissez dans la liste.")}
              className="pointer-events-none absolute bottom-0 left-4 h-px w-px opacity-0"
            />
          )}
        </>
      )}
      <button
        type="button"
        tabIndex={-1}
        title="Voir les plus récents"
        aria-label="Voir les plus récents"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          const afficher = !(ouvert && recents);
          setRecents(afficher);
          setOuvert(afficher);
          input.current?.focus();
        }}
        className="btn-secondaire shrink-0 px-2"
      >
        <ChevronDown className="h-4 w-4" />
      </button>
      {visible && (
        <ul
          id={idListe}
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-flottant"
        >
          {recents && <li className="px-3 pb-1 pt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Les plus récents</li>}
          {liste.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">Aucune correspondance.</li>}
          {liste.map((s, i) => (
            <li key={s.id} role="option" aria-selected={i === actif}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  prendre(s);
                }}
                onMouseEnter={() => setActif(i)}
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${i === actif ? "bg-orange-50" : ""}`}
              >
                <span className="block truncate font-medium text-marine-950">{s.titre}</span>
                <span className="block truncate text-xs text-slate-500">{s.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
