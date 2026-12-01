import { headers } from "next/headers";
import QRCode from "qrcode";

/** URL absolue publique (pour le QR code). PUBLIC_URL dans .env si l'app est derrière un nom de domaine. */
export async function urlPublique(chemin: string): Promise<string> {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, "") + chemin;
  const h = await headers();
  const hote = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (hote.includes(":3443") ? "https" : "http");
  return `${proto}://${hote}${chemin}`;
}

/** QR code en SVG (texte), affiché tel quel dans la page et à l'impression. */
export async function qrSvg(texte: string): Promise<string> {
  return QRCode.toString(texte, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#1B2A4A", light: "#ffffff" } });
}
