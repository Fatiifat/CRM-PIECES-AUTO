import { readFileSync } from "node:fs";
process.env.AUTH_SECRET = readFileSync(".env", "utf8").match(/AUTH_SECRET="(.+)"/)![1];
(async () => {
  const { db } = await import("../src/lib/db");
  const { signerSession } = await import("../src/lib/session");
  const a = await db.utilisateur.findUniqueOrThrow({ where: { email: "admin@boutique.fr" } });
  const d = await db.devis.findFirstOrThrow();
  console.log(await signerSession({ id: a.id, nom: a.nom }), d.id);
  await db.$disconnect();
})();
