"use server";

import { redirect } from "next/navigation";
import { passerEnCommande } from "@/services/commandes";
import { exigerUtilisateur } from "@/lib/auth";
import { echec, succes, texte } from "@/lib/actions";
import { messageErreur } from "@/lib/erreurs";
import {
  ajouterNote,
  changerStatut,
  creerDevis,
  LIBELLES_STATUT,
  modifierDevis,
  planifierRelance,
  type LigneSaisie,
  type StatutDevis,
} from "@/services/devis";
import { convertirEnFacture } from "@/services/factures";

/** Appelée par le formulaire de devis (composant client). */
export async function enregistrerDevisAction(p: {
  devisId?: string;
  clientId: string;
  vehiculeId?: string | null;
  lignes: LigneSaisie[];
}): Promise<{ erreur: string }> {
  const u = await exigerUtilisateur();
  let id: string;
  try {
    if (p.devisId) {
      id = (await modifierDevis(p.devisId, { vehiculeId: p.vehiculeId, lignes: p.lignes })).id;
    } else {
      id = (await creerDevis({ clientId: p.clientId, vehiculeId: p.vehiculeId, lignes: p.lignes, utilisateur: u.nom })).id;
    }
  } catch (e) {
    return { erreur: messageErreur(e) };
  }
  redirect(`/devis/${id}?ok=${encodeURIComponent(p.devisId ? "Devis modifié." : "Devis créé.")}`);
}

export async function changerStatutAction(devisId: string, statut: StatutDevis, fd: FormData) {
  const u = await exigerUtilisateur();
  try {
    await changerStatut(devisId, statut, { utilisateur: u.nom, commentaire: texte(fd, "commentaire") });
  } catch (e) {
    echec(`/devis/${devisId}`, e);
  }
  succes(`/devis/${devisId}`, `Statut : ${LIBELLES_STATUT[statut]}.`);
}

export async function ajouterNoteAction(devisId: string, fd: FormData) {
  const u = await exigerUtilisateur();
  try {
    await ajouterNote(devisId, texte(fd, "contenu"), u.nom);
  } catch (e) {
    echec(`/devis/${devisId}`, e);
  }
  succes(`/devis/${devisId}`, "Note ajoutée.");
}

export async function relanceAction(devisId: string, fd: FormData) {
  await exigerUtilisateur();
  const valeur = texte(fd, "dateRelance");
  try {
    await planifierRelance(devisId, valeur ? new Date(`${valeur}T09:00:00`) : null);
  } catch (e) {
    echec(`/devis/${devisId}`, e);
  }
  succes(`/devis/${devisId}`, valeur ? "Relance planifiée." : "Relance supprimée.");
}

export async function passerEnCommandeAction(devisId: string) {
  const u = await exigerUtilisateur();
  let commandeId: string;
  try {
    commandeId = (await passerEnCommande(devisId, { utilisateur: u.nom })).id;
  } catch (e) {
    echec(`/devis/${devisId}`, e);
  }
  succes(`/commandes/${commandeId}`, "Devis passé en commande.");
}

export async function convertirEnFactureAction(devisId: string) {
  const u = await exigerUtilisateur();
  let factureId: string;
  try {
    factureId = (await convertirEnFacture(devisId, { utilisateur: u.nom })).id;
  } catch (e) {
    echec(`/devis/${devisId}`, e);
  }
  succes(`/factures/${factureId}`, "Facture créée, stock mis à jour.");
}
