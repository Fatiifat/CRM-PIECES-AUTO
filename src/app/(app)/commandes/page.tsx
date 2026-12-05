import Link from "next/link";
import { ChampSuggestions } from "@/components/ChampSuggestions";
import { Plus, TriangleAlert } from "lucide-react";
import { DataTable, Filtres, PageHeader, StatusBadge } from "@/components/ui";
import { STATUTS } from "@/config/statuts";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { formatEuros } from "@/lib/montants";
import { CLASSES_ETAT_PIECE, etatPiece } from "@/lib/piece";
import { listerCommandes, STATUTS_TERMINES, type StatutCommande } from "@/services/commandes";
import { facturerCommandeAction } from "@/app/actions/commandes";
import { exigerUtilisateur } from "@/lib/auth";

/** Case de date vide : un tiret discret. */
const Vide = () => <span className="text-slate-300">—</span>;

export default async function PageCommandes({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; statut?: string; source?: string }>;
}) {
  await exigerUtilisateur();
  const { q, statut, source } = await searchParams;
  const [commandes, parStatut] = await Promise.all([
    listerCommandes({ q, statut, source }),
    db.commande.groupBy({ by: ["statut"], _count: true }),
  ]);
  const nb = Object.fromEntries(parStatut.map((s) => [s.statut, s._count]));
  type Ligne = (typeof commandes)[number];

  return (
    <div>
      <PageHeader titre="Commandes" description="Toutes les commandes : comptoir, téléphone et API.">
        <Link href="/commandes/nouvelle" className="btn-primaire">
          <Plus className="h-4 w-4" strokeWidth={2.5} /> Nouvelle commande
        </Link>
      </PageHeader>

      <Filtres
        base="/commandes"
        actif={statut}
        options={Object.entries(STATUTS.commande).map(([v, d]) => ({ valeur: v, label: d.libelle, nb: nb[v] ?? 0 }))}
      />
      <form className="mb-5 flex flex-wrap gap-2">
        {statut && <input type="hidden" name="statut" value={statut} />}
        <ChampSuggestions type="commandes" name="q" defaultValue={q} placeholder="N° commande, réf. client, client, immatriculation…" className="w-full max-w-md" />
        <select name="source" defaultValue={source ?? ""} className="input w-auto">
          <option value="">Toutes les sources</option>
          {Object.entries(STATUTS.source).map(([v, d]) => (
            <option key={v} value={v}>
              {d.libelle}
            </option>
          ))}
        </select>
        <button className="btn-secondaire">Rechercher</button>
      </form>

      <DataTable<Ligne>
        lignes={commandes}
        lien={(c) => `/commandes/${c.id}`}
        vide="Aucune commande."
        colonnes={[
          {
            titre: "N°",
            className: "whitespace-nowrap",
            rendu: (c) => (
              <span className="inline-flex items-center gap-1.5 font-mono text-[13px] font-semibold">
                {c.numero}
                {c.dupliqueDeId && <TriangleAlert className="h-3.5 w-3.5 text-accent" aria-label="Doublon possible" />}
              </span>
            ),
          },
          { titre: "Commandée le", className: "whitespace-nowrap", rendu: (c) => formatDate(c.createdAt) },
          {
            titre: "Client",
            className: "min-w-[13rem]",
            rendu: (c) => (
              <span>
                {c.client.nom}
                {c.vehicule && (
                  <span className="block max-w-[16rem] truncate text-xs text-slate-500">
                    {c.vehicule.marque} {c.vehicule.modele} {c.vehicule.immatriculation ?? ""}
                  </span>
                )}
              </span>
            ),
          },
          { titre: "Source", className: "hidden xl:table-cell", rendu: (c) => <StatusBadge famille="source" statut={c.source} /> },
          { titre: "Remise", className: "hidden 2xl:table-cell", rendu: (c) => (c.modeRemise === "LIVRAISON" ? "Livraison" : "Comptoir") },
          // Dates de la pièce : toujours visibles, même sur petit écran
          {
            titre: "Pièce en magasin",
            className: "whitespace-nowrap",
            rendu: (c) => {
              // Une commande remise ou annulée n'attend plus rien : on n'affiche que l'arrivée réelle
              const e = STATUTS_TERMINES.includes(c.statut as StatutCommande) && !c.dateArriveePiece ? null : etatPiece(c);
              return e ? <span className={`text-[13px] ${CLASSES_ETAT_PIECE[e.ton]}`}>{e.texte}</span> : <Vide />;
            },
          },
          {
            titre: "Livraison prévue",
            className: "whitespace-nowrap",
            rendu: (c) => (c.dateLivraisonPrevue ? <span className="font-medium">{formatDate(c.dateLivraisonPrevue)}</span> : <Vide />),
          },
          {
            titre: "Remise le",
            className: "whitespace-nowrap",
            rendu: (c) => (c.dateLivraison ? formatDate(c.dateLivraison) : <Vide />),
          },
          { titre: "Articles", className: "hidden text-right 2xl:table-cell", rendu: (c) => c._count.lignes },
          { titre: "Total TTC", className: "text-right whitespace-nowrap tabular-nums", rendu: (c) => formatEuros(c.totalTTC) },
          { titre: "Statut", rendu: (c) => <StatusBadge famille="commande" statut={c.statut} /> },
          {
            titre: "Facture",
            className: "whitespace-nowrap",
            rendu: (c) =>
              c.facture ? (
                <Link href={`/factures/${c.facture.id}`} className="lien relative z-10 font-mono text-xs">
                  {c.facture.numero}
                </Link>
              ) : c.statut !== "ANNULEE" ? (
                <form action={facturerCommandeAction.bind(null, c.id)} className="relative z-10">
                  <button className="btn-succes h-8 px-3 text-xs">Facturer</button>
                </form>
              ) : null,
          },
        ]}
      />
    </div>
  );
}
