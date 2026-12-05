import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Playfair_Display } from "next/font/google";
import "./globals.css";
import { BOUTIQUE } from "@/config/boutique";

const texte = Inter({ subsets: ["latin"], variable: "--police-texte", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--police-mono", display: "swap" });
const titre = Playfair_Display({ subsets: ["latin"], variable: "--police-titre", display: "swap", weight: ["600", "700"] });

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
