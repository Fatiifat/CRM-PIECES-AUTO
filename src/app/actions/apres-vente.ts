"use server";

import { redirect } from "next/navigation";
import { exigerUtilisateur } from "@/lib/auth";
import { echec, succes, texte } from "@/lib/actions";
import { versCentimes } from "@/lib/montants";
import {
  creerAvoir,
  creerRemboursement,
  creerRetour,
  effectuerRemboursement,
  marquerMessage,
  recevoirRetour,
  refuserRetour,
} from "@/services/apres-vente";

export async function creerRetourAction(fd: FormData) {
  const u = await exigerUtilisateur();
  const commandeId = texte(fd, "commandeId");
  const factureId = texte(fd, "factureId");
  const quantites: Record<string, number> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("q:")) quantites[k.slice(2)] = Number(v) || 0;
  }
  const page = `/retours/nouveau?${commandeId ? `commandeId=${commandeId}` : `factureId=${factureId}`}`;
  let id: string;
  try {
    id = (
      await creerRetour({
        origine: commandeId ? { commandeId } : { factureId },
        motif: texte(fd, "motif"),
        quantites,
        utilisateur: u.nom,
      })
    ).id;
  } catch (e) {
    echec(page, e);
  }
  succes(`/retours/${id}`, "Retour enregistré.");
}

export async function recevoirRetourAction(id: string, fd: FormData) {
  const u = await exigerUtilisateur();
  try {
    await recevoirRetour(id, { remettreEnStock: fd.get("stock") === "on", utilisateur: u.nom });
  } catch (e) {
    echec(`/retours/${id}`, e);
  }
  succes(`/retours/${id}`, "Retour réceptionné.");
}

export async function refuserRetourAction(id: string) {
  const u = await exigerUtilisateur();
  try {
    await refuserRetour(id, u.nom);
  } catch (e) {
    echec(`/retours/${id}`, e);
  }
  succes(`/retours/${id}`, "Retour refusé.");
}

export async function creerAvoirAction(fd: FormData) {
  const u = await exigerUtilisateur();
  const retour = texte(fd, "retour") || "/avoirs";
  try {
    await creerAvoir({
      factureId: texte(fd, "factureId") || null,
      retourId: texte(fd, "retourId") || null,
      montantTTC: versCentimes(texte(fd, "montant")),
      motif: texte(fd, "motif"),
      utilisateur: u.nom,
    });
  } catch (e) {
    echec(retour, e);
  }
  succes("/avoirs", "Avoir émis.");
}

export async function creerRemboursementAction(avoirId: string, fd: FormData) {
  const u = await exigerUtilisateur();
  try {
    await creerRemboursement({ avoirId, mode: texte(fd, "mode"), utilisateur: u.nom });
  } catch (e) {
    echec("/avoirs", e);
  }
  succes("/remboursements", "Remboursement à effectuer créé.");
}

export async function effectuerRemboursementAction(id: string) {
  const u = await exigerUtilisateur();
  try {
    await effectuerRemboursement(id, { utilisateur: u.nom });
  } catch (e) {
    echec("/remboursements", e);
  }
  succes("/remboursements", "Remboursement effectué (sortie de caisse enregistrée).");
}

export async function marquerMessageAction(id: string, lu: boolean) {
  await exigerUtilisateur();
  await marquerMessage(id, lu);
  redirect("/messagerie"); // l'ouverture du message le remarquerait comme lu

}
