"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { echec, texte } from "@/lib/actions";
import { utilisateurCourant } from "@/lib/auth";
import { ErreurMetier } from "@/lib/erreurs";
import { adresseVisiteur, ipBloquee, noterEchecIp } from "@/lib/limite-connexion";
import { COOKIE_SESSION, DUREE_SESSION_S, signerSession } from "@/lib/session";
import { authentifier, BLOCAGE_MINUTES, changerMonMotDePasse, creerPremierAdmin } from "@/services/utilisateurs";

async function ouvrirSession(u: { id: string; nom: string; versionSession: number }) {
  let jeton: string;
  try {
    jeton = await signerSession({ id: u.id, nom: u.nom, version: u.versionSession });
  } catch (e) {
    console.error(e);
    throw new ErreurMetier("Configuration incomplète : AUTH_SECRET est manquant ou n'est pas valide (voir README).");
  }
  (await cookies()).set(COOKIE_SESSION, jeton, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_NON_SECURISE !== "1",
    maxAge: DUREE_SESSION_S,
    path: "/",
  });
}

export async function connexion(fd: FormData) {
  const refus = `Email ou mot de passe incorrect, compte désactivé, ou trop d'essais (dans ce cas, réessayez dans ${BLOCAGE_MINUTES} minutes).`;
  try {
    const ip = adresseVisiteur(await headers());
    if (ipBloquee(ip)) throw new ErreurMetier(refus); // même message : ne rien révéler
    const u = await authentifier(String(fd.get("email") ?? ""), String(fd.get("motDePasse") ?? ""));
    if (!u) {
      noterEchecIp(ip);
      throw new ErreurMetier(refus);
    }
    await ouvrirSession(u);
  } catch (e) {
    echec("/connexion", e);
  }
  redirect("/");
}

/** Premier démarrage : création du compte administrateur (refusée dès qu'un compte existe). */
export async function installation(fd: FormData) {
  try {
    if (fd.get("motDePasse") !== fd.get("confirmation")) throw new ErreurMetier("La confirmation ne correspond pas au mot de passe.");
    const u = await creerPremierAdmin({ nom: texte(fd, "nom"), email: texte(fd, "email"), motDePasse: String(fd.get("motDePasse") ?? "") });
    await ouvrirSession(u);
  } catch (e) {
    echec("/installation", e);
  }
  redirect("/");
}

/** Changement de son mot de passe. Les autres sessions sont fermées, celle-ci est renouvelée. */
export async function changerMotDePasse(page: "/utilisateurs" | "/changer-mot-de-passe", fd: FormData) {
  const u = await utilisateurCourant();
  if (!u) redirect("/connexion");
  const retour = page === "/utilisateurs" ? page : "/changer-mot-de-passe";
  try {
    if (fd.get("nouveau") !== fd.get("confirmation")) {
      throw new ErreurMetier("La confirmation ne correspond pas au nouveau mot de passe.");
    }
    await ouvrirSession(await changerMonMotDePasse(u.id, String(fd.get("ancien") ?? ""), String(fd.get("nouveau") ?? "")));
  } catch (e) {
    echec(retour, e);
  }
  redirect("/utilisateurs?ok=" + encodeURIComponent("Votre mot de passe a été changé. Les autres sessions sont fermées."));
}

export async function deconnexion() {
  (await cookies()).delete(COOKIE_SESSION);
  redirect("/connexion");
}
