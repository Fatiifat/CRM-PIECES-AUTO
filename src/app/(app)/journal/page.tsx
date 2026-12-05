import Link from "next/link";
import { ChampSuggestions } from "@/components/ChampSuggestions";
import { DataTable, PageHeader } from "@/components/ui";
import { exigerAdmin } from "@/lib/auth";
import { formatDateHeure } from "@/lib/format";
import { formatEuros } from "@/lib/montants";
import { ACTIONS, lireJournal, personnesDuJournal, type Action } from "@/services/journal";

type Params = { utilisateur?: string; action?: string; q?: string; du?: string; au?: string; page?: string };

// Qui a fait quoi, quand : réservé aux administrateurs, en lecture seule.
export default async function Journal({ searchParams }: { searchParams: Promise<Params> }) {
  await exigerAdmin();
  const sp = await searchParams;
  const [{ entrees, total, page, pages }, personnes] = await Promise.all([
    lireJournal({ ...sp, page: Number(sp.page) || 1 }),
    personnesDuJournal(),
  ]);
  const lien = (n: number) => {
    const q = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]);
    q.set("page", String(n));
    return `/journal?${q}`;
  };

  return (
    <div>
      <PageHeader
        retour={{ href: "/utilisateurs" }}
        titre="Journal des actions"
        description={`${total} action(s). Les mouvements de stock sont dans Stock → Mouvements.`}
      />
      <form className="mb-5 flex flex-wrap gap-2">
        <ChampSuggestions type="journal" mode="remplir" soumettre name="q" defaultValue={sp.q} placeholder="N° de document, client, motif…" className="w-full max-w-xs" />
        <select name="utilisateur" defaultValue={sp.utilisateur ?? ""} className="input w-auto" aria-label="Personne">
          <option value="">Toutes les personnes</option>
          {personnes.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <select name="action" defaultValue={sp.action ?? ""} className="input w-auto" aria-label="Action">
          <option value="">Toutes les actions</option>
          {Object.entries(ACTIONS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <input type="date" name="du" defaultValue={sp.du} className="input w-auto" aria-label="Du" />
        <input type="date" name="au" defaultValue={sp.au} className="input w-auto" aria-label="Au" />
        <button className="btn-secondaire">Filtrer</button>
      </form>
      <DataTable
        lignes={entrees}
        vide="Aucune action."
        colonnes={[
          { titre: "Date", rendu: (e) => formatDateHeure(e.date), className: "whitespace-nowrap" },
          { titre: "Par", rendu: (e) => e.utilisateur },
          { titre: "Action", rendu: (e) => ACTIONS[e.action as Action] ?? e.action },
          { titre: "Référence", rendu: (e) => <span className="font-mono">{e.reference}</span> },
          { titre: "Montant", rendu: (e) => (e.montant === null ? "" : formatEuros(e.montant)), className: "text-right tabular-nums" },
          { titre: "Détail", rendu: (e) => e.detail },
        ]}
      />
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? <Link href={lien(page - 1)} className="btn-secondaire">Plus récentes</Link> : <span />}
          <span>
            Page {page} sur {pages}
          </span>
          {page < pages ? <Link href={lien(page + 1)} className="btn-secondaire">Plus anciennes</Link> : <span />}
        </div>
      )}
    </div>
  );
}
