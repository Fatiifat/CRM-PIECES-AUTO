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
  return NextResponse.redirect(new URL("/connexion", req.url));
}

export const config = {
  matcher: ["/((?!connexion|installation|suivi/|api/sante$|_next/static|_next/image|favicon.ico).*)"],
};
