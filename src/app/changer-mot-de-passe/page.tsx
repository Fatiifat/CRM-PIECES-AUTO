import { redirect } from "next/navigation";
import { changerMotDePasse } from "@/app/actions/auth";
import { CarteAcces } from "@/components/CarteAcces";
import { Champ, Messages } from "@/components/ui";
import { utilisateurCourant } from "@/lib/auth";

// Imposé après une réinitialisation, ou si le mot de passe utilisé est public ou trop courant.
export default async function ChangerMotDePasse({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  if (!(await utilisateurCourant())) redirect("/connexion");
  const { erreur } = await searchParams;
  return (
    <CarteAcces titre="Nouveau mot de passe" aide="Choisissez un nouveau mot de passe pour continuer.">
      <Messages erreur={erreur} />
      <form action={changerMotDePasse.bind(null, "/changer-mot-de-passe")} className="space-y-4">
        <Champ label="Mot de passe actuel" name="ancien" type="password" required />
        <Champ label="Nouveau (8 car. min.)" name="nouveau" type="password" required />
        <Champ label="Confirmation" name="confirmation" type="password" required />
        <button className="btn-primaire h-11 w-full">Changer le mot de passe</button>
      </form>
    </CarteAcces>
  );
}
