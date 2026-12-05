// Limite des essais de connexion ratés PAR ADRESSE INTERNET (en plus du blocage par compte : 5 essais / 15 min).
// Empêche d'essayer quelques mots de passe sur beaucoup de comptes depuis la même machine.
// En mémoire : suffisant pour un seul serveur ; remis à zéro au redémarrage du CRM.
export const ECHECS_MAX_PAR_IP = 20;
export const FENETRE_IP_MINUTES = 15;
const FENETRE_MS = FENETRE_IP_MINUTES * 60_000;
const echecs = new Map<string, number[]>();

function recents(ip: string, maintenant: number): number[] {
  const l = (echecs.get(ip) ?? []).filter((t) => maintenant - t < FENETRE_MS);
  if (l.length) echecs.set(ip, l);
  else echecs.delete(ip);
  return l;
}

export function ipBloquee(ip: string, maintenant = Date.now()): boolean {
  return recents(ip, maintenant).length >= ECHECS_MAX_PAR_IP;
}

export function noterEchecIp(ip: string, maintenant = Date.now()) {
  if (echecs.size > 10_000) echecs.clear(); // garde-fou mémoire
  echecs.set(ip, [...recents(ip, maintenant), maintenant]);
}

/** Adresse du visiteur : celle transmise par Caddy (serveur en ligne), sinon « local ». */
export function adresseVisiteur(entetes: Headers): string {
  return entetes.get("x-forwarded-for")?.split(",")[0]?.trim() || entetes.get("x-real-ip") || "local";
}
