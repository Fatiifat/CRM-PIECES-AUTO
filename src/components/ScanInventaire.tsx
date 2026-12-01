"use client";

import { useState } from "react";
import { BoutonScanCamera } from "./ScannerCamera";

/**
 * Comptage à la douchette ou à la caméra : chaque scan ajoute +1 dans la colonne
 * « Quantité comptée » de la ligne correspondante (repérée par sa référence ou son code-barres).
 */
export function ScanInventaire() {
  const [code, setCode] = useState("");
  const [info, setInfo] = useState<{ ok: boolean; texte: string } | null>(null);

  function compter(saisi: string) {
    const c = saisi.replace(/\s/g, "").toUpperCase();
    setCode("");
    if (!c) return;
    const champ = [...document.querySelectorAll<HTMLInputElement>("input[data-codes]")].find((el) =>
      (el.dataset.codes ?? "").split("|").includes(c),
    );
    if (!champ) {
      setInfo({ ok: false, texte: `${c} : pas dans la liste affichée (vérifiez le filtre).` });
      return;
    }
    champ.value = String((Number(champ.value) || 0) + 1);
    const ligne = champ.closest("tr");
    ligne?.scrollIntoView({ block: "center" });
    ligne?.classList.add("bg-orange-100");
    setTimeout(() => ligne?.classList.remove("bg-orange-100"), 800);
    setInfo({ ok: true, texte: `${champ.dataset.libelle} : ${champ.value} compté(s)` });
  }

  return (
    <div className="carte mb-4 flex flex-wrap items-end gap-3 border-l-4 border-l-orange-500">
      <label className="block min-w-64 flex-1">
        <span className="label">Comptage — scannez chaque pièce (douchette ou caméra)</span>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              compter(code);
            }
          }}
          placeholder="Scanner ici…"
          className="input font-mono"
        />
      </label>
      <BoutonScanCamera continu libelle="Compter à la caméra" onScan={compter} />
      {info && <p className={`w-full text-sm font-medium ${info.ok ? "text-emerald-700" : "text-red-700"}`}>{info.texte}</p>}
    </div>
  );
}
