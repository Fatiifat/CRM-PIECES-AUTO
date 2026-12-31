import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { BOUTIQUE } from "@/config/boutique";

const texte = localFont({ src: "../polices/inter.woff2", weight: "100 900", variable: "--police-texte", display: "swap" });
const mono = localFont({ src: "../polices/jetbrains-mono.woff2", weight: "100 800", variable: "--police-mono", display: "swap" });
const titre = localFont({ src: "../polices/playfair-display.woff2", weight: "600 700", variable: "--police-titre", display: "swap", adjustFontFallback: "Times New Roman" });

export const metadata: Metadata = {
  title: BOUTIQUE.nom,
  description: "Clients, devis, factures et stock magasin",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${texte.variable} ${mono.variable} ${titre.variable}`}>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
