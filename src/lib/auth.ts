import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { COOKIE_SESSION, verifierSession } from "./session";

/** Session valide ET compte toujours actif (un compte désactivé est coupé immédiatement). */
export async function utilisateurCourant() {
  const jar = await cookies();
  const s = await verifierSession(jar.get(COOKIE_SESSION)?.value);
  if (!s) return null;
  const u = await db.utilisateur.findUnique({ where: { id: s.id }, select: { id: true, nom: true, role: true, actif: true } });
  return u?.actif ? { id: u.id, nom: u.nom, role: u.role } : null;
}

/** À appeler en tête de chaque page et action serveur. */
export async function exigerUtilisateur() {
  const u = await utilisateurCourant();
  if (!u) redirect("/connexion");
  return u;
}

/** Pages et actions réservées aux administrateurs. */
export async function exigerAdmin() {
  const u = await exigerUtilisateur();
  if (u.role !== "ADMIN") redirect("/?erreur=" + encodeURIComponent("Accès réservé aux administrateurs."));
  return u;
}
