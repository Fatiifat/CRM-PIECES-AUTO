import Link from "next/link";
import { CheckCircle2, Map, Navigation as Itineraire, Phone } from "lucide-react";
import { statutCommandeAction } from "@/app/actions/commandes";
import { Messages, PageHeader, StatusBadge, Vide } from "@/components/ui";
import { exigerUtilisateur } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateHeure, versInputDate } from "@/lib/format";
import { bornesJour, livreursDisponibles, tournee } from "@/services/commandes";

const MOTIFS_ECHEC = ["Client absent", "Adresse introuvable", "Refus du colis", "Accès impossible", "Autre"];

// Vue terrain du livreur (pensée pour le téléphone) : ses arrêts du jour, dans l'ordre.
export default async function Livraison({
  searchParams,
}: {
  searchParams: Promise<{ livreur?: string; date?: string; erreur?: string; ok?: string }>;
}) {
  const sp = await searchParams;
  const u = await exigerUtilisateur();
  const jour = sp.date ? new Date(`${sp.date}T12:00:00`) : new Date();
  const { debut, fin } = bornesJour(jour);

  // Par défaut : moi si j'ai une tournée, sinon le premier livreur qui en a une
  const avecTournee = await db.commande.findMany({
    where: { dateLivraisonPrevue: { gte: debut, lte: fin }, livreur: { not: null } },
    select: { livreur: true },
    distinct: ["livreur"],
  });
  const noms = avecTournee.map((x) => x.livreur!);
  const livreur = sp.livreur ?? (noms.includes(u.nom) ? u.nom : noms[0] ?? u.nom);
  const [arrets, livreurs] = await Promise.all([tournee(livreur, jour), livreursDisponibles()]);
  const restants = arrets.filter((a) => a.statut === "EN_LIVRAISON").length;
  const ici = `/livraison?livreur=${encodeURIComponent(livreur)}&date=${versInputDate(jour)}`;

  return (
    <div className="max-w-3xl">
      <PageHeader titre="Livraison" description={`Tournée de ${livreur} — ${formatDate(jour)} · ${restants} arrêt(s) restant(s) sur ${arrets.length}`}>
        <Link href={`/carte-tournee?livreur=${encodeURIComponent(livreur)}&date=${versInputDate(jour)}`} className="btn-secondaire">
          <Map className="h-4 w-4" /> Carte
        </Link>
      </PageHeader>
      <form className="mb-5 flex flex-wrap gap-2">
        <select name="livreur" defaultValue={livreur} className="input w-auto">
          {[...new Set([...livreurs, ...noms])].map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
        <input type="date" name="date" defaultValue={versInputDate(jour)} className="input w-auto" />
        <button className="btn-secondaire">Afficher</button>
      </form>
      <Messages erreur={sp.erreur} ok={sp.ok} />

      {arrets.length === 0 ? (
        <div className="carte">
          <Vide>Aucune livraison prévue pour cette tournée.</Vide>
        </div>
      ) : (
        <ol className="space-y-3">
          {arrets.map((a) => {
            const fait = a.statut !== "EN_LIVRAISON";
            return (
              <li key={a.id} className={`carte ${fait ? "opacity-70" : ""}`}>
                <div className="flex items-start gap-3">
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${
                      a.statut === "LIVREE" ? "bg-emerald-500 text-white" : a.statut === "ECHEC_LIVRAISON" ? "bg-red-500 text-white" : "bg-accent text-white"
                    }`}
                  >
                    {a.statut === "LIVREE" ? <CheckCircle2 className="h-4 w-4" /> : a.ordreTournee}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{a.client.nom}</p>
                      <StatusBadge famille="commande" statut={a.statut} />
                    </div>
                    <p className="text-sm text-slate-600">{a.adresseLivraison}</p>
                    <p className="text-xs text-slate-500">
                      <Link href={`/commandes/${a.id}`} className="lien font-mono">
                        {a.numero}
                      </Link>{" "}
                      · {a._count.lignes} article(s)
                      {a.dateLivraison && ` · livrée à ${formatDateHeure(a.dateLivraison).split(" ")[1]}`}
                      {a.motifEchec && ` · ${a.motifEchec}`}
                    </p>
                  </div>
                </div>
                {!fait && (
                  <div className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {a.client.telephone && (
                        <a href={`tel:${a.client.telephone}`} className="btn-secondaire">
                          <Phone className="h-4 w-4" /> Appeler
                        </a>
                      )}
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a.adresseLivraison ?? "")}`}
                        target="_blank"
                        className="btn-secondaire"
                      >
                        <Itineraire className="h-4 w-4" /> Itinéraire
                      </a>
                      <form action={statutCommandeAction.bind(null, a.id, "LIVREE")} className="col-span-2 sm:col-span-1">
                        <input type="hidden" name="retour" value={ici} />
                        <button className="btn-succes w-full">Livrée</button>
                      </form>
                    </div>
                    <form action={statutCommandeAction.bind(null, a.id, "ECHEC_LIVRAISON")} className="flex gap-2">
                      <input type="hidden" name="retour" value={ici} />
                      <select name="motif" required defaultValue="" className="input">
                        <option value="" disabled>
                          Motif d'échec…
                        </option>
                        {MOTIFS_ECHEC.map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                      <button className="btn-danger shrink-0">Échec</button>
                    </form>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
