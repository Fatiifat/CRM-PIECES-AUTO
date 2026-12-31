import { creerClientAction } from "@/app/actions/clients";
import { ChampsClient, ChampsVehicule } from "@/components/FormulaireClient";
import { LienRetour, Messages } from "@/components/ui";
import { exigerUtilisateur } from "@/lib/auth";

export default async function NouveauClient({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; retour?: string }>;
}) {
  await exigerUtilisateur();
  const { erreur, retour } = await searchParams;
  return (
    <div className="max-w-4xl">
      <LienRetour href="/clients">Clients</LienRetour>
      <h1 className="mb-4">Nouveau client</h1>
      <Messages erreur={erreur} />
      <form action={creerClientAction} className="space-y-4">
        <input type="hidden" name="retour" value={retour ?? ""} />
        <section className="carte">
          <ChampsClient />
        </section>
        <section className="carte">
          <h2 className="mb-3">Véhicule (facultatif)</h2>
          <ChampsVehicule />
        </section>
        <button className="btn-primaire">{retour === "devis" ? "Créer et faire le devis" : retour === "vente" ? "Créer et continuer la vente" : "Créer le client"}</button>
      </form>
    </div>
  );
}
