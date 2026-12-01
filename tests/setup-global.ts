import { execSync } from "node:child_process";

// Base de test dédiée (prisma/test.db) : on synchronise le schéma.
// Les données sont vidées avant chaque test (voir helpers.viderBase).
export default function () {
  execSync("npx prisma db push --skip-generate", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: "file:./test.db" },
  });
}
