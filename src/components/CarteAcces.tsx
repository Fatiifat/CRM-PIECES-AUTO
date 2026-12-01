import { Logo } from "./Logo";

/** Écran centré, hors menu : premier démarrage et changement de mot de passe imposé. */
export function CarteAcces({ titre, aide, children }: { titre: string; aide: string; children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-fond p-6">
      <div className="w-full max-w-sm space-y-5">
        <div className="rounded-xl bg-marine-950 p-4">
          <Logo />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{titre}</h1>
          <p className="mt-1 text-sm text-slate-500">{aide}</p>
        </div>
        {children}
      </div>
    </main>
  );
}
