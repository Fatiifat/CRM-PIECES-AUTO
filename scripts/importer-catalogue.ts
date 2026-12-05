// Import du catalogue tarif d'un fournisseur (aujourd'hui : Safa, fichier tarif Technikit).
// 1. Lire le fichier Excel : powershell -File scripts/lire-xlsx.ps1 -Fichier tarif.xlsx -Sortie tarif.json
// 2. Aperçu (ne modifie rien) : npx tsx scripts/importer-catalogue.ts SAFA tarif.json
// 3. Import (remplace le catalogue de ce fournisseur) : npx tsx scripts/importer-catalogue.ts SAFA tarif.json --importer
import fs from "node:fs";
import { db } from "@/lib/db";
import { formatEuros } from "@/lib/montants";
import { importerCatalogue, lireCatalogueTechnikit, type FeuilleExcel } from "@/services/catalogue-fournisseur";

async function main() {
  const [fournisseur, fichier, option] = process.argv.slice(2);
  if (!fournisseur || !fichier) throw new Error("Usage : importer-catalogue.ts CODE_FOURNISSEUR fichier.json [--importer]");
  const feuilles = ([] as FeuilleExcel[]).concat(JSON.parse(fs.readFileSync(fichier, "utf8").replace(/^﻿/, "")));
  const { articles, alertes } = lireCatalogueTechnikit(feuilles);
  const prix = articles.map((a) => a.prixAchatHT);
  console.log(
    JSON.stringify({
      pieces: articles.length,
      avecCodeBarre: articles.filter((a) => a.gencode).length,
      avecEquivalences: articles.filter((a) => a.equivalences.length).length,
      equivalences: articles.reduce((s, a) => s + a.equivalences.length, 0),
      arretDeGamme: articles.filter((a) => /arret/i.test(a.observation ?? "")).length,
      prixMin: formatEuros(Math.min(...prix)),
      prixMax: formatEuros(Math.max(...prix)),
      alertes: alertes.length,
    }),
  );
  for (const a of alertes) console.log(`  ${a}`);
  if (option !== "--importer") return console.log("Aperçu seulement : ajoutez --importer pour enregistrer.");
  const r = await importerCatalogue(fournisseur.toUpperCase(), articles);
  console.log(`Catalogue ${fournisseur.toUpperCase()} : ${r.avant} pièce(s) avant, ${r.apres} maintenant.`);
}

main()
  .catch((e) => {
    console.error("Échec :", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
