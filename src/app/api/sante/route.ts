import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Page de santé (publique, sans aucune donnée) : le CRM répond et sa base est lisible.
 * Utilisée après chaque mise en ligne (deploiement/deployer.sh) et par la surveillance.
 * « version » = le commit en ligne, pour vérifier que c'est bien la nouvelle version qui tourne.
 */
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, version: process.env.VERSION_CRM ?? "dev" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
