"use server";

import { exigerUtilisateur } from "@/lib/auth";
import { messageErreur } from "@/lib/erreurs";
import type { ReglageDelai } from "@/lib/delais";
import { confirmerPiece, reglerDelai } from "@/services/vente";

/** Bouton « C'est la bonne pièce » : retient (ou oublie) le lien entre la référence cherchée et la pièce. */
export async function confirmerPieceAction(recherche: string, reference: string, oui: boolean): Promise<{ erreur?: string }> {
  const u = await exigerUtilisateur();
  try {
    await confirmerPiece(String(recherche), String(reference), oui === true, u.nom);
    return {};
  } catch (e) {
    return { erreur: messageErreur(e) };
  }
}

/** Délai habituel d'un fournisseur, réglé depuis l'écran de vente. */
export async function reglerDelaiAction(fournisseur: string, r: ReglageDelai | null): Promise<{ erreur?: string }> {
  await exigerUtilisateur();
  try {
    await reglerDelai(String(fournisseur), r && { delaiJours: r.delaiJours, heureLimite: r.heureLimite });
    return {};
  } catch (e) {
    return { erreur: messageErreur(e) };
  }
}
