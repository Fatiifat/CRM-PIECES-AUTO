import { NextResponse } from "next/server";
import { utilisateurCourant } from "@/lib/auth";
import { suggestions, TYPES_SUGGESTION, type TypeSuggestion } from "@/services/suggestions";

// Suggestions des champs de recherche (composant ChampSuggestions)
export async function GET(req: Request) {
  const u = await utilisateurCourant();
  if (!u || u.doitChangerMotDePasse) return NextResponse.json({ erreur: "Non connecté" }, { status: 401 });
  const url = new URL(req.url);
  const type = url.searchParams.get("type") as TypeSuggestion;
  if (!TYPES_SUGGESTION.includes(type)) return NextResponse.json({ erreur: "Type inconnu" }, { status: 400 });
  if (type === "journal" && u.role !== "ADMIN") return NextResponse.json({ erreur: "Réservé aux administrateurs" }, { status: 403 });
  return NextResponse.json({ suggestions: await suggestions(type, url.searchParams.get("q") ?? "") });
}
