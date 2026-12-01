import Link from "next/link";
import { notFound } from "next/navigation";
import { Reply } from "lucide-react";
import { marquerMessageAction } from "@/app/actions/apres-vente";
import { PageHeader, StatusBadge } from "@/components/ui";
import { db } from "@/lib/db";
import { formatDateHeure } from "@/lib/format";
import { exigerUtilisateur } from "@/lib/auth";

const CANAUX: Record<string, string> = { EMAIL: "Email", SITE: "Formulaire du site", TELEPHONE: "Téléphone" };

export default async function DetailMessage({ params }: { params: Promise<{ id: string }> }) {
  await exigerUtilisateur();
  const { id } = await params;
  const m = await db.message.findUnique({
    where: { id },
    include: { client: true, commande: { select: { id: true, numero: true, statut: true } } },
  });
  if (!m) notFound();
  if (!m.lu) await db.message.update({ where: { id }, data: { lu: true } }); // ouvert = lu

  return (
    <div className="max-w-3xl">
      <PageHeader retour={{ href: "/messagerie" }} titre={m.sujet} description={`${CANAUX[m.canal] ?? m.canal} · reçu le ${formatDateHeure(m.date)}`}>
        <form action={marquerMessageAction.bind(null, m.id, false)}>
          <button className="btn-secondaire">Marquer non lu</button>
        </form>
        {m.email && (
          <a href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.sujet}`)}`} className="btn-primaire">
            <Reply className="h-4 w-4" /> Répondre
          </a>
        )}
      </PageHeader>
      <article className="carte space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <p className="font-medium">{m.expediteur}</p>
            {m.email && <p className="text-sm text-slate-500">{m.email}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {m.client && (
              <Link href={`/clients/${m.client.id}`} className="lien">
                Fiche client
              </Link>
            )}
            {m.commande && (
              <>
                <Link href={`/commandes/${m.commande.id}`} className="lien font-mono">
                  {m.commande.numero}
                </Link>
                <StatusBadge famille="commande" statut={m.commande.statut} />
              </>
            )}
          </div>
        </div>
        <p className="whitespace-pre-line text-sm leading-relaxed">{m.contenu}</p>
      </article>
    </div>
  );
}
