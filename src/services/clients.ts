import { db } from "@/lib/db";
import { ErreurMetier } from "@/lib/erreurs";

export type DonneesClient = {
  nom: string;
  entreprise?: string | null;
  telephone?: string | null;
  email?: string | null;
  adresse?: string | null;
  codePostal?: string | null;
  ville?: string | null;
  notes?: string | null;
};

export type DonneesVehicule = {
  marque: string;
  modele: string;
  annee?: number | null;
  immatriculation?: string | null;
  vin?: string | null;
};

/** Nom client toujours en MAJUSCULES, espaces multiples réduits : « dupont  jean » → « DUPONT JEAN ». */
export function normaliserNom(nom?: string | null): string {
  return (nom ?? "").trim().replace(/\s+/g, " ").toLocaleUpperCase("fr-FR");
}

function nettoyerClient(d: DonneesClient): DonneesClient {
  const nom = normaliserNom(d.nom);
  if (!nom) throw new ErreurMetier("Le nom du client est obligatoire.");
  const vide = (v?: string | null) => (v && v.trim() ? v.trim() : null);
  return {
    nom,
    entreprise: vide(d.entreprise),
    telephone: vide(d.telephone),
    email: vide(d.email),
    adresse: vide(d.adresse),
    codePostal: vide(d.codePostal),
    ville: vide(d.ville),
    notes: vide(d.notes),
  };
}

export function normaliserImmat(immat?: string | null): string | null {
  if (!immat || !immat.trim()) return null;
  // AB123CD / ab-123-cd -> AB-123-CD (format SIV), sinon majuscules telles quelles
  const brut = immat.toUpperCase().replace(/[\s-]/g, "");
  const siv = brut.match(/^([A-Z]{2})(\d{3})([A-Z]{2})$/);
  return siv ? `${siv[1]}-${siv[2]}-${siv[3]}` : immat.toUpperCase().trim();
}

/**
 * Empêche de créer deux fois le même client (DUPONT / Dupont / dupont).
 * Un homonyme reste possible s'il a un autre numéro de téléphone.
 */
async function verifierDoublon(c: DonneesClient, exclureId?: string) {
  const memes = await db.client.findMany({ where: { nom: c.nom, ...(exclureId ? { id: { not: exclureId } } : {}) } });
  const tel = (t?: string | null) => (t ?? "").replace(/\D/g, "");
  const doublon = memes.find((x) => !tel(x.telephone) || !tel(c.telephone) || tel(x.telephone) === tel(c.telephone));
  if (doublon) {
    throw new ErreurMetier(
      `Le client ${doublon.nom}${doublon.telephone ? ` (${doublon.telephone})` : ""} existe déjà : utilisez sa fiche. ` +
        `Pour un homonyme, indiquez un numéro de téléphone différent.`,
    );
  }
}

export async function creerClient(d: DonneesClient) {
  const data = nettoyerClient(d);
  await verifierDoublon(data);
  return db.client.create({ data });
}

export async function modifierClient(id: string, d: DonneesClient) {
  const data = nettoyerClient(d);
  await verifierDoublon(data, id);
  return db.client.update({ where: { id }, data });
}

export async function ajouterVehicule(clientId: string, v: DonneesVehicule) {
  if (!v.marque?.trim() || !v.modele?.trim()) {
    throw new ErreurMetier("La marque et le modèle du véhicule sont obligatoires.");
  }
  if (v.annee != null && (v.annee < 1900 || v.annee > new Date().getFullYear() + 1)) {
    throw new ErreurMetier("Année du véhicule invalide.");
  }
  return db.vehicule.create({
    data: {
      clientId,
      marque: v.marque.trim(),
      modele: v.modele.trim(),
      annee: v.annee ?? null,
      immatriculation: normaliserImmat(v.immatriculation),
      vin: v.vin?.trim() ? v.vin.trim().toUpperCase() : null,
    },
  });
}

export async function supprimerVehicule(id: string) {
  return db.vehicule.delete({ where: { id } });
}

/** "ef456" -> "EF-456" : permet de retrouver une immatriculation saisie partiellement sans tirets. */
function formeAvecTirets(t: string): string {
  return t
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/([A-Z])(?=\d)|(\d)(?=[A-Z])/g, "$1$2-");
}

/** Recherche par nom, entreprise, téléphone, email ou immatriculation. */
export async function rechercherClients(q = "", limite = 50) {
  const t = q.trim();
  const immat = formeAvecTirets(t);
  return db.client.findMany({
    where: t
      ? {
          OR: [
            // Noms enregistrés en majuscules : « dupont », « Dupont » et « DUPONT » trouvent le même client
            { nom: { contains: normaliserNom(t) } },
            { nom: { contains: t } },
            { entreprise: { contains: t } },
            { entreprise: { contains: t.toLocaleUpperCase("fr-FR") } },
            { telephone: { contains: t.replace(/\s/g, "") } },
            { telephone: { contains: t } },
            { email: { contains: t } },
            { vehicules: { some: { immatriculation: { contains: immat } } } },
            { vehicules: { some: { immatriculation: { contains: t.toUpperCase() } } } },
            { vehicules: { some: { vin: { contains: t.toUpperCase() } } } },
          ],
        }
      : undefined,
    include: { vehicules: true },
    orderBy: { nom: "asc" },
    take: limite,
  });
}

/** Fiche complète avec historique devis / suivis / factures. */
export async function ficheClient(id: string) {
  return db.client.findUnique({
    where: { id },
    include: {
      vehicules: { orderBy: { createdAt: "asc" } },
      devis: {
        orderBy: { createdAt: "desc" },
        include: { vehicule: true, notes: { orderBy: { date: "desc" } }, facture: true },
      },
      factures: { orderBy: { dateEmission: "desc" } },
    },
  });
}
