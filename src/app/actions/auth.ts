"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_SESSION, DUREE_SESSION_S, signerSession } from "@/lib/session";
import { authentifier } from "@/services/utilisateurs";

export async function connexion(fd: FormData) {
  const u = await authentifier(String(fd.get("email") ?? ""), String(fd.get("motDePasse") ?? ""));
  if (!u) {
    redirect("/connexion?erreur=" + encodeURIComponent("Email ou mot de passe incorrect, ou compte désactivé."));
  }
  const jar = await cookies();
  jar.set(COOKIE_SESSION, await signerSession({ id: u.id, nom: u.nom }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_NON_SECURISE !== "1",
    maxAge: DUREE_SESSION_S,
    path: "/",
  });
  redirect("/");
}

export async function deconnexion() {
  (await cookies()).delete(COOKIE_SESSION);
  redirect("/connexion");
}
