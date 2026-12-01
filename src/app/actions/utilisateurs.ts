"use server";

import { exigerAdmin } from "@/lib/auth";
import { echec, succes, texte } from "@/lib/actions";
import {
  changerActif,
  changerRole,
  creerUtilisateur,
  reinitialiserMotDePasse,
  type Role,
} from "@/services/utilisateurs";

const PAGE = "/utilisateurs";

export async function creerUtilisateurAction(fd: FormData) {
  const admin = await exigerAdmin();
  let nom: string;
  try {
    nom = (
      await creerUtilisateur({
        nom: texte(fd, "nom"),
        email: texte(fd, "email"),
        motDePasse: String(fd.get("motDePasse") ?? ""),
        role: texte(fd, "role") as Role,
      }, admin.nom)
    ).nom;
  } catch (e) {
    echec(PAGE, e);
  }
  succes(PAGE, `Compte créé pour ${nom}.`);
}

export async function reinitialiserMotDePasseAction(id: string, fd: FormData) {
  const admin = await exigerAdmin();
  try {
    await reinitialiserMotDePasse(id, String(fd.get("motDePasse") ?? ""), admin.nom);
  } catch (e) {
    echec(PAGE, e);
  }
  succes(PAGE, "Mot de passe réinitialisé : il devra être changé à la prochaine connexion.");
}

export async function changerActifAction(id: string, actif: boolean) {
  const admin = await exigerAdmin();
  try {
    await changerActif(id, actif, admin.id, admin.nom);
  } catch (e) {
    echec(PAGE, e);
  }
  succes(PAGE, actif ? "Compte réactivé." : "Compte désactivé.");
}

export async function changerRoleAction(id: string, role: Role) {
  const admin = await exigerAdmin();
  try {
    await changerRole(id, role, admin.id, admin.nom);
  } catch (e) {
    echec(PAGE, e);
  }
  succes(PAGE, "Rôle modifié.");
}
