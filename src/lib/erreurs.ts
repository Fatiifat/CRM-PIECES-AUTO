/** Erreur prévue par les règles métier : son message est affiché tel quel à l'utilisateur. */
export class ErreurMetier extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErreurMetier";
  }
}

export function messageErreur(e: unknown): string {
  if (e instanceof ErreurMetier) return e.message;
  if (typeof e === "object" && e && "code" in e && (e as { code: string }).code === "P2002") {
    return "Cette valeur existe déjà (doublon).";
  }
  console.error(e);
  return "Une erreur inattendue est survenue.";
}
