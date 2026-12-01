// Session signée (JWT HS256) dans un cookie httpOnly. Compatible middleware (Edge).
import { SignJWT, jwtVerify } from "jose";

export const COOKIE_SESSION = "crm_session";
export const DUREE_SESSION_S = 12 * 3600; // une journée de travail

export type Session = { id: string; nom: string; version: number };

function cle() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET manquant ou trop court (32 caractères min.)");
  if (/changez-moi/i.test(secret)) throw new Error("AUTH_SECRET est encore la valeur d'exemple : générez-en une (voir README)");
  return new TextEncoder().encode(secret);
}

export async function signerSession(s: Session) {
  return new SignJWT(s)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${DUREE_SESSION_S}s`)
    .sign(cle());
}

export async function verifierSession(token?: string): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, cle());
    return { id: String(payload.id), nom: String(payload.nom), version: Number(payload.version ?? -1) };
  } catch {
    return null;
  }
}
