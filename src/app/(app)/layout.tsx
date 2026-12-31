import Link from "next/link";
import { FileText, LogOut, Plus, UserPlus } from "lucide-react";
import { deconnexion } from "@/app/actions/auth";
import { Logo } from "@/components/Logo";
import { MenuMobile } from "@/components/MenuMobile";
import { Navigation, type Compteurs } from "@/components/Navigation";
import { RechercheGlobale } from "@/components/RechercheGlobale";
import { exigerUtilisateur } from "@/lib/auth";
import { db } from "@/lib/db";
import { STATUTS_A_LIVRER } from "@/services/commandes";

/** Compteurs rouges de la barre latérale (éléments en attente). */
async function compteurs(): Promise<Compteurs> {
  const [aLivrer, regularisation, retours, remboursements] = await Promise.all([
    db.commande.count({ where: { modeRemise: "LIVRAISON", statut: { in: STATUTS_A_LIVRER } } }),
    db.facture.count({ where: { statutPaiement: { not: "PAYEE" }, dateEcheance: { lt: new Date() } } }),
    db.retour.count({ where: { statut: "DEMANDE" } }),
    db.remboursement.count({ where: { statut: "A_EFFECTUER" } }),
  ]);
  return { aLivrer, regularisation, retours, remboursements };
}

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const u = await exigerUtilisateur();
  const nb = await compteurs();
  const role = u.role === "ADMIN" ? "Admin · Accès total" : "Vendeur · Comptoir";

  const piedSidebar = (
    <div className="flex items-center gap-3 border-t border-white/10 px-1 pt-4">
      <Link
        href="/utilisateurs"
        title={u.role === "ADMIN" ? "Utilisateurs" : "Mon compte"}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-white"
      >
        {u.nom.trim()[0]?.toUpperCase()}
      </Link>
      <Link href="/utilisateurs" className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-white">{u.nom}</p>
        <p className="truncate text-[11px] text-slate-400">{role}</p>
      </Link>
      <form action={deconnexion}>
        <button className="rounded-md p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white" title="Se déconnecter">
          <LogOut className="h-4 w-4" />
        </button>
      </form>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[272px] shrink-0 flex-col gap-6 bg-nuit px-3 py-5 print:hidden lg:flex">
        <Link href="/" className="px-3">
          <Logo />
        </Link>
        <div className="-mx-1 flex-1 overflow-y-auto px-1">
          <Navigation compteurs={nb} />
        </div>
        {piedSidebar}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center gap-2 border-b border-slate-200/80 bg-white/85 px-4 py-3 backdrop-blur-md print:hidden lg:gap-3 lg:px-8">
          <MenuMobile compteurs={nb} pied={piedSidebar} />
          <RechercheGlobale />
          <div className="flex gap-2 lg:ml-auto">
            <Link href="/clients/nouveau" className="btn-secondaire hidden sm:inline-flex" title="Nouveau client">
              <UserPlus className="h-4 w-4" />
              <span className="hidden xl:inline">Client</span>
            </Link>
            <Link href="/devis/nouveau" className="btn-secondaire hidden sm:inline-flex" title="Nouveau devis">
              <FileText className="h-4 w-4" />
              <span className="hidden xl:inline">Devis</span>
            </Link>
            <Link href="/commandes/nouvelle" className="btn-primaire">
              <Plus className="h-4 w-4" strokeWidth={2.5} />
              <span className="hidden sm:inline">Nouvelle commande</span>
            </Link>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1440px] flex-1 has-[[data-pleine-largeur]]:max-w-none p-4 md:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
