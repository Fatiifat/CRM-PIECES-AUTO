"use server";

import { redirect } from "next/navigation";
import { exigerUtilisateur } from "@/lib/auth";
import { echec, entier, succes, texte } from "@/lib/actions";
import { ajouterVehicule, creerClient, modifierClient, supprimerVehicule, type DonneesClient } from "@/services/clients";

function lireClient(fd: FormData): DonneesClient {
  return {
    nom: texte(fd, "nom"),
    entreprise: texte(fd, "entreprise"),
    telephone: texte(fd, "telephone"),
    email: texte(fd, "email"),
    adresse: texte(fd, "adresse"),
    codePostal: texte(fd, "codePostal"),
    ville: texte(fd, "ville"),
    notes: texte(fd, "notes"),
  };
}

export async function creerClientAction(fd: FormData) {
  await exigerUtilisateur();
  let id: string;
  try {
    id = (await creerClient(lireClient(fd))).id;
    // Véhicule optionnel saisi en même temps
    if (texte(fd, "marque") && texte(fd, "modele")) {
      await ajouterVehicule(id, {
        marque: texte(fd, "marque"),
        modele: texte(fd, "modele"),
        annee: texte(fd, "annee") ? entier(fd, "annee") : null,
        immatriculation: texte(fd, "immatriculation"),
        vin: texte(fd, "vin"),
      });
    }
  } catch (e) {
    echec("/clients/nouveau", e);
  }
  // Retour direct vers le nouveau devis si on venait de là
  if (texte(fd, "retour") === "devis") redirect(`/devis/nouveau?clientId=${id}`);
  succes(`/clients/${id}`, "Client créé.");
}

export async function modifierClientAction(id: string, fd: FormData) {
  await exigerUtilisateur();
  try {
    await modifierClient(id, lireClient(fd));
  } catch (e) {
    echec(`/clients/${id}`, e);
  }
  succes(`/clients/${id}`, "Fiche client enregistrée.");
}

export async function ajouterVehiculeAction(clientId: string, fd: FormData) {
  await exigerUtilisateur();
  try {
    await ajouterVehicule(clientId, {
      marque: texte(fd, "marque"),
      modele: texte(fd, "modele"),
      annee: texte(fd, "annee") ? entier(fd, "annee") : null,
      immatriculation: texte(fd, "immatriculation"),
      vin: texte(fd, "vin"),
    });
  } catch (e) {
    echec(`/clients/${clientId}`, e);
  }
  succes(`/clients/${clientId}`, "Véhicule ajouté.");
}

export async function supprimerVehiculeAction(clientId: string, vehiculeId: string) {
  await exigerUtilisateur();
  try {
    await supprimerVehicule(vehiculeId);
  } catch (e) {
    echec(`/clients/${clientId}`, e);
  }
  succes(`/clients/${clientId}`, "Véhicule supprimé.");
}
