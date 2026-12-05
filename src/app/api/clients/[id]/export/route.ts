import { NextResponse } from "next/server";
import { utilisateurCourant } from "@/lib/auth";
import { db } from "@/lib/db";
import { messageErreur } from "@/lib/erreurs";
import { tracer } from "@/services/journal";
import { exporterClient } from "@/services/rgpd";

// Droit d'accès : fichier avec toutes les données du client (réservé aux administrateurs, noté au journal).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await utilisateurCourant();
  if (!u || u.doitChangerMotDePasse) return NextResponse.json({ erreur: "Non connecté" }, { status: 401 });
  if (u.role !== "ADMIN") return NextResponse.json({ erreur: "Réservé aux administrateurs" }, { status: 403 });
  const { id } = await params;
  try {
    const donnees = await exporterClient(id);
    await tracer(db, { utilisateur: u.nom, action: "CLIENT_EXPORTE", reference: `Client …${id.slice(-6)}`, detail: "Export des données (droit d'accès)" });
    const nom = donnees.client.nom.normalize("NFD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "client";
    return new NextResponse(JSON.stringify(donnees, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="donnees-${nom}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ erreur: messageErreur(e) }, { status: 404 });
  }
}
