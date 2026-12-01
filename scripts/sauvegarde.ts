// Sauvegarde de la base : copie cohérente (VACUUM INTO), même si l'application tourne.
// Usage : npm run sauvegarde   → sauvegardes/crm-AAAA-MM-JJ_HH-MM.db
// Conserve les 30 dernières sauvegardes. À planifier chaque soir (Planificateur de tâches Windows).
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const DOSSIER = process.env.DOSSIER_SAUVEGARDE ?? path.join(process.cwd(), "sauvegardes");
const A_GARDER = 30;

async function main() {
  fs.mkdirSync(DOSSIER, { recursive: true });
  const horodatage = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "-");
  const fichier = path.join(DOSSIER, `crm-${horodatage}.db`);
  if (fs.existsSync(fichier)) throw new Error(`La sauvegarde ${fichier} existe déjà.`);

  const db = new PrismaClient();
  try {
    await db.$executeRawUnsafe(`VACUUM INTO '${fichier.replace(/'/g, "''")}'`);
  } finally {
    await db.$disconnect();
  }
  console.log(`Sauvegarde créée : ${fichier}`);

  const anciennes = fs
    .readdirSync(DOSSIER)
    .filter((f) => /^crm-.*\.db$/.test(f))
    .sort()
    .reverse()
    .slice(A_GARDER);
  for (const f of anciennes) fs.unlinkSync(path.join(DOSSIER, f));
  if (anciennes.length) console.log(`${anciennes.length} ancienne(s) sauvegarde(s) supprimée(s).`);
}

main().catch((e) => {
  console.error("Échec de la sauvegarde :", e);
  process.exit(1);
});
