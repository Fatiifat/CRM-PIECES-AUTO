import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { signerSession, verifierSession } from "@/lib/session";
import {
  authentifier,
  BLOCAGE_MINUTES,
  changerActif,
  changerMonMotDePasse,
  creerPremierAdmin,
  creerUtilisateur,
  ESSAIS_MAX,
  installationRequise,
  reinitialiserMotDePasse,
  utilisateurDeSession,
} from "@/services/utilisateurs";

const EMAIL = "v@test.fr";
const MDP = "vendeur-secret";
const secretInitial = process.env.AUTH_SECRET;

beforeEach(async () => {
  await db.utilisateur.deleteMany();
  process.env.AUTH_SECRET = "x".repeat(64);
});
afterEach(() => {
  process.env.AUTH_SECRET = secretInitial;
});

const vendeur = () => creerUtilisateur({ nom: "V", email: EMAIL, motDePasse: MDP });
const echouer = async (n: number) => {
  for (let i = 0; i < n; i++) expect(await authentifier(EMAIL, "faux")).toBeNull();
};

describe("Essais de connexion", () => {
  it("bloque après trop d'essais, puis débloque après le délai", async () => {
    await vendeur();
    await echouer(ESSAIS_MAX);
    expect(await authentifier(EMAIL, MDP)).toBeNull();
    const apres = new Date(Date.now() + (BLOCAGE_MINUTES + 1) * 60_000);
    expect(await authentifier(EMAIL, MDP, apres)).toBeTruthy();
  });

  it("une connexion réussie remet le compteur à zéro", async () => {
    await vendeur();
    await echouer(ESSAIS_MAX - 1);
    expect(await authentifier(EMAIL, MDP)).toBeTruthy();
    await echouer(ESSAIS_MAX - 1);
    expect(await authentifier(EMAIL, MDP)).toBeTruthy();
  });

  it("des essais simultanés ne contournent pas la limite", async () => {
    await vendeur();
    await Promise.all(Array.from({ length: 12 }, () => authentifier(EMAIL, "faux")));
    expect(await authentifier(EMAIL, MDP)).toBeNull();
    expect((await db.utilisateur.findFirstOrThrow()).echecs).toBe(ESSAIS_MAX);
  });

  it("la réinitialisation par un administrateur débloque le compte", async () => {
    const v = await vendeur();
    await echouer(ESSAIS_MAX);
    await reinitialiserMotDePasse(v.id, "provisoire-1");
    expect((await authentifier(EMAIL, "provisoire-1"))?.doitChangerMotDePasse).toBe(true);
  });
});

describe("Sessions", () => {
  const session = async () => {
    const u = (await authentifier(EMAIL, MDP))!;
    return (await verifierSession(await signerSession({ id: u.id, nom: u.nom, version: u.versionSession })))!;
  };

  it("fermées quand le mot de passe change, par soi-même ou par un administrateur", async () => {
    const v = await vendeur();
    const s = await session();
    expect(await utilisateurDeSession(s)).toBeTruthy();
    const maj = await changerMonMotDePasse(v.id, MDP, "nouveau-secret");
    expect(await utilisateurDeSession(s)).toBeNull();
    const s2 = { id: v.id, version: maj.versionSession };
    expect(await utilisateurDeSession(s2)).toBeTruthy();
    await reinitialiserMotDePasse(v.id, "provisoire-1");
    expect(await utilisateurDeSession(s2)).toBeNull();
  });

  it("fermées quand le compte est désactivé ; les anciens jetons sans version sont refusés", async () => {
    const v = await vendeur();
    const s = await session();
    expect(await utilisateurDeSession({ id: v.id, version: -1 })).toBeNull();
    await changerActif(v.id, false, "autre");
    expect(await utilisateurDeSession(s)).toBeNull();
  });

  it("refuse une clé secrète d'exemple, vide ou trop courte", async () => {
    const exemple = fs.readFileSync(".env.example", "utf8").match(/^AUTH_SECRET="(.*)"/m)![1];
    for (const cle of [exemple, "changez-moi-avec-une-longue-chaine-aleatoire", "court"]) {
      process.env.AUTH_SECRET = cle;
      await expect(signerSession({ id: "1", nom: "x", version: 0 })).rejects.toThrow(/AUTH_SECRET/);
    }
  });
});

describe("Mots de passe", () => {
  it("refuse les mots de passe courants", async () => {
    await expect(creerUtilisateur({ nom: "A", email: "a@test.fr", motDePasse: "admin123" })).rejects.toThrow(/trop courant/);
    await expect(creerUtilisateur({ nom: "A", email: "a@test.fr", motDePasse: "AdminN123" })).resolves.toBeTruthy();
  });

  it("ancien compte resté au mot de passe par défaut : changement imposé, autre valeur exigée", async () => {
    const bcrypt = (await import("bcryptjs")).default;
    const u = await db.utilisateur.create({ data: { nom: "A", email: EMAIL, role: "ADMIN", motDePasse: await bcrypt.hash("admin123", 10) } });
    expect((await authentifier(EMAIL, "admin123"))?.doitChangerMotDePasse).toBe(true);
    await expect(changerMonMotDePasse(u.id, "admin123", "admin123")).rejects.toThrow(/trop courant/);
    expect((await changerMonMotDePasse(u.id, "admin123", "autre-secret")).doitChangerMotDePasse).toBe(false);
  });
});

describe("Premier démarrage", () => {
  it("crée un seul administrateur, puis se ferme", async () => {
    expect(await installationRequise()).toBe(true);
    const a = await creerPremierAdmin({ nom: "A", email: "a@test.fr", motDePasse: "secret-admin" });
    expect(a.role).toBe("ADMIN");
    expect(await installationRequise()).toBe(false);
    await expect(creerPremierAdmin({ nom: "B", email: "b@test.fr", motDePasse: "secret-admin" })).rejects.toThrow(/existe déjà/);
  });

  it("deux créations simultanées : une seule aboutit", async () => {
    const r = await Promise.allSettled(
      ["a@test.fr", "b@test.fr"].map((email) => creerPremierAdmin({ nom: "A", email, motDePasse: "secret-admin" })),
    );
    expect(r.filter((x) => x.status === "fulfilled").length).toBe(1);
    expect(await db.utilisateur.count()).toBe(1);
  });
});