import Link from "next/link";
import { ChampSuggestions } from "@/components/ChampSuggestions";
import { FormulaireDevis } from "@/components/FormulaireDevis";
import { PageHeader, Vide } from "@/components/ui";
import { ficheClient, rechercherClients } from "@/services/clients";
import { estClientPro } from "@/services/commandes";
import { exigerUtilisateur } from "@/lib/auth";

// Étape 1 : choisir le client (ou le créer). Étape 2 : saisir les articles.
export default async function NouvelleCommande({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string; q?: string }>;
}) {
  await exigerUtilisateur();
  const { clientId, q } = await searchParams;
  const client = clientId ? await ficheClient(clientId) : null;

  if (!client) {
    const clients = await rechercherClients(q, 20);
    return (
      <div className="max-w-3xl">
        <PageHeader titre="Nouvelle commande — choisir le client" retour={{ href: "/commandes" }} />
        <form className="mb-4 flex gap-2">
          <ChampSuggestions type="clients" name="q" defaultValue={q} placeholder="Nom, téléphone, immatriculation…" lien="/commandes/nouvelle?clientId={id}" className="flex-1" autoFocus />
          <button className="btn-secondaire">Rechercher</button>
          <Link href="/clients/nouveau" className="btn-primaire shrink-0">
            + Nouveau client
          </Link>
        </form>
        <div className="carte p-0">
          {clients.length === 0 ? (
            <Vide>Aucun client trouvé.</Vide>
          ) : (
            <ul className="divide-y divide-slate-100">
              {clients.map((c) => (
                <li key={c.id}>
                  <Link href={`/commandes/nouvelle?clientId=${c.id}`} className="block px-4 py-3 hover:bg-orange-50">
                    <span className="font-medium">{c.nom}</span>
                    <span className="ml-3 text-sm text-slate-500">
                      {[c.telephone, ...c.vehicules.map((v) => `${v.marque} ${v.modele} ${v.immatriculation ?? ""}`)]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  const adresseClient = [client.adresse, [client.codePostal, client.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return (
    <div>
      <PageHeader
        retour={{ href: "/commandes/nouvelle" }}
        titre={
          <>
            Nouvelle commande —{" "}
            <Link href={`/clients/${client.id}`} className="lien">
              {client.nom}
            </Link>
          </>
        }
        description="Si une commande identique existe déjà pour ce client (30 derniers jours), elle sera signalée sans bloquer la saisie."
      />
      <FormulaireDevis
        clientId={client.id}
        commande={{ adresseClient, pro: estClientPro(client) }}
        vehicules={client.vehicules.map((v) => ({
          id: v.id,
          libelle: `${v.marque} ${v.modele}${v.annee ? ` (${v.annee})` : ""}${v.immatriculation ? ` — ${v.immatriculation}` : ""}`,
        }))}
      />
    </div>
  );
}
