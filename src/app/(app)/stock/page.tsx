import Link from "next/link";
import { OngletsStock } from "@/components/OngletsStock";
import { Boxes, Coins, History, Package, PackageX, TriangleAlert } from "lucide-react";
import { BadgeStock, EnTete, Indicateur, TitreCarte, Vide } from "@/components/ui";
import { db } from "@/lib/db";
import { formatDateHeure } from "@/lib/format";
import { formatEuros } from "@/lib/montants";
import { rechercherProduits } from "@/services/produits";
import { LIBELLES_MOUVEMENT, resumeStock } from "@/services/stock";
import { exigerUtilisateur } from "@/lib/auth";

export default async function VueStock() {
  await exigerUtilisateur();
  const [resume, alertes, derniers] = await Promise.all([
    resumeStock(),
    rechercherProduits("", { alerte: true, limite: 50 }),
    db.mouvementStock.findMany({ include: { produit: true }, orderBy: { date: "desc" }, take: 10 }),
  ]);

  return (
    <div>
      <EnTete titre="Stock magasin" description="Suivi des pièces en magasin : quantités, alertes et mouvements." />
      <OngletsStock actif="/stock" />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Indicateur titre="Produits référencés" valeur={resume.nbProduits} icone={Boxes} href="/produits" />
        <Indicateur titre="Pièces en magasin" valeur={resume.nbPieces} icone={Package} />
        <Indicateur titre="Valeur du stock" valeur={formatEuros(resume.valeurAchatHT)} detail="au prix d'achat HT" icone={Coins} />
        <Indicateur
          titre="En alerte"
          valeur={resume.nbAlertes}
          detail={`dont ${resume.nbRuptures} en rupture`}
          icone={TriangleAlert}
          href="/produits?alerte=1"
          accent={resume.nbAlertes > 0}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="carte overflow-x-auto">
          <TitreCarte titre="À réapprovisionner" icone={PackageX} lien="/produits?alerte=1" compteur={alertes.length} />
          {alertes.length === 0 ? (
            <Vide>Aucun produit sous le seuil d'alerte.</Vide>
          ) : (
            <table className="tableau">
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Désignation</th>
                  <th>Empl.</th>
                  <th className="text-right">Stock / seuil</th>
                </tr>
              </thead>
              <tbody>
                {alertes.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/produits/${p.id}`} className="lien font-mono">
                        {p.reference}
                      </Link>
                    </td>
                    <td>{p.designation}</td>
                    <td className="font-mono">{p.emplacement}</td>
                    <td className="text-right">
                      <BadgeStock stock={p.stock} seuil={p.seuilAlerte} /> / {p.seuilAlerte}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="carte overflow-x-auto">
          <TitreCarte titre="Derniers mouvements" icone={History} lien="/stock/mouvements" libelleLien="Journal complet" />
          {derniers.length === 0 ? (
            <Vide>Aucun mouvement.</Vide>
          ) : (
            <table className="tableau">
              <tbody>
                {derniers.map((m) => (
                  <tr key={m.id}>
                    <td className="text-xs">{formatDateHeure(m.date)}</td>
                    <td className="font-mono">{m.produit.reference}</td>
                    <td className="text-xs">{LIBELLES_MOUVEMENT[m.type]}</td>
                    <td className={`text-right font-semibold ${m.quantite > 0 ? "text-emerald-700" : "text-red-700"}`}>
                      {m.quantite > 0 ? `+${m.quantite}` : m.quantite}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
