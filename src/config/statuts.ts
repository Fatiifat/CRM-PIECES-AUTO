// Tous les statuts de l'application : libellé + couleur du badge, définis UNE seule fois.
// Ajouter un statut ici suffit pour qu'il s'affiche partout avec la bonne couleur.

export type Ton = "gris" | "bleu" | "cyan" | "ambre" | "orange" | "vert" | "rouge" | "violet";

export const CLASSES_TON: Record<Ton, string> = {
  gris: "bg-slate-100 text-slate-700 ring-slate-500/20",
  bleu: "bg-marine-50 text-marine-700 ring-marine-600/20",
  cyan: "bg-sky-50 text-sky-700 ring-sky-600/20",
  ambre: "bg-amber-50 text-amber-700 ring-amber-600/25",
  orange: "bg-orange-50 text-orange-700 ring-orange-600/25",
  vert: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  rouge: "bg-red-50 text-red-700 ring-red-600/20",
  violet: "bg-violet-50 text-violet-700 ring-violet-600/20",
};

type Def = { libelle: string; ton: Ton };

export const STATUTS = {
  devis: {
    CREE: { libelle: "Créé", ton: "gris" },
    ENVOYE: { libelle: "Envoyé", ton: "bleu" },
    EN_SUIVI: { libelle: "En suivi", ton: "ambre" },
    ACCEPTE: { libelle: "Accepté", ton: "vert" },
    REFUSE: { libelle: "Refusé", ton: "rouge" },
    EXPIRE: { libelle: "Expiré", ton: "gris" },
    FACTURE: { libelle: "Facturé", ton: "violet" },
    COMMANDE: { libelle: "Passé en commande", ton: "cyan" },
  },
  paiement: {
    NON_PAYEE: { libelle: "Non payée", ton: "rouge" },
    PARTIELLE: { libelle: "Payée partiellement", ton: "ambre" },
    PAYEE: { libelle: "Payée", ton: "vert" },
  },
  commande: {
    NOUVELLE: { libelle: "Nouvelle", ton: "bleu" },
    EN_PREPARATION: { libelle: "En préparation", ton: "ambre" },
    PRETE: { libelle: "Prête", ton: "cyan" },
    EN_LIVRAISON: { libelle: "En livraison", ton: "violet" },
    LIVREE: { libelle: "Livrée", ton: "vert" },
    RETIREE: { libelle: "Retirée au comptoir", ton: "vert" },
    ECHEC_LIVRAISON: { libelle: "Échec de livraison", ton: "rouge" },
    ANNULEE: { libelle: "Annulée", ton: "gris" },
  },
  source: {
    MANUELLE: { libelle: "MANUELLE", ton: "gris" },
    API: { libelle: "API", ton: "bleu" },
    ECOMMERCE: { libelle: "E-COMMERCE", ton: "orange" },
  },
  retour: {
    DEMANDE: { libelle: "Demandé", ton: "ambre" },
    RECU: { libelle: "Reçu", ton: "vert" },
    REFUSE: { libelle: "Refusé", ton: "rouge" },
  },
  avoir: {
    EMIS: { libelle: "Émis", ton: "ambre" },
    REMBOURSE: { libelle: "Remboursé", ton: "vert" },
  },
  remboursement: {
    A_EFFECTUER: { libelle: "À effectuer", ton: "ambre" },
    EFFECTUE: { libelle: "Effectué", ton: "vert" },
  },
  // Provenance d'une ligne de devis / commande / facture. Pour ajouter un fournisseur : une ligne ici.
  provenance: {
    STOCK: { libelle: "Stock magasin", ton: "vert" },
    SAFA: { libelle: "Safa", ton: "bleu" },
    AUTOPARTNER: { libelle: "Autopartner", ton: "cyan" },
    NPS: { libelle: "NPS", ton: "violet" },
    DCA: { libelle: "DCA", ton: "orange" },
  },
  caisse: {
    FOND: { libelle: "Fond de caisse", ton: "gris" },
    ENCAISSEMENT: { libelle: "Encaissement", ton: "vert" },
    DECAISSEMENT: { libelle: "Décaissement", ton: "rouge" },
  },
} satisfies Record<string, Record<string, Def>>;

export type FamilleStatut = keyof typeof STATUTS;

export function libelleStatut(famille: FamilleStatut, statut: string): string {
  return (STATUTS[famille] as Record<string, Def>)[statut]?.libelle ?? statut;
}

export function tonStatut(famille: FamilleStatut, statut: string): Ton {
  return (STATUTS[famille] as Record<string, Def>)[statut]?.ton ?? "gris";
}

/** Codes de provenance valides ("STOCK" = stock physique du magasin). */
export const PROVENANCES = Object.keys(STATUTS.provenance);

export function provenanceValide(v: string | undefined | null): string {
  const p = (v ?? "STOCK").toUpperCase();
  if (!PROVENANCES.includes(p)) throw new Error(`Provenance inconnue : ${v}`);
  return p;
}

/** { CODE: "Libellé" } pour une famille (listes déroulantes, messages). */
export function libelles(famille: FamilleStatut): Record<string, string> {
  return Object.fromEntries(Object.entries(STATUTS[famille]).map(([k, v]) => [k, (v as Def).libelle]));
}
