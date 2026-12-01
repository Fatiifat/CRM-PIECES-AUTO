import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { ErreurMetier } from "@/lib/erreurs";

export const ROLES = { ADMIN: "Administrateur", VENDEUR: "Vendeur" } as const;
export type Role = keyof typeof ROLES;

const LONGUEUR_MIN = 8;

function verifierMotDePasse(mdp: string) {
  if (!mdp || mdp.length < LONGUEUR_MIN) {
    throw new ErreurMetier(`Le mot de passe doit contenir au moins ${LONGUEUR_MIN} caractères.`);
  }
}

export async function creerUtilisateur(p: { nom: string; email: string; motDePasse: string; role?: Role }) {
  const nom = p.nom?.trim();
  const email = p.email?.trim().toLowerCase();
  if (!nom) throw new ErreurMetier("Le nom est obligatoire.");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErreurMetier("Email invalide.");
  verifierMotDePasse(p.motDePasse);
  if (await db.utilisateur.findUnique({ where: { email } })) {
    throw new ErreurMetier("Un compte existe déjà avec cet email.");
  }
  return db.utilisateur.create({
    data: { nom, email, role: p.role === "ADMIN" ? "ADMIN" : "VENDEUR", motDePasse: await bcrypt.hash(p.motDePasse, 10) },
  });
}

/** Connexion : retourne l'utilisateur si email + mot de passe corrects ET compte actif. */
export async function authentifier(email: string, motDePasse: string) {
  const u = await db.utilisateur.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!u || !u.actif || !(await bcrypt.compare(motDePasse, u.motDePasse))) return null;
  return u;
}

/** Changement de son propre mot de passe (l'ancien est exigé). */
export async function changerMonMotDePasse(id: string, ancien: string, nouveau: string) {
  const u = await db.utilisateur.findUnique({ where: { id } });
  if (!u || !(await bcrypt.compare(ancien, u.motDePasse))) {
    throw new ErreurMetier("Mot de passe actuel incorrect.");
  }
  verifierMotDePasse(nouveau);
  await db.utilisateur.update({ where: { id }, data: { motDePasse: await bcrypt.hash(nouveau, 10) } });
}

/** Réinitialisation par un admin (vendeur qui a oublié son mot de passe). */
export async function reinitialiserMotDePasse(id: string, nouveau: string) {
  verifierMotDePasse(nouveau);
  await db.utilisateur.update({ where: { id }, data: { motDePasse: await bcrypt.hash(nouveau, 10) } });
}

async function verifierPasDernierAdmin(id: string) {
  const u = await db.utilisateur.findUnique({ where: { id } });
  if (u?.role === "ADMIN" && u.actif) {
    const admins = await db.utilisateur.count({ where: { role: "ADMIN", actif: true } });
    if (admins <= 1) throw new ErreurMetier("Impossible : il doit rester au moins un administrateur actif.");
  }
}

export async function changerActif(id: string, actif: boolean, parId: string) {
  if (!actif) {
    if (id === parId) throw new ErreurMetier("Vous ne pouvez pas désactiver votre propre compte.");
    await verifierPasDernierAdmin(id);
  }
  return db.utilisateur.update({ where: { id }, data: { actif } });
}

export async function changerRole(id: string, role: Role, parId: string) {
  if (role !== "ADMIN") {
    if (id === parId) throw new ErreurMetier("Vous ne pouvez pas retirer vos propres droits d'administrateur.");
    await verifierPasDernierAdmin(id);
  }
  return db.utilisateur.update({ where: { id }, data: { role: role === "ADMIN" ? "ADMIN" : "VENDEUR" } });
}

export async function listerUtilisateurs() {
  return db.utilisateur.findMany({
    select: { id: true, nom: true, email: true, role: true, actif: true, createdAt: true },
    orderBy: [{ actif: "desc" }, { nom: "asc" }],
  });
}
