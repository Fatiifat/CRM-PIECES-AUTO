export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
}

export function formatDateHeure(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    dateStyle: "short",
    timeStyle: "short",
  });
}

/** Valeur pour <input type="date"> */
export function versInputDate(d: Date | null | undefined): string {
  if (!d) return "";
  return new Date(d).toISOString().slice(0, 10);
}

/** Valeur d'un <input type="date"> (AAAA-MM-JJ) → date à midi (même jour quel que soit le fuseau du serveur). Vide → null. */
export function depuisInputDate(v: string | null | undefined): Date | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  return new Date(`${v}T12:00:00`);
}

export function finDeJournee(d = new Date()): Date {
  const f = new Date(d);
  f.setHours(23, 59, 59, 999);
  return f;
}

export function ajouterJours(d: Date, jours: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + jours);
  return r;
}
