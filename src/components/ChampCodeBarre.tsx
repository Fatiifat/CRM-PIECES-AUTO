"use client";

import { useRef } from "react";
import { BoutonScanCamera } from "./ScannerCamera";

/** Champ code-barres : douchette (Entrée bloquée pour ne pas valider le formulaire) ou caméra. */
export function ChampCodeBarre({ defaultValue }: { defaultValue?: string | null }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <label className="block">
      <span className="label">Code-barres (scanner la boîte)</span>
      <span className="flex gap-1">
        <input
          ref={input}
          name="codeBarre"
          defaultValue={defaultValue ?? ""}
          placeholder="EAN"
          className="input font-mono"
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
        <BoutonScanCamera
          libelle=""
          onScan={(code) => {
            if (input.current) input.current.value = code;
          }}
        />
      </span>
    </label>
  );
}
