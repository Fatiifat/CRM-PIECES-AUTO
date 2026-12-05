import Link from "next/link";
import { BoutonsLivraison } from "@/components/BoutonsLivraison";
import { Messages, PageHeader, Vide } from "@/components/ui";
import { exigerUtilisateur } from "@/lib/auth";
import { formatDate, formatDateHeure } from "@/lib/format";
import { livraisons } from "@/services/commandes";
import { minuitParis } from "@/services/kpi";

const JOUR = 24 * 3600 * 1000;

// Livraisons (clients pro uniquement) : une liste simple, date prévue, livrée ou pas.
export default async function Livraisons({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  await exigerUtilisateur();
  const { erreur, ok } = await searchParams;
  const aujourdhui = minuitParis(new Date());
  const { aLivrer, livrees } = await livraisons(new Date(aujourdhui.getTime() - 7 * JOUR));

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader titre="Livraisons" description="Commandes des clients pro à livrer, avec la date prévue. Un clic : livrée ou pas livrée." />
      <Messages erreur={erreur} ok={ok} />

      <section className="carte overflow-x-auto p-0">
        <h2 className="px-5 pt-5">À livrer ({aLivrer.length})</h2>
        {aLivrer.length === 0 ? (
          <Vide>Rien à livrer.</Vide>
        ) : (
          <table className="tableau">
            <thead>
              <tr>
                <th>Livraison prévue</th>
                <th>Client</th>
                <th>Adresse</th>
                <th>Commande</th>
                <th>Livrée ?</th>
              </tr>
            </thead>
            <tbody>
              {aLivrer.map((c) => {
                const enRetard = c.dateLivraisonPrevue != null && c.dateLivraisonPrevue < aujourdhui;
                return (
                  <tr key={c.id}>
                    <td className={`whitespace-nowrap font-medium ${enRetard ? "text-red-600" : ""}`}>
                      {c.dateLivraisonPrevue ? formatDate(c.dateLivraisonPrevue) : <span className="font-normal text-slate-400">pas de date</span>}
                      {enRetard && <span className="block text-xs font-normal">en retard</span>}
                    </td>
                    <td>
                      <span className="font-medium">{c.client.entreprise || c.client.nom}</span>
                      {c.client.telephone && (
                        <a href={`tel:${c.client.telephone}`} className="lien block text-xs">
                          {c.client.telephone}
                        </a>
                      )}
                    </td>
                    <td className="max-w-[16rem] text-sm text-slate-600">{c.adresseLivraison ?? <em className="text-red-600">adresse manquante</em>}</td>
                    <td className="whitespace-nowrap">
                      <Link href={`/commandes/${c.id}`} className="lien font-mono text-xs">
                        {c.numero}
                      </Link>
                      {c.statut === "ECHEC_LIVRAISON" && (
                        <span className="block text-xs text-red-600">Pas livrée{c.motifEchec ? ` : ${c.motifEchec.toLowerCase()}` : ""}</span>
                      )}
                    </td>
                    <td>
                      <BoutonsLivraison id={c.id} retour="/livraisons" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className="carte overflow-x-auto p-0">
        <h2 className="px-5 pt-5">Livrées ces 7 derniers jours ({livrees.length})</h2>
        {livrees.length === 0 ? (
          <Vide>Aucune livraison ces 7 derniers jours.</Vide>
        ) : (
          <table className="tableau">
            <thead>
              <tr>
                <th>Livrée le</th>
                <th>Client</th>
                <th>Commande</th>
                <th>Par</th>
              </tr>
            </thead>
            <tbody>
              {livrees.map((c) => (
                <tr key={c.id}>
                  <td className="whitespace-nowrap text-emerald-700">✓ {formatDateHeure(c.dateLivraison)}</td>
                  <td>{c.client.entreprise || c.client.nom}</td>
                  <td>
                    <Link href={`/commandes/${c.id}`} className="lien font-mono text-xs">
                      {c.numero}
                    </Link>
                  </td>
                  <td className="text-sm text-slate-500">{c.livreur ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
