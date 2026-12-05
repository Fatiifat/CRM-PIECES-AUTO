import { execFileSync } from "node:child_process";
import path from "node:path";

// Base de test dédiée (prisma/test.db) : on synchronise le schéma.
// Les données sont vidées avant chaque test (voir helpers.viderBase).
// Prisma est lancé directement avec Node (sans npx) : même comportement sous Windows, Linux et dans la CI.
export default function () {
  execFileSync(process.execPath, [path.join("node_modules", "prisma", "build", "index.js"), "db", "push", "--skip-generate"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: "file:./test.db", CHECKPOINT_DISABLE: "1" },
  });
}
