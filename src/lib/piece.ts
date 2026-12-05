// Où en est la pièce d'une commande côté magasin : en stock, attendue (date prévue), en retard ou arrivée.
import { formatDate } from "./format";

export type EtatPiece = { texte: string; ton: "vert" | "ambre" | "rouge" | "gris" };

export function etatPiece(
  c: { dateArriveePiece: Date | null; dateArriveePrevue: Date | null; lignes?: { provenance: string }[] },
  maintenant = new Date(),
): EtatPiece | null {
  if (c.dateArriveePiece) return { texte: `Arrivée le ${formatDate(c.dateArriveePiece)}`, ton: "vert" };
  if (c.dateArriveePrevue) {
    // En retard si la date prévue est passée (comparaison par jour, heure de Paris)
    const jour = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
    return jour(c.dateArriveePrevue) < jour(maintenant)
      ? { texte: `En retard, prévue le ${formatDate(c.dateArriveePrevue)}`, ton: "rouge" }
      : { texte: `Prévue le ${formatDate(c.dateArriveePrevue)}`, ton: "ambre" };
  }
  if (!c.lignes) return null;
  if (c.lignes.every((l) => l.provenance === "STOCK")) return { texte: "En stock", ton: "gris" };
  return { texte: "Date d'arrivée à saisir", ton: "ambre" };
}

export const CLASSES_ETAT_PIECE: Record<EtatPiece["ton"], string> = {
  vert: "text-emerald-700",
  ambre: "text-amber-700",
  rouge: "font-semibold text-red-600",
  gris: "text-slate-500",
};
