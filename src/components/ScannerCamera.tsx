"use client";

import { useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { ScanLine } from "lucide-react";

/** Bip court de confirmation (sans fichier son). */
function bip() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = 1400;
    osc.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
    osc.onended = () => ctx.close();
  } catch {
    /* pas de son disponible */
  }
}

/**
 * Bouton 📷 qui ouvre la caméra (arrière sur téléphone) et lit les codes-barres.
 * - mode normal : se ferme après le premier code lu ;
 * - mode continu (inventaire) : reste ouvert, un même code est ignoré pendant 1,2 s.
 */
export function BoutonScanCamera({
  onScan,
  continu = false,
  libelle = "Caméra",
}: {
  onScan: (code: string) => void;
  continu?: boolean;
  libelle?: string;
}) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        className={`btn-secondaire shrink-0 ${libelle ? "" : "btn-icone"}`}
        title="Scanner avec la caméra"
      >
        <ScanLine className="h-4 w-4 text-orange-600" />
        {libelle}
      </button>
      {ouvert && <FenetreScanner onScan={onScan} continu={continu} onFermer={() => setOuvert(false)} />}
    </>
  );
}

function FenetreScanner({
  onScan,
  continu,
  onFermer,
}: {
  onScan: (code: string) => void;
  continu: boolean;
  onFermer: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const rappels = useRef({ onScan, onFermer });
  rappels.current = { onScan, onFermer };
  const [erreur, setErreur] = useState("");
  const [lus, setLus] = useState<string[]>([]);

  useEffect(() => {
    let controles: IScannerControls | undefined;
    let arrete = false;
    const vusA = new Map<string, number>();

    (async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setErreur(
          "La caméra n'est disponible qu'en connexion sécurisée (https://). Lancez l'application avec « npm run start:reseau » et ouvrez l'adresse https:// affichée.",
        );
        return;
      }
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const { BarcodeFormat, DecodeHintType } = await import("@zxing/library");
      const indices = new Map();
      indices.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.CODE_128,
        BarcodeFormat.CODE_39,
        BarcodeFormat.ITF,
      ]);
      const lecteur = new BrowserMultiFormatReader(indices, { delayBetweenScanAttempts: 120 });
      try {
        controles = await lecteur.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } } },
          video.current!,
          (resultat) => {
            if (!resultat || arrete) return;
            const code = resultat.getText();
            const maintenant = Date.now();
            if ((vusA.get(code) ?? 0) > maintenant - 1200) return; // évite de compter 10 fois le même code
            vusA.set(code, maintenant);
            navigator.vibrate?.(80);
            bip();
            setLus((l) => [code, ...l].slice(0, 5));
            rappels.current.onScan(code);
            if (!continu) {
              arrete = true;
              controles?.stop();
              rappels.current.onFermer();
            }
          },
        );
        if (arrete) controles.stop();
      } catch (e) {
        const nom = (e as Error)?.name;
        setErreur(
          nom === "NotAllowedError"
            ? "Accès à la caméra refusé. Autorisez la caméra pour ce site dans les réglages du navigateur."
            : nom === "NotFoundError"
              ? "Aucune caméra trouvée sur cet appareil."
              : `Caméra indisponible : ${(e as Error)?.message ?? e}`,
        );
      }
    })();

    return () => {
      arrete = true;
      controles?.stop();
    };
  }, [continu]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-marine-950/95 p-4">
      <p className="text-center text-sm font-medium text-white">
        {continu ? "Scannez les pièces une par une" : "Visez le code-barres de la pièce"}
      </p>
      <div className="relative w-full max-w-lg overflow-hidden rounded-lg bg-black">
        <video ref={video} className="aspect-[4/3] w-full object-cover" muted playsInline />
        {/* Cadre de visée */}
        <div className="pointer-events-none absolute inset-x-[10%] top-1/2 h-1/3 -translate-y-1/2 rounded border-2 border-orange-500 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
      </div>
      {erreur && <p className="max-w-lg rounded bg-red-50 px-3 py-2 text-sm text-red-800">{erreur}</p>}
      {continu && lus.length > 0 && (
        <ul className="max-w-lg text-center font-mono text-sm text-marine-100">
          {lus.map((c, i) => (
            <li key={c + i} className={i === 0 ? "font-bold text-orange-400" : "opacity-60"}>
              {c}
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={onFermer} className="btn-primaire px-8">
        {continu ? "Terminer" : "Fermer"}
      </button>
    </div>
  );
}

/** Pour les formulaires serveur : remplit le champ `champ` du formulaire parent puis l'envoie. */
export function BoutonScanSoumettre({ champ }: { champ: string }) {
  const ancre = useRef<HTMLSpanElement>(null);
  return (
    <span ref={ancre} className="contents">
      <BoutonScanCamera
        onScan={(code) => {
          const form = ancre.current?.closest("form");
          const input = form?.elements.namedItem(champ) as HTMLInputElement | null;
          if (!form || !input) return;
          input.value = code;
          form.requestSubmit();
        }}
      />
    </span>
  );
}
