import { creerProduitAction } from "@/app/actions/produits";
import { ChampsProduit } from "@/components/FormulaireProduit";
import { LienRetour, Messages } from "@/components/ui";
import { exigerUtilisateur } from "@/lib/auth";

export default async function NouveauProduit({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  await exigerUtilisateur();
  const { erreur } = await searchParams;
  return (
    <div className="max-w-4xl">
      <LienRetour href="/produits">Produits</LienRetour>
      <h1 className="mb-4">Nouveau produit</h1>
      <Messages erreur={erreur} />
      <form action={creerProduitAction} className="carte space-y-4">
        <ChampsProduit avecStockInitial />
        <button className="btn-primaire">Créer le produit</button>
      </form>
    </div>
  );
}
