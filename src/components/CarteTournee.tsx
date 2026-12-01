"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";

export type PointTournee = { ordre: number; lat: number; lng: number; titre: string; detail: string; statut: string };

const COULEURS: Record<string, string> = { LIVREE: "#10b981", ECHEC_LIVRAISON: "#ef4444" };

/** Carte Leaflet (fond OpenStreetMap) : départ boutique + arrêts numérotés reliés dans l'ordre. */
export function CarteTournee({ depart, points }: { depart: { lat: number; lng: number; titre: string }; points: PointTournee[] }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let carte: import("leaflet").Map | undefined;
    let annule = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (annule || !ref.current) return;
      carte = L.map(ref.current, { scrollWheelZoom: false });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap",
      }).addTo(carte);

      const pastille = (texte: string, couleur: string) =>
        L.divIcon({
          className: "",
          iconSize: [30, 30],
          iconAnchor: [15, 15],
          html: `<div style="width:30px;height:30px;border-radius:9999px;background:${couleur};color:#fff;display:grid;place-items:center;font:600 13px Inter,sans-serif;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)">${texte}</div>`,
        });

      const echappe = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
      L.marker([depart.lat, depart.lng], { icon: pastille("★", "#1B2A4A") })
        .addTo(carte)
        .bindPopup(`<strong>${echappe(depart.titre)}</strong><br>Départ`);
      for (const p of points) {
        L.marker([p.lat, p.lng], { icon: pastille(String(p.ordre), COULEURS[p.statut] ?? "#F0763A") })
          .addTo(carte)
          .bindPopup(`<strong>${p.ordre}. ${echappe(p.titre)}</strong><br>${echappe(p.detail)}`);
      }
      const trace: [number, number][] = [[depart.lat, depart.lng], ...points.map((p) => [p.lat, p.lng] as [number, number])];
      L.polyline(trace, { color: "#1B2A4A", weight: 3, opacity: 0.6, dashArray: "6 6" }).addTo(carte);
      carte.fitBounds(L.latLngBounds(trace), { padding: [40, 40], maxZoom: 14 });
    })();
    return () => {
      annule = true;
      carte?.remove();
    };
  }, [depart, points]);

  return <div ref={ref} className="h-[520px] w-full rounded-xl border border-slate-200 md:h-[620px]" />;
}
