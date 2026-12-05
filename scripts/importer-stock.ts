// Import du stock magasin.
// 1. Lire le fichier Excel : powershell -File scripts/lire-xlsx.ps1 -Fichier stock.xlsx -Sortie stock.json
// 2. Aperçu (ne modifie rien) : npx tsx scripts/importer-stock.ts stock.json
//    → écrit apercu-import.html à côté du fichier
// 3. Import (faire une sauvegarde avant : npm run sauvegarde) :
//    npx tsx scripts/importer-stock.ts stock.json --importer
import fs from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { formatEuros } from "@/lib/montants";
import { importerStock, preparerImport, referencesExistantes, type LigneFichier } from "@/services/import-stock";

type Feuille = { feuille: string; lignes: { n: number; c: Record<string, string> }[] };

const COLONNES = { reference: /^r[ée]f/i, quantite: /^quantit/i, designation: /^d[ée]signation/i, prixNet: /^prix\s*net/i };

function lireLignes(fichier: string): LigneFichier[] {
  const texte = fs.readFileSync(fichier, "utf8").replace(/^﻿/, "");
  const feuille = ([] as Feuille[]).concat(JSON.parse(texte))[0];
  const entete = feuille.lignes[0];
  const col: Partial<Record<keyof typeof COLONNES, string>> = {};
  for (const [lettre, titre] of Object.entries(entete.c)) {
    for (const [champ, motif] of Object.entries(COLONNES)) if (motif.test(titre.trim())) col[champ as keyof typeof COLONNES] ??= lettre;
  }
  const manque = Object.keys(COLONNES).filter((k) => !col[k as keyof typeof COLONNES]);
  if (manque.length) throw new Error(`Colonnes introuvables dans la 1re ligne : ${manque.join(", ")}`);
  return feuille.lignes.slice(1).map((l) => ({
    n: l.n,
    reference: l.c[col.reference!],
    quantite: l.c[col.quantite!],
    designation: l.c[col.designation!],
    prixNet: l.c[col.prixNet!],
  }));
}

const echapper = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

async function main() {
  const [fichier, option] = process.argv.slice(2);
  if (!fichier) throw new Error("Indiquer le fichier JSON (voir l'en-tête du script).");
  const pieces = preparerImport(lireLignes(fichier));
  const deja = await referencesExistantes(pieces);
  const nouvelles = pieces.filter((p) => !deja.has(p.reference));
  const aVerifier = nouvelles.filter((p) => p.alertes.length);
  const resume = {
    pieces: pieces.length,
    nouvelles: nouvelles.length,
    dejaPresentes: deja.size,
    enStock: nouvelles.filter((p) => p.quantite > 0).length,
    quantiteTotale: nouvelles.reduce((s, p) => s + p.quantite, 0),
    valeurAchat: nouvelles.reduce((s, p) => s + p.quantite * p.prixHT, 0),
    sansFamille: nouvelles.filter((p) => !p.categorie).length,
    aVerifier: aVerifier.length,
  };

  if (option !== "--importer") {
    const ligne = (p: (typeof pieces)[number]) =>
      `<tr class="${deja.has(p.reference) ? "deja" : p.alertes.length ? "alerte" : ""}"><td>${p.lignes.join(", ")}</td><td>${echapper(p.reference)}</td><td>${echapper(p.designation)}</td><td>${p.categorie ?? "—"}</td><td class="n">${p.quantite}</td><td class="n">${formatEuros(p.prixHT)}</td><td>${deja.has(p.reference) ? "Déjà dans le CRM : non modifiée" : echapper(p.alertes.join(" · "))}</td></tr>`;
    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Aperçu import stock</title><style>
body{font:14px system-ui,sans-serif;margin:24px;color:#0f172a}table{border-collapse:collapse;width:100%}td,th{border:1px solid #e2e8f0;padding:4px 8px;text-align:left}
th{background:#f1f5f9;position:sticky;top:0}.n{text-align:right}.alerte{background:#fff7ed}.deja{color:#94a3b8}ul{line-height:1.7}</style></head><body>
<h1>Aperçu de l'import du stock</h1><p>Fichier : ${echapper(path.basename(fichier))} — rien n'a encore été importé.</p><ul>
<li><b>${resume.nouvelles}</b> pièces à créer (${resume.enStock} avec du stock, ${resume.quantiteTotale} articles au total)</li>
<li>Valeur du stock au prix net : <b>${formatEuros(resume.valeurAchat)}</b> HT</li>
<li>Prix de vente par défaut = prix net (la marge se choisit dans chaque devis)</li>
<li>${resume.dejaPresentes} pièce(s) déjà dans le CRM : non modifiées</li>
<li><b>${resume.aVerifier}</b> pièce(s) à vérifier (en orange) · ${resume.sansFamille} sans famille</li></ul>
<table><thead><tr><th>Ligne(s)</th><th>Référence</th><th>Désignation</th><th>Famille</th><th class="n">Qté</th><th class="n">Prix net HT</th><th>Remarque</th></tr></thead><tbody>
${[...aVerifier, ...pieces.filter((p) => !aVerifier.includes(p))].map(ligne).join("\n")}
</tbody></table></body></html>`;
    const sortie = path.join(path.dirname(fichier), "apercu-import.html");
    fs.writeFileSync(sortie, html);
    console.log(JSON.stringify(resume));
    console.log(`Aperçu : ${sortie}`);
    return;
  }

  const r = await importerStock(pieces);
  console.log(`${r.crees.length} pièce(s) créée(s), ${r.dejaPresentes.length} déjà présente(s), ${r.erreurs.length} erreur(s).`);
  for (const e of r.erreurs) console.log(`  ${e.reference} : ${e.message}`);
}

main()
  .catch((e) => {
    console.error("Échec :", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
