import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { utilisateurDeSession } from "@/services/utilisateurs";
import { COOKIE_SESSION, verifierSession } from "./session";

/** Session valide, compte toujours actif et mot de passe inchangé depuis la connexion. */
export async function utilisateurCourant() {
  const jar = await cookies();
  const s = await verifierSession(jar.get(COOKIE_SESSION)?.value);
  return s ? utilisateurDeSession(s) : null;
}

/** À appeler en tête de chaque page et action serveur. */
export async function exigerUtilisateur() {
  const u = await utilisateurCourant();
  if (!u) redirect("/connexion");
  if (u.doitChangerMotDePasse) redirect("/changer-mot-de-passe");
  return u;
}

/** Pages et actions réservées aux administrateurs. */
export async function exigerAdmin() {
  const u = await exigerUtilisateur();
  if (u.role !== "ADMIN") redirect("/?erreur=" + encodeURIComponent("Accès réservé aux administrateurs."));
  return u;
}
