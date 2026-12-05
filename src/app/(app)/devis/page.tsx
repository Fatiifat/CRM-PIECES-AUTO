import Link from "next/link";
import { ChampSuggestions } from "@/components/ChampSuggestions";
import { BadgeStatut, EnTete, Vide } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { formatEuros } from "@/lib/montants";
import { passerEnCommandeAction } from "@/app/actions/devis";
import {
  expirerDevisPerimes,
  LIBELLES_STATUT,
  listerDevis,
  relancesAFaire,
  TRANSITIONS,
  type StatutDevis,
} from "@/services/devis";
import { exigerUtilisateur } from "@/lib/auth";

export default async function PageDevis({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; statut?: string; relance?: string }>;
}) {
  await exigerUtilisateur();
  const { q, statut, relance } = await searchParams;
  await expirerDevisPerimes();
  const devis = relance === "1" ? await relancesAFaire() : await listerDevis({ q, statut });

  return (
    <div>
      <EnTete titre={relance === "1" ? "Devis à relancer" : "Devis"} description="Du devis à la facture : chaque changement de statut est tracé.">
        <Link href="/devis/nouveau" className="btn-primaire">
          + Nouveau devis
        </Link>
      </EnTete>
      <form className="mb-4 flex flex-wrap gap-2">
        <ChampSuggestions type="devis" name="q" defaultValue={q} placeholder="N° devis, client, immatriculation…" className="w-full max-w-md" />
        <select name="statut" defaultValue={statut ?? ""} className="input w-auto">
          <option value="">Tous les statuts</option>
          {Object.entries(LIBELLES_STATUT).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button className="btn-secondaire">Filtrer</button>
        <Link href="/devis?relance=1" className="btn-secondaire">
          Relances dues
        </Link>
      </form>
      <div className="carte overflow-x-auto p-0">
        {devis.length === 0 ? (
          <Vide>Aucun devis.</Vide>
        ) : (
          <table className="tableau">
            <thead>
              <tr>
                <th>N°</th>
                <th>Date</th>
                <th>Client</th>
                <th className="text-right">Total TTC</th>
                <th>Statut</th>
                <th>Validité</th>
                <th>Relance</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {devis.map((d) => (
                <tr key={d.id}>
                  <td>
                    <Link href={`/devis/${d.id}`} className="lien font-medium">
                      {d.numero}
                    </Link>
                  </td>
                  <td>{formatDate(d.createdAt)}</td>
                  <td>{d.client.nom}</td>
                  <td className="text-right">{formatEuros(d.totalTTC)}</td>
                  <td>
                    <BadgeStatut statut={d.statut} />
                  </td>
                  <td>{formatDate(d.dateValidite)}</td>
                  <td className={d.dateRelance && d.dateRelance <= new Date() ? "font-medium text-red-700" : ""}>
                    {d.dateRelance ? formatDate(d.dateRelance) : ""}
                  </td>
                  <td className="whitespace-nowrap text-right">
                    {d.commande ? (
                      <Link href={`/commandes/${d.commande.id}`} className="lien text-xs">
                        Commande {d.commande.numero}
                      </Link>
                    ) : d.facture ? (
                      <Link href={`/factures/${d.facture.id}`} className="lien text-xs">
                        Facture {d.facture.numero}
                      </Link>
                    ) : TRANSITIONS[d.statut as StatutDevis]?.includes("COMMANDE") ? (
                      <form action={passerEnCommandeAction.bind(null, d.id)}>
                        <button className="btn-primaire h-8 px-3 text-xs">Passer en commande</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
