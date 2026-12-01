import { redirect } from "next/navigation";
import { messageErreur } from "./erreurs";

/** Redirige vers `chemin` en affichant le message d'erreur (paramètre ?erreur=). */
export function echec(chemin: string, e: unknown): never {
  const sep = chemin.includes("?") ? "&" : "?";
  redirect(`${chemin}${sep}erreur=${encodeURIComponent(messageErreur(e))}`);
}

/** Redirige vers `chemin` avec un message de confirmation (paramètre ?ok=). */
export function succes(chemin: string, message: string): never {
  const sep = chemin.includes("?") ? "&" : "?";
  redirect(`${chemin}${sep}ok=${encodeURIComponent(message)}`);
}

export function texte(fd: FormData, nom: string): string {
  return String(fd.get(nom) ?? "").trim();
}

export function entier(fd: FormData, nom: string, defaut?: number): number {
  const v = texte(fd, nom);
  if (v === "" && defaut !== undefined) return defaut;
  return Number(v.replace(",", "."));
}
