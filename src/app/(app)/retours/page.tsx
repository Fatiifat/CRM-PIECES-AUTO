import { DataTable, Filtres, Messages, PageHeader, StatusBadge } from "@/components/ui";
import { STATUTS } from "@/config/statuts";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { exigerUtilisateur } from "@/lib/auth";

export default async function Retours({ searchParams }: { searchParams: Promise<{ statut?: string; ok?: string }> }) {
  await exigerUtilisateur();
  const { statut, ok } = await searchParams;
  const retours = await db.retour.findMany({
    where: statut ? { statut } : {},
    include: { client: true, commande: { select: { numero: true } }, facture: { select: { numero: true } }, lignes: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  type Ligne = (typeof retours)[number];

  return (
    <div>
      <PageHeader titre="Retours" description="Pour créer un retour, ouvrez la commande ou la facture concernée puis cliquez sur « Retour »." />
      <Messages ok={ok} />
      <Filtres base="/retours" actif={statut} options={Object.entries(STATUTS.retour).map(([v, d]) => ({ valeur: v, label: d.libelle }))} />
      <DataTable<Ligne>
        lignes={retours}
        lien={(r) => `/retours/${r.id}`}
        vide="Aucun retour."
        colonnes={[
          { titre: "N°", rendu: (r) => <span className="font-mono text-[13px] font-semibold">{r.numero}</span> },
          { titre: "Date", rendu: (r) => formatDate(r.createdAt) },
          { titre: "Client", rendu: (r) => r.client.nom },
          { titre: "Origine", rendu: (r) => <span className="font-mono text-xs">{r.commande?.numero ?? r.facture?.numero}</span> },
          { titre: "Pièces", className: "text-right", rendu: (r) => r.lignes.reduce((s, l) => s + l.quantite, 0) },
          { titre: "Motif", className: "max-w-xs", rendu: (r) => <span className="line-clamp-1">{r.motif}</span> },
          { titre: "Statut", rendu: (r) => <StatusBadge famille="retour" statut={r.statut} /> },
        ]}
      />
    </div>
  );
}
