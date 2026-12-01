import type { Config } from "tailwindcss";

// Charte : bleu marine foncé (structure, texte) + orange (actions, accents)
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--police-texte)", "system-ui", "sans-serif"],
        mono: ["var(--police-mono)", "ui-monospace", "monospace"],
        serif: ["var(--police-titre)", "Georgia", "Cambria", "serif"], // titres des documents imprimables
      },
      colors: {
        fond: "#f4f6fa",
        // Design tokens de la maquette de référence
        nuit: { DEFAULT: "#1B2A4A", clair: "#24365c", fonce: "#14203a" }, // barre latérale
        accent: { DEFAULT: "#F0763A", clair: "#fde8dd", fonce: "#d9612a" }, // entrée active, actions
        marine: {
          50: "#eef2f8",
          100: "#d5deee",
          200: "#aebfdc",
          300: "#7d97c2",
          400: "#4f6fa3",
          500: "#2f4f86",
          600: "#213d6e",
          700: "#1a3058",
          800: "#142445",
          900: "#0e1a33",
          950: "#081123",
        },
      },
      boxShadow: {
        carte: "0 1px 2px rgba(8, 17, 35, 0.04), 0 1px 3px rgba(8, 17, 35, 0.06)",
        flottant: "0 12px 32px -8px rgba(8, 17, 35, 0.18), 0 4px 8px -4px rgba(8, 17, 35, 0.08)",
      },
    },
  },
  plugins: [],
} satisfies Config;
