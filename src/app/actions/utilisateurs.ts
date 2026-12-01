"use server";

import { exigerAdmin, exigerUtilisateur } from "@/lib/auth";
import { echec, succes, texte } from "@/lib/actions";
import { ErreurMetier } from "@/lib/erreurs";
import {
  changerActif,
  changerMonMotDePasse,
  changerRole,
  creerUtilisateur,
  reinitialiserMotDePasse,
  type Role,
} from "@/services/utilisateurs";

const PAGE = "/utilisateurs";

export async function creerUtilisateurAction(fd: FormData) {
  await exigerAdmin();
  let nom: string;
  try {
    nom = (
      await creerUtilisateur({
        nom: texte(fd, "nom"),
        email: texte(fd, "email"),
        motDePasse: String(fd.get("motDePasse") ?? ""),
        role: texte(fd, "role") as Role,
      })
    ).nom;
  } catch (e) {
    echec(PAGE, e);
  }
  succes(PAGE, `Compte créé pour ${nom}.`);
}

export async function reinitialiserMotDePasseAction(id: string, fd: FormData) {
  await exigerAdmin();
  try {
    await reinitialiserMotDePasse(id, String(fd.get("motDePasse") ?? ""));
  } catch (e) {
    echec(PAGE, e);
  }
  succes(PAGE, "Mot de passe réinitialisé.");
}

export async function changerActifAction(id: string, actif: boolean) {
  const admin = await exigerAdmin();
  try {
    await changerActif(id, actif, admin.id);
  } catch (e) {
    echec(PAGE, e);
  }
  succes(PAGE, actif ? "Compte réactivé." : "Compte désactivé.");
}

export async function changerRoleAction(id: string, role: Role) {
  const admin = await exigerAdmin();
  try {
    await changerRole(id, role, admin.id);
  } catch (e) {
    echec(PAGE, e);
  }
  succes(PAGE, "Rôle modifié.");
}

export async function changerMonMotDePasseAction(fd: FormData) {
  const u = await exigerUtilisateur();
  try {
    if (fd.get("nouveau") !== fd.get("confirmation")) {
      throw new ErreurMetier("La confirmation ne correspond pas au nouveau mot de passe.");
    }
    await changerMonMotDePasse(u.id, String(fd.get("ancien") ?? ""), String(fd.get("nouveau") ?? ""));
  } catch (e) {
    echec(PAGE, e);
  }
  succes(PAGE, "Votre mot de passe a été changé.");
}
