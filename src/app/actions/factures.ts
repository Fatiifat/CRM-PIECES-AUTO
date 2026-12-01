"use server";

import { exigerUtilisateur } from "@/lib/auth";
import { echec, succes, texte } from "@/lib/actions";
import { versCentimes } from "@/lib/montants";
import { enregistrerPaiement } from "@/services/factures";

export async function paiementAction(factureId: string, fd: FormData) {
  const u = await exigerUtilisateur();
  const retour = texte(fd, "retour") || `/factures/${factureId}`;
  try {
    await enregistrerPaiement(factureId, { montant: versCentimes(texte(fd, "montant")), mode: texte(fd, "mode"), utilisateur: u.nom });
  } catch (e) {
    echec(retour, e);
  }
  succes(retour, "Paiement enregistré.");
}
