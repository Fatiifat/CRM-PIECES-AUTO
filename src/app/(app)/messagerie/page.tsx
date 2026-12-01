import Link from "next/link";
import { Globe, Mail, Phone } from "lucide-react";
import { Filtres, PageHeader, Vide } from "@/components/ui";
import { db } from "@/lib/db";
import { formatDateHeure } from "@/lib/format";
import { exigerUtilisateur } from "@/lib/auth";

const ICONES_CANAL = { EMAIL: Mail, SITE: Globe, TELEPHONE: Phone } as const;

export default async function Messagerie({ searchParams }: { searchParams: Promise<{ statut?: string }> }) {
  await exigerUtilisateur();
  const { statut } = await searchParams;
  const [messages, nonLus] = await Promise.all([
    db.message.findMany({
      where: statut === "NON_LU" ? { lu: false } : {},
      include: { commande: { select: { numero: true } } },
      orderBy: { date: "desc" },
      take: 200,
    }),
    db.message.count({ where: { lu: false } }),
  ]);

  return (
    <div className="max-w-5xl">
      <PageHeader titre="Messagerie" description={`${nonLus} message(s) non lu(s). Messages reçus par email, formulaire du site ou téléphone.`} />
      {/* TODO : brancher la réception automatique (boîte mail / formulaire du site). Pour l'instant, messages de démonstration. */}
      <Filtres base="/messagerie" actif={statut} options={[{ valeur: "NON_LU", label: "Non lus", nb: nonLus }]} />
      <div className="carte p-0">
        {messages.length === 0 ? (
          <Vide>Aucun message.</Vide>
        ) : (
          <ul className="divide-y divide-slate-100">
            {messages.map((m) => {
              const Icone = ICONES_CANAL[m.canal as keyof typeof ICONES_CANAL] ?? Mail;
              return (
                <li key={m.id}>
                  <Link href={`/messagerie/${m.id}`} className={`flex items-start gap-3 px-5 py-3.5 hover:bg-slate-50 ${m.lu ? "" : "bg-orange-50/40"}`}>
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${m.lu ? "bg-transparent" : "bg-red-500"}`} />
                    <Icone className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className={`truncate text-sm ${m.lu ? "text-slate-700" : "font-semibold"}`}>{m.expediteur}</p>
                        <p className="shrink-0 text-xs text-slate-500">{formatDateHeure(m.date)}</p>
                      </div>
                      <p className={`truncate text-sm ${m.lu ? "text-slate-600" : "font-medium text-marine-950"}`}>
                        {m.sujet}
                        {m.commande && <span className="ml-2 font-mono text-xs text-slate-400">{m.commande.numero}</span>}
                      </p>
                      <p className="truncate text-xs text-slate-500">{m.contenu}</p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
