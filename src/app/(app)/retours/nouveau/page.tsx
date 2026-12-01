import { notFound, redirect } from "next/navigation";
import { creerRetourAction } from "@/app/actions/apres-vente";
import { Messages, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { exigerUtilisateur } from "@/lib/auth";

export default async function NouveauRetour({
  searchParams,
}: {
  searchParams: Promise<{ commandeId?: string; factureId?: string; erreur?: string }>;
}) {
  await exigerUtilisateur();
  const { commandeId, factureId, erreur } = await searchParams;
  if (!commandeId && !factureId) notFound();
  // Un retour porte toujours sur les lignes facturées
  const origine = await db.facture.findUnique({
    where: commandeId ? { commandeId } : { id: factureId! },
    include: { lignes: true, client: true },
  });
  if (!origine) {
    if (!commandeId) notFound();
    redirect(`/commandes/${commandeId}?erreur=${encodeURIComponent("Facturez la commande avant d'enregistrer un retour.")}`);
  }

  return (
    <div className="max-w-3xl">
      <PageHeader
        retour={{ href: commandeId ? `/commandes/${commandeId}` : `/factures/${factureId}` }}
        titre={`Retour sur ${origine.numero}`}
        description={`Client : ${origine.client.nom}. Indiquez les quantités rapportées.`}
      />
      <Messages erreur={erreur} />
      <form action={creerRetourAction} className="space-y-4">
        {commandeId && <input type="hidden" name="commandeId" value={commandeId} />}
        {factureId && <input type="hidden" name="factureId" value={factureId} />}
        <div className="carte overflow-x-auto p-0">
          <table className="tableau">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Désignation</th>
                <th className="text-right">Vendu</th>
                <th className="w-28">Retourné</th>
              </tr>
            </thead>
            <tbody>
              {origine.lignes.map((l) => (
                <tr key={l.id}>
                  <td className="font-mono">{l.reference}</td>
                  <td>{l.designation}</td>
                  <td className="text-right">{l.quantite}</td>
                  <td>
                    <input type="number" name={`q:${l.id}`} min={0} max={l.quantite} defaultValue={0} className="input h-9" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <label className="carte block">
          <span className="label">Motif du retour *</span>
          <input name="motif" required className="input" placeholder="Pièce non compatible, erreur de commande, défaut…" />
        </label>
        <button className="btn-primaire">Enregistrer le retour</button>
      </form>
    </div>
  );
}
