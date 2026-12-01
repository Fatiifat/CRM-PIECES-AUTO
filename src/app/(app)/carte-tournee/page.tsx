import Link from "next/link";
import { MapPinOff, Truck } from "lucide-react";
import { CarteTournee } from "@/components/CarteTournee";
import { PageHeader, StatusBadge, Vide } from "@/components/ui";
import { BOUTIQUE } from "@/config/boutique";
import { db } from "@/lib/db";
import { formatDate, versInputDate } from "@/lib/format";
import { bornesJour, tournee } from "@/services/commandes";
import { exigerUtilisateur } from "@/lib/auth";

export default async function PageCarteTournee({ searchParams }: { searchParams: Promise<{ livreur?: string; date?: string }> }) {
  await exigerUtilisateur();
  const sp = await searchParams;
  const jour = sp.date ? new Date(`${sp.date}T12:00:00`) : new Date();
  const { debut, fin } = bornesJour(jour);
  const avecTournee = await db.commande.findMany({
    where: { dateLivraisonPrevue: { gte: debut, lte: fin }, livreur: { not: null } },
    select: { livreur: true },
    distinct: ["livreur"],
  });
  const noms = avecTournee.map((x) => x.livreur!).sort();
  const livreur = sp.livreur ?? noms[0];
  const arrets = livreur ? await tournee(livreur, jour) : [];
  const localises = arrets.filter((a) => a.latitude != null && a.longitude != null);
  const nonLocalises = arrets.filter((a) => a.latitude == null || a.longitude == null);

  return (
    <div>
      <PageHeader titre="Carte de tournée" description={livreur ? `${livreur} — ${formatDate(jour)} · ${arrets.length} arrêt(s)` : formatDate(jour)}>
        <form className="flex flex-wrap gap-2">
          <select name="livreur" defaultValue={livreur} className="input w-auto">
            {noms.length === 0 && <option value="">Aucune tournée</option>}
            {noms.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <input type="date" name="date" defaultValue={versInputDate(jour)} className="input w-auto" />
          <button className="btn-secondaire">Afficher</button>
        </form>
      </PageHeader>

      {arrets.length === 0 ? (
        <div className="carte">
          <Vide>Aucune tournée planifiée ce jour-là. Planifiez les livraisons depuis « À livrer ».</Vide>
        </div>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <CarteTournee
            depart={{ lat: BOUTIQUE.latitude, lng: BOUTIQUE.longitude, titre: BOUTIQUE.nom }}
            points={localises.map((a) => ({
              ordre: a.ordreTournee ?? 0,
              lat: a.latitude!,
              lng: a.longitude!,
              titre: a.client.nom,
              detail: a.adresseLivraison ?? "",
              statut: a.statut,
            }))}
          />
          <section className="carte p-0">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2>Ordre de passage</h2>
              <Link href={`/livraison?livreur=${encodeURIComponent(livreur!)}&date=${versInputDate(jour)}`} className="btn-secondaire h-8 px-3 text-xs">
                <Truck className="h-3.5 w-3.5" /> Vue livreur
              </Link>
            </div>
            <ol className="divide-y divide-slate-100">
              {arrets.map((a) => (
                <li key={a.id} className="flex items-start gap-3 px-5 py-3">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-white">{a.ordreTournee}</span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/commandes/${a.id}`} className="lien text-sm">
                      {a.client.nom}
                    </Link>
                    <p className="flex items-start gap-1 text-xs text-slate-500">
                      {a.latitude == null && <MapPinOff className="h-3.5 w-3.5 shrink-0 text-accent" />}
                      {a.adresseLivraison}
                    </p>
                    <div className="mt-1">
                      <StatusBadge famille="commande" statut={a.statut} />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            {nonLocalises.length > 0 && (
              <p className="border-t border-slate-100 px-5 py-3 text-xs text-orange-800">
                {nonLocalises.length} adresse(s) non localisée(s), absente(s) de la carte : ouvrez la commande et cliquez sur « Localiser l'adresse ».
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
