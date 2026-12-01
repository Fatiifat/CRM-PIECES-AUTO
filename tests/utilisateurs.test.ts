import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  authentifier,
  changerActif,
  changerMonMotDePasse,
  changerRole,
  creerUtilisateur,
  reinitialiserMotDePasse,
} from "@/services/utilisateurs";

beforeEach(async () => {
  await db.utilisateur.deleteMany();
});

const admin = () => creerUtilisateur({ nom: "Admin", email: "admin@test.fr", motDePasse: "motdepasse1", role: "ADMIN" });
const vendeur = () => creerUtilisateur({ nom: "Karim", email: "Karim@Test.fr", motDePasse: "vendeur123" });

describe("Comptes utilisateurs", () => {
  it("crée un vendeur (mot de passe haché, email en minuscules, rôle Vendeur par défaut)", async () => {
    const v = await vendeur();
    expect(v).toMatchObject({ email: "karim@test.fr", role: "VENDEUR", actif: true });
    expect(v.motDePasse).not.toBe("vendeur123");
    expect(await authentifier("karim@test.fr", "vendeur123")).toBeTruthy();
    expect(await authentifier("karim@test.fr", "mauvais")).toBeNull();
  });

  it("refuse email en double, email invalide et mot de passe trop court", async () => {
    await vendeur();
    await expect(vendeur()).rejects.toThrow("existe déjà");
    await expect(creerUtilisateur({ nom: "X", email: "pas-un-email", motDePasse: "12345678" })).rejects.toThrow("Email invalide");
    await expect(creerUtilisateur({ nom: "X", email: "x@test.fr", motDePasse: "court" })).rejects.toThrow("8 caractères");
  });

  it("un compte désactivé ne peut plus se connecter, puis peut être réactivé", async () => {
    const a = await admin();
    const v = await vendeur();
    await changerActif(v.id, false, a.id);
    expect(await authentifier("karim@test.fr", "vendeur123")).toBeNull();
    await changerActif(v.id, true, a.id);
    expect(await authentifier("karim@test.fr", "vendeur123")).toBeTruthy();
  });

  it("protège l'accès admin : pas d'auto-désactivation, toujours un admin actif", async () => {
    const a = await admin();
    await expect(changerActif(a.id, false, a.id)).rejects.toThrow("propre compte");
    await expect(changerRole(a.id, "VENDEUR", a.id)).rejects.toThrow("propres droits");

    const v = await vendeur();
    await changerRole(v.id, "ADMIN", a.id); // deux admins
    await changerRole(a.id, "VENDEUR", v.id); // possible : il en reste un
    await expect(changerActif(v.id, false, a.id)).rejects.toThrow("au moins un administrateur");
  });

  it("changement de son mot de passe (ancien exigé) et réinitialisation par l'admin", async () => {
    const v = await vendeur();
    await expect(changerMonMotDePasse(v.id, "faux", "nouveau123")).rejects.toThrow("incorrect");
    await changerMonMotDePasse(v.id, "vendeur123", "nouveau123");
    expect(await authentifier("karim@test.fr", "nouveau123")).toBeTruthy();

    await reinitialiserMotDePasse(v.id, "oubli12345");
    expect(await authentifier("karim@test.fr", "oubli12345")).toBeTruthy();
    expect(await authentifier("karim@test.fr", "nouveau123")).toBeNull();
  });
});
