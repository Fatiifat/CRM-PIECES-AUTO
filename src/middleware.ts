import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_SESSION, verifierSession } from "@/lib/session";

// Toutes les pages sont protégées, sauf la connexion, le premier démarrage, la page publique de suivi de commande (QR code)
// et la page de santé (contrôle de mise en ligne, ne révèle aucune donnée).
export async function middleware(req: NextRequest) {
  const session = await verifierSession(req.cookies.get(COOKIE_SESSION)?.value);
  if (session) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ erreur: "Non connecté" }, { status: 401 });
  }
  // Derrière Caddy, req.url vaut localhost:3000 : on renvoie vers l'adresse réellement tapée par l'utilisateur
  const hote = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  const protocole = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? req.nextUrl.protocol.replace(":", "");
  return NextResponse.redirect(new URL("/connexion", `${protocole}://${hote}`));
}

export const config = {
  matcher: ["/((?!connexion|installation|suivi/|api/sante$|_next/static|_next/image|favicon.ico).*)"],
};
