"use server";

import { exigerUtilisateur } from "@/lib/auth";
import { echec, entier, succes, texte } from "@/lib/actions";
import { versCentimes } from "@/lib/montants";
import { PROVENANCES } from "@/config/statuts";
import { creerProduit, enregistrerPrixFournisseurs, modifierProduit, type DonneesProduit } from "@/services/produits";
import { ajusterStock, appliquerInventaire, entreeStock, entreeStockParReference } from "@/services/stock";

function lireProduit(fd: FormData): DonneesProduit {
  return {
    reference: texte(fd, "reference"),
    codeBarre: texte(fd, "codeBarre"),
    designation: texte(fd, "designation"),
    categorie: texte(fd, "categorie"),
    compatibilite: texte(fd, "compatibilite"),
    marque: texte(fd, "marque"),
    emplacement: texte(fd, "emplacement"),
    prixAchatHT: versCentimes(texte(fd, "prixAchatHT") || "0"),
    prixVenteHT: versCentimes(texte(fd, "prixVenteHT") || "0"),
    tauxTva: entier(fd, "tauxTva", 20),
    seuilAlerte: entier(fd, "seuilAlerte", 0),
  };
}

export async function creerProduitAction(fd: FormData) {
  const u = await exigerUtilisateur();
  let id: string;
  try {
    id = (await creerProduit(lireProduit(fd), entier(fd, "stockInitial", 0), u.nom)).id;
  } catch (e) {
    echec("/produits/nouveau", e);
  }
  succes(`/produits/${id}`, "Produit créé.");
}

export async function modifierProduitAction(id: string, fd: FormData) {
  const u = await exigerUtilisateur();
  try {
    await modifierProduit(id, lireProduit(fd), u.nom);
  } catch (e) {
    echec(`/produits/${id}`, e);
  }
  succes(`/produits/${id}`, "Fiche produit enregistrée.");
}

export async function prixFournisseursAction(id: string, fd: FormData) {
  await exigerUtilisateur();
  try {
    const prix: Record<string, number | null> = {};
    for (const f of PROVENANCES.filter((c) => c !== "STOCK")) {
      const v = texte(fd, `prix_${f}`);
      prix[f] = v ? versCentimes(v) : null;
    }
    await enregistrerPrixFournisseurs(id, prix);
  } catch (e) {
    echec(`/produits/${id}`, e);
  }
  succes(`/produits/${id}`, "Prix fournisseurs enregistrés.");
}

export async function entreeStockAction(produitId: string, fd: FormData) {
  const u = await exigerUtilisateur();
  try {
    await entreeStock({ produitId, quantite: entier(fd, "quantite"), motif: texte(fd, "motif"), utilisateur: u.nom });
  } catch (e) {
    echec(`/produits/${produitId}`, e);
  }
  succes(`/produits/${produitId}`, "Entrée de stock enregistrée.");
}

export async function ajusterStockAction(produitId: string, fd: FormData) {
  const u = await exigerUtilisateur();
  let ajuste = false;
  try {
    ajuste = !!(await ajusterStock({
      produitId,
      stockCompte: entier(fd, "stockCompte"),
      motif: texte(fd, "motif"),
      utilisateur: u.nom,
    }));
  } catch (e) {
    echec(`/produits/${produitId}`, e);
  }
  succes(`/produits/${produitId}`, ajuste ? "Stock ajusté." : "Aucun écart : stock inchangé.");
}

/** Entrée rapide au comptoir (page Stock > Entrée). */
export async function entreeRapideAction(fd: FormData) {
  const u = await exigerUtilisateur();
  let message: string;
  try {
    const quantite = entier(fd, "quantite");
    const p = await entreeStockParReference({
      reference: texte(fd, "reference"),
      quantite,
      motif: texte(fd, "motif"),
      utilisateur: u.nom,
    });
    message = `+${quantite} × ${p.reference} — ${p.designation}`;
  } catch (e) {
    echec("/stock/entree", e);
  }
  succes(`/stock/entree?motif=${encodeURIComponent(texte(fd, "motif"))}`, message);
}

/** Inventaire ponctuel : chaque champ « compte_<produitId> » renseigné est appliqué. */
export async function inventaireAction(fd: FormData) {
  const u = await exigerUtilisateur();
  const filtre = texte(fd, "filtre");
  const retour = `/stock/inventaire${filtre ? `?q=${encodeURIComponent(filtre)}` : ""}`;
  let nb: number;
  try {
    const comptages = [...fd.entries()]
      .filter(([k, v]) => k.startsWith("compte_") && String(v).trim() !== "")
      .map(([k, v]) => ({ produitId: k.slice("compte_".length), stockCompte: Number(v) }));
    nb = await appliquerInventaire(comptages, u.nom);
  } catch (e) {
    echec(retour, e);
  }
  succes(retour, nb ? `Inventaire enregistré : ${nb} ajustement(s).` : "Inventaire enregistré : aucun écart.");
}
