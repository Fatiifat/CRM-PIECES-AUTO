import { redirect } from "next/navigation";
import { ClipboardList, PackageSearch, ScanLine } from "lucide-react";
import { connexion } from "@/app/actions/auth";
import { Logo } from "@/components/Logo";
import { Messages } from "@/components/ui";
import { BOUTIQUE } from "@/config/boutique";
import { installationRequise } from "@/services/utilisateurs";

export const dynamic = "force-dynamic";

const ATOUTS = [
  { icone: ScanLine, texte: "Scan douchette et caméra au comptoir" },
  { icone: ClipboardList, texte: "Du devis à la facture, chaque étape tracée" },
  { icone: PackageSearch, texte: "Stock magasin suivi pièce par pièce" },
];

export default async function PageConnexion({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  if (await installationRequise()) redirect("/installation");
  const { erreur } = await searchParams;
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-marine-950 p-12 lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-40 -top-40 h-[28rem] w-[28rem] rounded-full bg-orange-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-48 -left-24 h-[26rem] w-[26rem] rounded-full bg-marine-500/30 blur-3xl" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage: "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
        <div className="relative">
          <Logo sousTitre="CRM & stock magasin" />
        </div>
        <div className="relative max-w-md">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight text-white">
            Le comptoir, <span className="text-orange-400">sans friction.</span>
          </h1>
          <p className="mt-4 text-marine-200">Clients, devis, factures et stock réunis dans un seul outil, pensé pour aller vite.</p>
          <ul className="mt-8 space-y-4">
            {ATOUTS.map(({ icone: Icone, texte }) => (
              <li key={texte} className="flex items-center gap-3 text-sm text-marine-100">
                <span className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 bg-white/5 text-orange-400">
                  <Icone className="h-[18px] w-[18px]" />
                </span>
                {texte}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-marine-400">
          {BOUTIQUE.nom} · {BOUTIQUE.ville}
        </p>
      </section>

      <section className="flex items-center justify-center bg-fond p-6">
        <form action={connexion} className="w-full max-w-sm space-y-5">
          <div className="mb-8 rounded-xl bg-marine-950 p-4 lg:hidden">
            <Logo />
          </div>
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Connexion</h2>
            <p className="mt-1 text-sm text-slate-500">Identifiez-vous pour accéder au CRM.</p>
          </div>
          <Messages erreur={erreur} />
          <label className="block">
            <span className="label">Email</span>
            <input name="email" type="email" required autoFocus autoComplete="username" className="input" placeholder="vous@boutique.fr" />
          </label>
          <label className="block">
            <span className="label">Mot de passe</span>
            <input name="motDePasse" type="password" required autoComplete="current-password" className="input" />
          </label>
          <button className="btn-primaire h-11 w-full">Se connecter</button>
        </form>
      </section>
    </main>
  );
}
