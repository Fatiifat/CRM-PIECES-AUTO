import { notFound } from "next/navigation";
import { Check, Wrench } from "lucide-react";
import { BOUTIQUE } from "@/config/boutique";
import { libelleStatut } from "@/config/statuts";
import { formatDate, formatDateHeure } from "@/lib/format";
import { commandeParJeton } from "@/services/commandes";

export const metadata = { title: "Suivi de commande", robots: { index: false } };

// Page publique (sans connexion), ouverte en scannant le QR code du bon de commande.
// Le jeton est aléatoire : on ne peut pas deviner les commandes des autres clients. Aucun prix affiché.
export default async function SuiviCommande({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const c = await commandeParJeton(jeton);
  if (!c) notFound();

  const livraison = c.modeRemise === "LIVRAISON";
  const etapes = [
    { titre: "Commande enregistrée", date: c.createdAt, fait: true },
    { titre: "En préparation", date: c.dateEnvoiPreparation, fait: !!c.dateEnvoiPreparation },
    // Étape affichée seulement pour une pièce à faire venir : arrivée, ou attendue à une date prévue
    ...(c.dateArriveePiece
      ? [{ titre: "Pièce arrivée en magasin", date: c.dateArriveePiece, fait: true, jourSeul: true }]
      : c.dateArriveePrevue
        ? [{ titre: "Pièce attendue en magasin", date: null, fait: false, prevue: c.dateArriveePrevue }]
        : []),
    {
      titre: livraison ? "En livraison" : "Prête au comptoir",
      date: null,
      fait: ["PRETE", "EN_LIVRAISON", "LIVREE", "RETIREE", "ECHEC_LIVRAISON"].includes(c.statut),
    },
    {
      titre: livraison ? "Livrée" : "Remise en main propre",
      date: c.dateLivraison,
      fait: !!c.dateLivraison,
      prevue: c.dateLivraison ? null : c.dateLivraisonPrevue,
    },
  ];

  return (
    <main className="min-h-screen bg-fond px-4 py-8">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex items-center gap-3 rounded-xl bg-nuit px-5 py-4 text-white">
          <div className="grid h-10 w-10 place-items-center rounded-lg bg-accent">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <p className="font-semibold">{BOUTIQUE.nom}</p>
            <p className="text-xs text-slate-300">
              {BOUTIQUE.telephone} · {BOUTIQUE.ville}
            </p>
          </div>
        </div>

        <div className="carte">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Suivi de commande</p>
          <h1 className="mt-1 font-mono text-xl">{c.numero}</h1>
          <p className="mt-1 text-sm text-slate-500">
            Statut actuel : <strong className="text-marine-950">{libelleStatut("commande", c.statut)}</strong>
          </p>

          {c.statut === "ANNULEE" ? (
            <p className="mt-4 rounded-lg bg-slate-100 p-3 text-sm">Cette commande a été annulée. Contactez-nous pour plus d'informations.</p>
          ) : (
            <ol className="mt-5 space-y-4">
              {etapes.map((e) => (
                <li key={e.titre} className="flex items-start gap-3">
                  <span
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${e.fait ? "bg-accent text-white" : "border-2 border-slate-200 bg-white"}`}
                  >
                    {e.fait && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  </span>
                  <div>
                    <p className={`text-sm font-medium ${e.fait ? "" : "text-slate-400"}`}>{e.titre}</p>
                    {e.fait && e.date && <p className="text-xs text-slate-500">{"jourSeul" in e ? formatDate(e.date) : formatDateHeure(e.date)}</p>}
                    {"prevue" in e && e.prevue && <p className="text-xs font-medium text-accent">Prévue le {formatDate(e.prevue)}</p>}
                  </div>
                </li>
              ))}
            </ol>
          )}
          {c.statut === "ECHEC_LIVRAISON" && (
            <p className="mt-4 rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-900">
              La livraison n'a pas pu avoir lieu. Nous vous recontactons pour une nouvelle date.
            </p>
          )}
        </div>

        <div className="carte">
          <h2 className="mb-3">Articles ({c.lignes.length})</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {c.lignes.map((l, i) => (
              <li key={i} className="flex justify-between gap-3 py-2">
                <span>{l.designation}</span>
                <span className="shrink-0 tabular-nums">× {l.quantite}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-center text-xs text-slate-400">Commande du {formatDate(c.createdAt)}</p>
      </div>
    </main>
  );
}
