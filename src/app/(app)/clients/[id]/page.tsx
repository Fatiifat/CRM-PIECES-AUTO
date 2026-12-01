import Link from "next/link";
import { notFound } from "next/navigation";
import { ajouterVehiculeAction, modifierClientAction, supprimerVehiculeAction } from "@/app/actions/clients";
import { ChampsClient, ChampsVehicule } from "@/components/FormulaireClient";
import { BadgePaiement, BadgeStatut, EnTete, LienRetour, Messages, Vide } from "@/components/ui";
import { formatDate, formatDateHeure } from "@/lib/format";
import { formatEuros } from "@/lib/montants";
import { ficheClient } from "@/services/clients";
import { exigerUtilisateur } from "@/lib/auth";

export default async function FicheClient({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  await exigerUtilisateur();
  const { id } = await params;
  const { erreur, ok } = await searchParams;
  const c = await ficheClient(id);
  if (!c) notFound();

  const caTTC = c.factures.reduce((s, f) => s + f.totalTTC, 0);
  const notes = c.devis.flatMap((d) => d.notes.map((n) => ({ ...n, numero: d.numero, devisId: d.id })));
  notes.sort((a, b) => b.date.getTime() - a.date.getTime());

  return (
    <div className="space-y-6">
      <div>
        <LienRetour href="/clients">Clients</LienRetour>
        <EnTete titre={c.nom}>
          <Link href={`/devis/nouveau?clientId=${c.id}`} className="btn-primaire">
            + Nouveau devis
          </Link>
        </EnTete>
        <p className="text-sm text-slate-500">
          {c.devis.length} devis · {c.factures.length} facture(s) · {formatEuros(caTTC)} TTC facturés · client depuis le{" "}
          {formatDate(c.createdAt)}
        </p>
      </div>
      <Messages erreur={erreur} ok={ok} />

      <div className="grid gap-6 xl:grid-cols-2">
        <form action={modifierClientAction.bind(null, c.id)} className="carte space-y-3">
          <h2>Coordonnées</h2>
          <ChampsClient c={c} />
          <button className="btn-secondaire">Enregistrer</button>
        </form>

        <section className="carte space-y-3">
          <h2>Véhicules</h2>
          {c.vehicules.length === 0 && <Vide>Aucun véhicule.</Vide>}
          <ul className="divide-y divide-slate-100">
            {c.vehicules.map((v) => (
              <li key={v.id} className="flex items-center justify-between py-2 text-sm">
                <span>
                  <strong>
                    {v.marque} {v.modele}
                  </strong>{" "}
                  {v.annee && `(${v.annee})`}
                  <span className="ml-2 font-mono">{v.immatriculation}</span>
                  {v.vin && <span className="ml-2 font-mono text-xs text-slate-500">VIN {v.vin}</span>}
                </span>
                <form action={supprimerVehiculeAction.bind(null, c.id, v.id)}>
                  <button className="text-xs text-red-600 hover:underline">Supprimer</button>
                </form>
              </li>
            ))}
          </ul>
          <form action={ajouterVehiculeAction.bind(null, c.id)} className="space-y-2 border-t border-slate-100 pt-3">
            <ChampsVehicule />
            <button className="btn-secondaire">+ Ajouter le véhicule</button>
          </form>
        </section>
      </div>

      <section className="carte overflow-x-auto">
        <h2 className="mb-2">Historique des devis</h2>
        {c.devis.length === 0 ? (
          <Vide>Aucun devis.</Vide>
        ) : (
          <table className="tableau">
            <thead>
              <tr>
                <th>N°</th>
                <th>Date</th>
                <th>Véhicule</th>
                <th className="text-right">Total TTC</th>
                <th>Statut</th>
                <th>Facture</th>
              </tr>
            </thead>
            <tbody>
              {c.devis.map((d) => (
                <tr key={d.id}>
                  <td>
                    <Link href={`/devis/${d.id}`} className="lien font-medium">
                      {d.numero}
                    </Link>
                  </td>
                  <td>{formatDate(d.createdAt)}</td>
                  <td>{d.vehicule ? `${d.vehicule.marque} ${d.vehicule.modele}` : "—"}</td>
                  <td className="text-right">{formatEuros(d.totalTTC)}</td>
                  <td>
                    <BadgeStatut statut={d.statut} />
                  </td>
                  <td>
                    {d.facture && (
                      <Link href={`/factures/${d.facture.id}`} className="lien">
                        {d.facture.numero}
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="carte overflow-x-auto">
          <h2 className="mb-2">Factures</h2>
          {c.factures.length === 0 ? (
            <Vide>Aucune facture.</Vide>
          ) : (
            <table className="tableau">
              <tbody>
                {c.factures.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <Link href={`/factures/${f.id}`} className="lien font-medium">
                        {f.numero}
                      </Link>
                    </td>
                    <td>{formatDate(f.dateEmission)}</td>
                    <td className="text-right">{formatEuros(f.totalTTC)}</td>
                    <td>
                      <BadgePaiement statut={f.statutPaiement} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="carte">
          <h2 className="mb-2">Notes de suivi</h2>
          {notes.length === 0 ? (
            <Vide>Aucune note.</Vide>
          ) : (
            <ul className="space-y-2 text-sm">
              {notes.slice(0, 20).map((n) => (
                <li key={n.id} className="border-l-2 border-slate-200 pl-3">
                  <p>{n.contenu}</p>
                  <p className="text-xs text-slate-500">
                    {formatDateHeure(n.date)} · {n.utilisateur} ·{" "}
                    <Link href={`/devis/${n.devisId}`} className="lien">
                      {n.numero}
                    </Link>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
