// Délai de livraison habituel d'un fournisseur, réglé par la boutique, et date qui en découle.
// Commande passée après l'heure limite : comptée comme passée le lendemain. Pas de livraison le dimanche ni les jours fériés.

export type ReglageDelai = { delaiJours: number; heureLimite: number | null };
export type Delai = {
  libelle: string; // Aujourd'hui, Demain, Sous 48 h, Sous 4 jours
  livraison: string; // jeu. 31 déc.
  colonne: "24h" | "48h" | null;
};

const PARIS = "Europe/Paris";
const FERIES_FIXES = ["1-1", "5-1", "5-8", "7-14", "8-15", "11-1", "11-11", "12-25"]; // mois-jour

/** Jour férié en France (date à midi UTC). */
export function estFerie(d: Date): boolean {
  if (FERIES_FIXES.includes(`${d.getUTCMonth() + 1}-${d.getUTCDate()}`)) return true;
  // Dimanche de Pâques (calcul grégorien), puis lundi de Pâques, Ascension, lundi de Pentecôte
  const an = d.getUTCFullYear();
  const a = an % 19;
  const s = Math.floor(an / 100);
  const h = (19 * a + s - Math.floor(s / 4) - Math.floor((s - Math.floor((s + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (s % 4) + 2 * Math.floor((an % 100) / 4) - h - (an % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  const paques = Date.UTC(an, Math.floor(n / 31) - 1, (n % 31) + 1, 12);
  return [1, 39, 50].includes(Math.round((d.getTime() - paques) / 86_400_000));
}

export function delaiLivraison(r: ReglageDelai, maintenant = new Date()): Delai {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: PARIS, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(maintenant)
      .map((x) => [x.type, x.value]),
  );
  // Midi UTC du jour de Paris : on ajoute des jours sans jamais être gêné par le changement d'heure
  const jour = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), 12));
  const depart = jour.getTime();
  const avancer = () => jour.setUTCDate(jour.getUTCDate() + 1);
  const ferme = () => jour.getUTCDay() === 0 || estFerie(jour);

  if (r.heureLimite !== null && Number(p.hour) >= r.heureLimite) avancer();
  while (ferme()) avancer();
  for (let i = 0; i < r.delaiJours; i++) {
    avancer();
    while (ferme()) avancer();
  }
  const ecart = Math.round((jour.getTime() - depart) / 86_400_000);
  return {
    libelle: ecart === 0 ? "Aujourd'hui" : ecart === 1 ? "Demain" : ecart === 2 ? "Sous 48 h" : `Sous ${ecart} jours`,
    livraison: jour.toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }),
    colonne: ecart <= 1 ? "24h" : ecart === 2 ? "48h" : null,
  };
}
