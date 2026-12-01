import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { ErreurMetier } from "@/lib/erreurs";
import { tracer } from "./journal";

export const ROLES = { ADMIN: "Administrateur", VENDEUR: "Vendeur" } as const;
export type Role = keyof typeof ROLES;

const LONGUEUR_MIN = 8;

// Mots de passe publics ou trop courants : refusés à la création ; à la connexion, changement imposé.
const INTERDITS = ["admin123", "admin1234", "password", "password1", "motdepasse", "12345678", "123456789", "1234567890", "azertyuiop", "azerty123", "qwertyuiop", "qwerty123"];

function estInterdit(mdp: string) {
  return INTERDITS.includes(mdp.trim().toLowerCase());
}

function verifierMotDePasse(mdp: string) {
  if (!mdp || mdp.length < LONGUEUR_MIN) {
    throw new ErreurMetier(`Le mot de passe doit contenir au moins ${LONGUEUR_MIN} caractères.`);
  }
  if (estInterdit(mdp)) throw new ErreurMetier("Ce mot de passe est trop courant : choisissez-en un autre.");
}

async function preparerUtilisateur(p: { nom: string; email: string; motDePasse: string; role?: Role }) {
  const nom = p.nom?.trim();
  const email = p.email?.trim().toLowerCase();
  if (!nom) throw new ErreurMetier("Le nom est obligatoire.");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErreurMetier("Email invalide.");
  verifierMotDePasse(p.motDePasse);
  if (await db.utilisateur.findUnique({ where: { email } })) {
    throw new ErreurMetier("Un compte existe déjà avec cet email.");
  }
  // Le journal désigne les personnes par leur nom : deux comptes ne doivent pas se confondre
  const noms = await db.utilisateur.findMany({ select: { nom: true } });
  if (noms.some((x) => x.nom.toLocaleLowerCase("fr-FR") === nom.toLocaleLowerCase("fr-FR"))) {
    throw new ErreurMetier("Un compte porte déjà ce nom : précisez-le (ex. ajoutez l'initiale).");
  }
  return { nom, email, role: p.role === "ADMIN" ? "ADMIN" : "VENDEUR", motDePasse: await bcrypt.hash(p.motDePasse, 10) };
}

export async function creerUtilisateur(p: { nom: string; email: string; motDePasse: string; role?: Role }, par?: string) {
  const data = await preparerUtilisateur(p);
  return db.$transaction(async (tx) => {
    await tracer(tx, { utilisateur: par, action: "COMPTE_CREE", reference: data.nom, detail: ROLES[data.role as Role] });
    return tx.utilisateur.create({ data });
  });
}

// Connexion : limite d'essais, comptés AVANT la vérification (des essais simultanés ne la contournent pas).
export const ESSAIS_MAX = 5;
export const BLOCAGE_MINUTES = 15;
const HACHE_FACTICE = bcrypt.hashSync("compte inexistant", 10); // même durée de réponse si l'email est inconnu

/**
 * Retourne l'utilisateur si email + mot de passe corrects, compte actif et non bloqué ; sinon null
 * (sans préciser la raison, pour ne pas révéler quels comptes existent).
 */
export async function authentifier(email: string, motDePasse: string, maintenant = new Date()) {
  const u = await db.utilisateur.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!u || !u.actif) {
    await bcrypt.compare(motDePasse, HACHE_FACTICE);
    return null;
  }
  await db.utilisateur.updateMany({ where: { id: u.id, bloqueJusqua: { lte: maintenant } }, data: { echecs: 0, bloqueJusqua: null } });
  const { count } = await db.utilisateur.updateMany({
    where: { id: u.id, bloqueJusqua: null, echecs: { lt: ESSAIS_MAX } },
    data: { echecs: { increment: 1 } },
  });
  if (count === 0 || !(await bcrypt.compare(motDePasse, u.motDePasse))) {
    if (count === 0) await bcrypt.compare(motDePasse, HACHE_FACTICE);
    const blocage = await db.utilisateur.updateMany({
      where: { id: u.id, echecs: { gte: ESSAIS_MAX }, bloqueJusqua: null },
      data: { bloqueJusqua: new Date(maintenant.getTime() + BLOCAGE_MINUTES * 60_000) },
    });
    if (blocage.count) await tracer(db, { action: "COMPTE_BLOQUE", reference: u.nom, detail: `${ESSAIS_MAX} essais de connexion ratés` });
    return null;
  }
  return db.utilisateur.update({
    where: { id: u.id },
    data: { echecs: 0, bloqueJusqua: null, ...(estInterdit(motDePasse) ? { doitChangerMotDePasse: true } : {}) },
  });
}

/** Utilisateur d'une session, ou null si le compte est désactivé ou le mot de passe changé depuis. */
export async function utilisateurDeSession(s: { id: string; version: number }) {
  const u = await db.utilisateur.findUnique({
    where: { id: s.id },
    select: { id: true, nom: true, role: true, actif: true, versionSession: true, doitChangerMotDePasse: true },
  });
  if (!u?.actif || u.versionSession !== s.version) return null;
  return { id: u.id, nom: u.nom, role: u.role, doitChangerMotDePasse: u.doitChangerMotDePasse };
}

/** Premier démarrage : aucun compte n'existe encore. */
export async function installationRequise() {
  return (await db.utilisateur.count()) === 0;
}

export async function creerPremierAdmin(p: { nom: string; email: string; motDePasse: string }) {
  const data = await preparerUtilisateur({ ...p, role: "ADMIN" });
  return db.$transaction(async (tx) => {
    if ((await tx.utilisateur.count()) > 0) throw new ErreurMetier("Un compte existe déjà : connectez-vous.");
    await tracer(tx, { utilisateur: data.nom, action: "COMPTE_CREE", reference: data.nom, detail: "Premier administrateur" });
    return tx.utilisateur.create({ data });
  });
}

/** Changement de son propre mot de passe (l'ancien est exigé). Ferme les sessions ouvertes. */
export async function changerMonMotDePasse(id: string, ancien: string, nouveau: string) {
  const u = await db.utilisateur.findUnique({ where: { id } });
  if (!u || !(await bcrypt.compare(ancien, u.motDePasse))) {
    throw new ErreurMetier("Mot de passe actuel incorrect.");
  }
  verifierMotDePasse(nouveau);
  if (nouveau === ancien) throw new ErreurMetier("Le nouveau mot de passe doit être différent de l'ancien.");
  const motDePasse = await bcrypt.hash(nouveau, 10);
  return db.$transaction(async (tx) => {
    await tracer(tx, { utilisateur: u.nom, action: "MOT_DE_PASSE", reference: u.nom, detail: "Changé par la personne" });
    return tx.utilisateur.update({ where: { id }, data: { motDePasse, versionSession: { increment: 1 }, doitChangerMotDePasse: false } });
  });
}

/** Réinitialisation par un admin : débloque le compte, ferme ses sessions et impose de choisir un nouveau mot de passe. */
export async function reinitialiserMotDePasse(id: string, nouveau: string, par?: string) {
  verifierMotDePasse(nouveau);
  const motDePasse = await bcrypt.hash(nouveau, 10);
  await db.$transaction(async (tx) => {
    const u = await tx.utilisateur.update({
      where: { id },
      data: { motDePasse, versionSession: { increment: 1 }, doitChangerMotDePasse: true, echecs: 0, bloqueJusqua: null },
    });
    await tracer(tx, { utilisateur: par, action: "MOT_DE_PASSE", reference: u.nom, detail: "Réinitialisé par un administrateur" });
  });
}

async function verifierPasDernierAdmin(id: string) {
  const u = await db.utilisateur.findUnique({ where: { id } });
  if (u?.role === "ADMIN" && u.actif) {
    const admins = await db.utilisateur.count({ where: { role: "ADMIN", actif: true } });
    if (admins <= 1) throw new ErreurMetier("Impossible : il doit rester au moins un administrateur actif.");
  }
}

export async function changerActif(id: string, actif: boolean, parId: string, par?: string) {
  if (!actif) {
    if (id === parId) throw new ErreurMetier("Vous ne pouvez pas désactiver votre propre compte.");
    await verifierPasDernierAdmin(id);
  }
  return db.$transaction(async (tx) => {
    const u = await tx.utilisateur.update({ where: { id }, data: { actif } });
    await tracer(tx, { utilisateur: par, action: "COMPTE_ETAT", reference: u.nom, detail: actif ? "Réactivé" : "Désactivé" });
    return u;
  });
}

export async function changerRole(id: string, role: Role, parId: string, par?: string) {
  if (role !== "ADMIN") {
    if (id === parId) throw new ErreurMetier("Vous ne pouvez pas retirer vos propres droits d'administrateur.");
    await verifierPasDernierAdmin(id);
  }
  const nouveau: Role = role === "ADMIN" ? "ADMIN" : "VENDEUR";
  return db.$transaction(async (tx) => {
    const u = await tx.utilisateur.update({ where: { id }, data: { role: nouveau } });
    await tracer(tx, { utilisateur: par, action: "COMPTE_ROLE", reference: u.nom, detail: `Devient ${ROLES[nouveau]}` });
    return u;
  });
}

export async function listerUtilisateurs() {
  return db.utilisateur.findMany({
    select: { id: true, nom: true, email: true, role: true, actif: true, createdAt: true },
    orderBy: [{ actif: "desc" }, { nom: "asc" }],
  });
}
