"use server";

import { redirect } from "next/navigation";
import { exigerUtilisateur } from "@/lib/auth";
import { echec, succes, texte } from "@/lib/actions";
import { db } from "@/lib/db";
import { ErreurMetier, messageErreur } from "@/lib/erreurs";
import { geocoder } from "@/lib/geocodage";
import { libelleStatut } from "@/config/statuts";
import {
  changerStatutCommande,
  creerCommande,
  dupliquerCommande,
  planifierLivraison,
  relierLigne,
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
  notes?: string;
  lignes: LigneCommandeSaisie[];
}): Promise<{ erreur: string }> {
  const u = await exigerUtilisateur();
  let id: string;
  try {
    const cmd = await creerCommande({ ...p, utilisateur: u.nom });
    id = cmd.id;
    if (cmd.adresseLivraison) {
      const pos = await geocoder(cmd.adresseLivraison);
      if (pos) await db.commande.update({ where: { id }, data: pos });
    }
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

export async function planifierLivraisonAction(id: string, fd: FormData) {
  await exigerUtilisateur();
  const retour = texte(fd, "retour") || "/a-livrer";
  const jour = texte(fd, "date");
  try {
    await planifierLivraison(id, { livreur: texte(fd, "livreur"), date: new Date(`${jour}T09:00:00`) });
  } catch (e) {
    echec(retour, e);
  }
  succes(retour, "Livraison planifiée.");
}

export async function localiserCommandeAction(id: string) {
  await exigerUtilisateur();
  const c = await db.commande.findUnique({ where: { id } });
  const pos = await geocoder(c?.adresseLivraison);
  if (!pos) echec(`/commandes/${id}`, new ErreurMetier("Adresse introuvable : vérifiez-la."));
  await db.commande.update({ where: { id }, data: pos });
  succes(`/commandes/${id}`, "Adresse localisée.");
}
