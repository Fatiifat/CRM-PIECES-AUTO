// Informations de la boutique — affichées sur les devis et factures (mentions légales).
export const BOUTIQUE = {
  nom: "PIECES AUTO TOURCOING",
  adresse: "46 rue du Brun Pain",
  codePostal: "59200",
  ville: "Tourcoing",
  telephone: "03 65 67 80 01",
  email: "piecesautotourcoing59200@gmail.com",
  siret: "999 741 549 00011",
  tvaIntra: "FR82999741549",
  formeJuridique: "SAS", // TODO : ajouter le capital social (« SAS au capital de … € »), mention obligatoire
  rcs: "RCS Lille Métropole 999 741 549", // greffe compétent pour Tourcoing : à confirmer sur l'extrait Kbis
  validiteDevisJours: 30,
  delaiPaiementJours: 30,
  mentionsFacture:
    "Pénalités de retard : 3 fois le taux d'intérêt légal. Indemnité forfaitaire pour frais de recouvrement (professionnels) : 40 €. Pas d'escompte pour paiement anticipé.",
};
