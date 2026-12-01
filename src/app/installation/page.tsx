import { redirect } from "next/navigation";
import { installation } from "@/app/actions/auth";
import { CarteAcces } from "@/components/CarteAcces";
import { Champ, Messages } from "@/components/ui";
import { installationRequise } from "@/services/utilisateurs";

export const dynamic = "force-dynamic";

// Premier démarrage : accessible seulement tant qu'aucun compte n'existe.
export default async function Installation({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  if (!(await installationRequise())) redirect("/connexion");
  const { erreur } = await searchParams;
  return (
    <CarteAcces titre="Premier démarrage" aide="Créez le compte administrateur du CRM.">
      <Messages erreur={erreur} />
      <form action={installation} className="space-y-4">
        <Champ label="Nom" name="nom" required />
        <Champ label="Email (identifiant)" name="email" type="email" required />
        <Champ label="Mot de passe (8 car. min.)" name="motDePasse" type="password" required />
        <Champ label="Confirmation" name="confirmation" type="password" required />
        <button className="btn-primaire h-11 w-full">Créer le compte</button>
      </form>
    </CarteAcces>
  );
}
