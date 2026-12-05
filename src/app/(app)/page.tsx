import Link from "next/link";
import { AlarmClock, BellRing, FileCheck2, FileText, PackageX, Receipt, ShoppingBasket, ShoppingCart, Truck, Wallet } from "lucide-react";
import { db } from "@/lib/db";
import { exigerUtilisateur } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { formatEuros, resteAPayer } from "@/lib/montants";
import { BadgeStock, Indicateur, Messages, StatusBadge, TitreCarte, Vide } from "@/components/ui";
import { STATUTS } from "@/config/statuts";
import { expirerDevisPerimes, relancesAFaire, STATUTS_OUVERTS } from "@/services/devis";
import { AVEC_SOLDE } from "@/services/factures";
import { rechercherProduits } from "@/services/produits";
import { chiffresDuJour, minuitParis } from "@/services/kpi";

export default async function TableauDeBord({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const { erreur } = await searchParams;
  const u = await exigerUtilisateur();
  await expirerDevisPerimes();

  const maintenant = new Date();
  const debutMois = minuitParis(maintenant, true);
  const [jour, relances, alertes, aFacturer, impayees, nbOuverts, facturesMois] = await Promise.all([
    chiffresDuJour(maintenant),
    relancesAFaire(),
    rechercherProduits("", { alerte: true, tri: "stock", limite: 8 }),
    db.devis.findMany({ where: { statut: "ACCEPTE" }, include: { client: true }, orderBy: { updatedAt: "asc" } }),
    db.facture.findMany({ where: { statutPaiement: { not: "PAYEE" } }, include: AVEC_SOLDE, orderBy: { dateEcheance: "asc" } }),
    db.devis.count({ where: { statut: { in: STATUTS_OUVERTS } } }),
    db.facture.findMany({ where: { dateEmission: { gte: debutMois } }, select: { totalTTC: true } }),
  ]);
  const [commandesMois, livraisonsMois, parSource, parStatut] = await Promise.all([
    db.commande.findMany({ where: { createdAt: { gte: debutMois }, statut: { not: "ANNULEE" } }, select: { totalTTC: true } }),
    db.commande.groupBy({ by: ["statut"], where: { modeRemise: "LIVRAISON", dateLivraisonPrevue: { gte: debutMois } }, _count: true }),
    db.commande.groupBy({ by: ["source"], where: { createdAt: { gte: debutMois } }, _count: true, _sum: { totalTTC: true } }),
    db.commande.groupBy({ by: ["statut"], _count: true }),
  ]);
  const caCommandes = commandesMois.reduce((s, c) => s + c.totalTTC, 0);
  const panierMoyen = commandesMois.length ? Math.round(caCommandes / commandesMois.length) : 0;
  const nbLivr = Object.fromEntries(livraisonsMois.map((x) => [x.statut, x._count]));
  const livraisonsTerminees = (nbLivr.LIVREE ?? 0) + (nbLivr.ECHEC_LIVRAISON ?? 0);
  const tauxReussite = livraisonsTerminees ? Math.round(((nbLivr.LIVREE ?? 0) / livraisonsTerminees) * 100) : null;
  const totalSource = parSource.reduce((s, x) => s + x._count, 0);
  const resteDu = impayees.reduce((s, f) => s + resteAPayer(f), 0);
  const caMois = facturesMois.reduce((s, f) => s + f.totalTTC, 0);
  const enRetard = impayees.filter((f) => f.dateEcheance < maintenant).length;

  const heure = Number(maintenant.toLocaleString("fr-FR", { hour: "numeric", hour12: false, timeZone: "Europe/Paris" }));
  const salutation = heure < 18 ? "Bonjour" : "Bonsoir";
  const date = maintenant.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-accent first-letter:uppercase">{date}</p>
        <h1 className="mt-1 text-[28px]">KPI Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">
          {salutation}, {u.nom.split(" ")[0]}. Les chiffres du jour, du mois et ce qui demande votre attention.
        </p>
      </div>
      <Messages erreur={erreur} />

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Aujourd'hui</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Indicateur
            titre="Facturé aujourd'hui"
            valeur={formatEuros(jour.factures.totalTTC)}
            detail={`${jour.factures.nombre} facture(s) TTC`}
            icone={Receipt}
            href="/factures"
          />
          <Indicateur
            titre="Encaissé aujourd'hui"
            valeur={formatEuros(jour.encaisse.total)}
            detail={jour.encaisse.parMode.length ? jour.encaisse.parMode.map((e) => `${e.mode} ${formatEuros(e.montant)}`).join(" · ") : "Aucun paiement enregistré"}
            icone={Wallet}
            href="/caisse"
          />
          <Indicateur
            titre="Commandes du jour"
            valeur={jour.commandes.nombre}
            detail={formatEuros(jour.commandes.totalTTC) + " TTC"}
            icone={ShoppingCart}
            href="/commandes"
          />
          <Indicateur titre="Devis du jour" valeur={jour.devis.nombre} detail={formatEuros(jour.devis.totalTTC) + " TTC"} icone={FileText} href="/devis" />
        </div>
      </section>

      <h2 className="-mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Ce mois-ci</h2>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Indicateur titre="Commandes du mois" valeur={commandesMois.length} detail={formatEuros(caCommandes) + " TTC"} icone={ShoppingCart} href="/commandes" />
        <Indicateur titre="Panier moyen" valeur={formatEuros(panierMoyen)} detail="TTC, hors annulées" icone={ShoppingBasket} />
        <Indicateur
          titre="Livraisons réussies"
          valeur={tauxReussite === null ? "—" : `${tauxReussite} %`}
          detail={`${nbLivr.LIVREE ?? 0} livrée(s), ${nbLivr.ECHEC_LIVRAISON ?? 0} échec(s) ce mois`}
          icone={Truck}
          href="/livraisons"
          accent={(nbLivr.ECHEC_LIVRAISON ?? 0) > 0}
        />
        <Indicateur titre="Facturé ce mois-ci" valeur={formatEuros(caMois)} detail={`${facturesMois.length} facture(s) TTC`} icone={Receipt} href="/factures" />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="carte overflow-x-auto">
          <TitreCarte titre="Commandes du mois par source" icone={ShoppingCart} />
          {parSource.length === 0 ? (
            <Vide>Aucune commande ce mois-ci.</Vide>
          ) : (
            <table className="tableau">
              <thead>
                <tr>
                  <th>Source</th>
                  <th className="text-right">Commandes</th>
                  <th className="text-right">Part</th>
                  <th className="text-right">Montant TTC</th>
                </tr>
              </thead>
              <tbody>
                {parSource.map((x) => (
                  <tr key={x.source}>
                    <td>
                      <StatusBadge famille="source" statut={x.source} />
                    </td>
                    <td className="text-right tabular-nums">{x._count}</td>
                    <td className="text-right tabular-nums">{Math.round((x._count / totalSource) * 100)} %</td>
                    <td className="text-right tabular-nums">{formatEuros(x._sum.totalTTC ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="carte">
          <TitreCarte titre="Commandes par statut" icone={FileText} lien="/commandes" />
          <div className="flex flex-wrap gap-2">
            {Object.keys(STATUTS.commande).map((st) => {
              const n = parStatut.find((x) => x.statut === st)?._count ?? 0;
              return (
                <Link key={st} href={`/commandes?statut=${st}`} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 hover:border-slate-300">
                  <StatusBadge famille="commande" statut={st} />
                  <span className="text-lg font-semibold tabular-nums">{n}</span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Indicateur
          titre="Relances à faire"
          valeur={relances.length}
          detail={`${nbOuverts} devis ouvert(s)`}
          icone={BellRing}
          href="/devis?relance=1"
          accent={relances.length > 0}
        />
        <Indicateur
          titre="À facturer"
          valeur={aFacturer.length}
          detail={aFacturer.length ? formatEuros(aFacturer.reduce((s, d) => s + d.totalTTC, 0)) + " TTC" : "Aucun devis accepté en attente"}
          icone={FileCheck2}
          href="/devis?statut=ACCEPTE"
          accent={aFacturer.length > 0}
        />
        <Indicateur
          titre="Reste à encaisser"
          valeur={formatEuros(resteDu)}
          detail={enRetard ? `${enRetard} facture(s) en retard` : `${impayees.length} facture(s) non soldée(s)`}
          icone={Wallet}
          href="/factures?paiement=NON_PAYEE"
          accent={enRetard > 0}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="carte">
          <TitreCarte titre="Relances du jour" icone={AlarmClock} lien="/devis?relance=1" compteur={relances.length} />
          {relances.length === 0 ? (
            <Vide>Aucune relance prévue aujourd'hui.</Vide>
          ) : (
            <ul className="divide-y divide-slate-100">
              {relances.map((d) => (
                <li key={d.id}>
                  <Link href={`/devis/${d.id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-slate-50">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{d.client.nom}</span>
                      <span className="block text-xs text-slate-500">
                        {d.numero} · {d.client.telephone ?? "pas de téléphone"}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-medium text-red-600">{formatDate(d.dateRelance)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="carte">
          <TitreCarte titre="Devis acceptés à facturer" icone={FileText} lien="/devis?statut=ACCEPTE" compteur={aFacturer.length} />
          {aFacturer.length === 0 ? (
            <Vide>Rien à facturer pour le moment.</Vide>
          ) : (
            <ul className="divide-y divide-slate-100">
              {aFacturer.map((d) => (
                <li key={d.id}>
                  <Link href={`/devis/${d.id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-slate-50">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{d.client.nom}</span>
                      <span className="block text-xs text-slate-500">{d.numero}</span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{formatEuros(d.totalTTC)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="carte">
          <TitreCarte titre="Stock à réapprovisionner" icone={PackageX} lien="/produits?alerte=1" compteur={alertes.length} />
          {alertes.length === 0 ? (
            <Vide>Aucun produit sous le seuil d'alerte.</Vide>
          ) : (
            <ul className="divide-y divide-slate-100">
              {alertes.map((p) => (
                <li key={p.id}>
                  <Link href={`/produits/${p.id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-slate-50">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{p.designation}</span>
                      <span className="block font-mono text-xs text-slate-500">
                        {p.reference}
                        {p.emplacement && ` · ${p.emplacement}`}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 text-xs text-slate-500">
                      <BadgeStock stock={p.stock} seuil={p.seuilAlerte} /> / {p.seuilAlerte}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="carte">
          <TitreCarte titre="Factures non soldées" icone={Wallet} lien="/factures" compteur={impayees.length} />
          {impayees.length === 0 ? (
            <Vide>Tout est encaissé.</Vide>
          ) : (
            <ul className="divide-y divide-slate-100">
              {impayees.slice(0, 8).map((f) => {
                const retard = f.dateEcheance < maintenant;
                return (
                  <li key={f.id}>
                    <Link href={`/factures/${f.id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-slate-50">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{f.clientNom}</span>
                        <span className={`block text-xs ${retard ? "font-medium text-red-600" : "text-slate-500"}`}>
                          {f.numero} · {retard ? "en retard depuis le" : "échéance"} {formatDate(f.dateEcheance)}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums">{formatEuros(resteAPayer(f))}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

