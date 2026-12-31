import { NextResponse } from "next/server";
import { utilisateurCourant } from "@/lib/auth";
import { rechercherVente } from "@/services/vente";

// Recherche de l'écran « Nouvelle vente » : magasin et fournisseurs réunis
export async function GET(req: Request) {
  const u = await utilisateurCourant();
  if (!u || u.doitChangerMotDePasse) return NextResponse.json({ erreur: "Non connecté" }, { status: 401 });
  return NextResponse.json(await rechercherVente(new URL(req.url).searchParams.get("q") ?? ""));
}
