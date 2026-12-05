"use server";

import { redirect } from "next/navigation";
import { exigerUtilisateur } from "@/lib/auth";
import { echec, succes, texte } from "@/lib/actions";
import { messageErreur } from "@/lib/erreurs";
import { libelleStatut } from "@/config/statuts";
import { depuisInputDate } from "@/lib/format";
import {
  changerDateCommande,
  changerStatutCommande,
  DATES_COMMANDE,
  type DateCommande,
  creerCommande,
  dupliquerCommande,
  relierLigne,
  terminerLivraison,
  type LigneCommandeSaisie,
  type StatutCommande,
} from "@/services/commandes";
import { facturerCommande } from "@/services/factures";

/** Appelée par le formulaire de commande (composant client). */
export async function enregistrerCommandeAction(p: {
  clientId: string;
  vehiculeId?: string | null;
  source: string;
  referenceClient?: string;
  modeRemise: string;
  adresseLivraison?: string;
  datePrevue?: string; // AAAA-MM-JJ
  arriveePrevue?: string; // AAAA-MM-JJ
  notes?: string;
  lignes: LigneCommandeSaisie[];
}): Promise<{ erreur: string }> {
  const u = await exigerUtilisateur();
  let id: string;
  try {
    id = (
      await creerCommande({ ...p, datePrevue: depuisInputDate(p.datePrevue), arriveePrevue: depuisInputDate(p.arriveePrevue), utilisateur: u.nom })
    ).id;
  } catch (e) {
    return { erreur: messageErreur(e) };
  }
  redirect(`/commandes/${id}?ok=${encodeURIComponent("Commande créée.")}`);
}

export async function statutCommandeAction(id: string, statut: StatutCommande, fd: FormData) {
  const u = await exigerUtilisateur();
  const retour = texte(fd, "retour") || `/commandes/${id}`;
  try {
    await changerStatutCommande(id, statut, { motif: texte(fd, "motif"), utilisateur: u.nom });
  } catch (e) {
    echec(retour, e);
  }
  succes(retour, `Statut : ${libelleStatut("commande", statut)}.`);
}

export async function dupliquerCommandeAction(id: string) {
  const u = await exigerUtilisateur();
  let nouvelle: string;
  try {
    nouvelle = (await dupliquerCommande(id, u.nom)).id;
  } catch (e) {
    echec(`/commandes/${id}`, e);
  }
  succes(`/commandes/${nouvelle}`, "Commande dupliquée.");
}

export async function facturerCommandeAction(id: string) {
  const u = await exigerUtilisateur();
  let factureId: string;
  try {
    factureId = (await facturerCommande(id, { utilisateur: u.nom })).id;
  } catch (e) {
    echec(`/commandes/${id}`, e);
  }
  succes(`/factures/${factureId}`, "Facture créée, stock mis à jour.");
}

export async function relierLigneAction(commandeId: string, ligneId: string, fd: FormData) {
  await exigerUtilisateur();
  try {
    await relierLigne(ligneId, texte(fd, "code"));
  } catch (e) {
    echec(`/commandes/${commandeId}`, e);
  }
  succes(`/commandes/${commandeId}`, "Ligne reliée au catalogue.");
}

/** Fiche commande : arrivée de la pièce / date de livraison prévue (vide ou bouton « retirer » = enlever la date). */
export async function dateCommandeAction(id: string, champ: DateCommande, fd: FormData) {
  const u = await exigerUtilisateur();
  const date = fd.get("retirer") ? null : depuisInputDate(texte(fd, "date"));
  try {
    await changerDateCommande(id, champ, date, u.nom);
  } catch (e) {
    echec(`/commandes/${id}`, e);
  }
  succes(`/commandes/${id}`, `${DATES_COMMANDE[champ]} : ${date ? date.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" }) : "date retirée"}.`);
}

/** Boutons « Livrée » / « Pas livrée » (page Livraisons et fiche commande). */
export async function livraisonAction(id: string, livree: boolean, fd: FormData) {
  const u = await exigerUtilisateur();
  const retour = texte(fd, "retour") || "/livraisons";
  let numero: string;
  try {
    numero = (await terminerLivraison(id, { livree, motif: texte(fd, "motif"), utilisateur: u.nom })).numero;
  } catch (e) {
    echec(retour, e);
  }
  succes(retour, livree ? `${numero} livrée.` : `${numero} : pas livrée, à repasser.`);
}
