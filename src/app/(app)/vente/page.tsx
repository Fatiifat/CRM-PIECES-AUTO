import { EcranVente } from "@/components/EcranVente";
import { exigerUtilisateur } from "@/lib/auth";
import { ficheClient } from "@/services/clients";
import { estClientPro } from "@/services/commandes";

// Tout sur un seul écran : client, véhicule, pièce (magasin + fournisseurs), panier, puis devis ou commande.
export default async function NouvelleVente({ searchParams }: { searchParams: Promise<{ clientId?: string }> }) {
  await exigerUtilisateur();
  const { clientId } = await searchParams;
  const c = clientId ? await ficheClient(clientId) : null;
  return (
    <>
      <h1 className="mb-4">Nouvelle vente</h1>
      <EcranVente
        key={c?.id ?? "sans-client"}
        client={
          c && {
            id: c.id,
            nom: c.entreprise ? `${c.entreprise} (${c.nom})` : c.nom,
            telephone: c.telephone,
            pro: estClientPro(c),
            adresse: [c.adresse, [c.codePostal, c.ville].filter(Boolean).join(" ")].filter(Boolean).join(", "),
            vehicules: c.vehicules.map((v) => ({
              id: v.id,
              libelle: `${v.marque} ${v.modele}${v.annee ? ` (${v.annee})` : ""}${v.immatriculation ? ` — ${v.immatriculation}` : ""}`,
            })),
          }
        }
      />
    </>
  );
}
