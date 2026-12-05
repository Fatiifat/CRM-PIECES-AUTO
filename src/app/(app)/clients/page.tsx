import Link from "next/link";
import { EnTete, Recherche, Vide } from "@/components/ui";
import { rechercherClients } from "@/services/clients";
import { exigerUtilisateur } from "@/lib/auth";

export default async function PageClients({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await exigerUtilisateur();
  const { q } = await searchParams;
  const clients = await rechercherClients(q);
  return (
    <div>
      <EnTete titre="Clients" description="Fiches clients, véhicules et historique des devis et factures.">
        <Link href="/clients/nouveau" className="btn-primaire">
          + Nouveau client
        </Link>
      </EnTete>
      <Recherche type="clients" q={q} placeholder="Nom, téléphone, email, immatriculation…" />
      <div className="carte overflow-x-auto p-0">
        {clients.length === 0 ? (
          <Vide>Aucun client trouvé.</Vide>
        ) : (
          <table className="tableau">
            <thead>
              <tr>
                <th>Client</th>
                <th>Téléphone</th>
                <th>Ville</th>
                <th>Véhicules</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/clients/${c.id}`} className="lien font-medium">
                      {c.nom}
                    </Link>
                    {c.entreprise && <span className="ml-2 text-xs text-slate-500">{c.entreprise}</span>}
                  </td>
                  <td>{c.telephone}</td>
                  <td>{c.ville}</td>
                  <td className="text-xs text-slate-600">
                    {c.vehicules.map((v) => `${v.marque} ${v.modele}${v.immatriculation ? ` (${v.immatriculation})` : ""}`).join(", ")}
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
