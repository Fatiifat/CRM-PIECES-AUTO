import { beforeEach, describe, expect, it } from "vitest";
import { ajouterVehicule, creerClient, ficheClient, normaliserImmat, rechercherClients } from "@/services/clients";
import { viderBase } from "./helpers";

beforeEach(viderBase);

describe("Clients", () => {
  it("refuse un client sans nom", async () => {
    await expect(creerClient({ nom: "  " })).rejects.toThrow("obligatoire");
  });

  it("crée un client avec véhicule et immatriculation normalisée", async () => {
    const c = await creerClient({ nom: "Martin Paul", telephone: "06 11 22 33 44" });
    const v = await ajouterVehicule(c.id, {
      marque: "Peugeot",
      modele: "208",
      annee: 2019,
      immatriculation: "ab123cd",
      vin: "vf3abcdef12345678",
    });
    expect(v.immatriculation).toBe("AB-123-CD");
    expect(v.vin).toBe("VF3ABCDEF12345678");
    const fiche = await ficheClient(c.id);
    expect(fiche?.vehicules).toHaveLength(1);
  });

  it("retrouve un client par nom, téléphone ou immatriculation", async () => {
    const c = await creerClient({ nom: "Bernard Luc", telephone: "0699887766" });
    await ajouterVehicule(c.id, { marque: "Renault", modele: "Clio", immatriculation: "GH-456-JK" });
    await creerClient({ nom: "Autre Client" });

    expect((await rechercherClients("bernard")).map((x) => x.id)).toEqual([c.id]);
    expect((await rechercherClients("0699887766")).map((x) => x.id)).toEqual([c.id]);
    expect((await rechercherClients("gh456jk")).map((x) => x.id)).toEqual([c.id]);
    expect((await rechercherClients("gh456")).map((x) => x.id)).toEqual([c.id]); // saisie partielle
  });

  it("normalise les immatriculations", () => {
    expect(normaliserImmat("ab-123 cd")).toBe("AB-123-CD");
    expect(normaliserImmat("1234 ab 59")).toBe("1234 AB 59");
    expect(normaliserImmat("")).toBeNull();
  });
});

describe("Nom client en majuscules, sans doublon", () => {
  it("enregistre le nom en majuscules et le retrouve quelle que soit la casse", async () => {
    const c = await creerClient({ nom: "  dupont   éric " , telephone: "0600000001" });
    expect(c.nom).toBe("DUPONT ÉRIC");
    for (const q of ["dupont", "Dupont", "DUPONT", "éric", "Éric"]) {
      expect((await rechercherClients(q)).map((x) => x.id)).toContain(c.id);
    }
  });

  it("refuse de recréer DUPONT en minuscules, accepte un homonyme avec un autre téléphone", async () => {
    await creerClient({ nom: "DUPONT", telephone: "06 00 00 00 01" });
    await expect(creerClient({ nom: "dupont", telephone: "0600000001" })).rejects.toThrow("existe déjà");
    await expect(creerClient({ nom: "Dupont" })).rejects.toThrow("existe déjà");
    const homonyme = await creerClient({ nom: "dupont", telephone: "0699999999" });
    expect(homonyme.nom).toBe("DUPONT");
  });
});
