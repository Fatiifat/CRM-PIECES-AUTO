// Chiffres du tableau de bord (KPI). Les journées et les mois sont ceux de l'heure de Paris,
// même si le serveur tourne à l'heure universelle (cas d'un serveur en ligne).
import { db } from "@/lib/db";

const FUSEAU = "Europe/Paris";

/** Décalage de Paris par rapport à l'heure universelle, en minutes (60 en hiver, 120 en été). */
function decalageParis(d: Date): number {
  const nom = new Intl.DateTimeFormat("en-US", { timeZone: FUSEAU, timeZoneName: "shortOffset" })
    .formatToParts(d)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = nom?.match(/GMT([+-])(\d+)(?::(\d+))?/);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
}

/** Minuit (heure de Paris) du jour de `d`, ou du 1er du mois si `mois`. */
export function minuitParis(d: Date, mois = false): Date {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  const utc = Date.UTC(Number(p.year), Number(p.month) - 1, mois ? 1 : Number(p.day));
  return new Date(utc - decalageParis(new Date(utc)) * 60_000);
}

export type ChiffresDuJour = {
  factures: { nombre: number; totalTTC: number };
  encaisse: { total: number; parMode: { mode: string; montant: number }[] };
  commandes: { nombre: number; totalTTC: number };
  devis: { nombre: number; totalTTC: number };
};

/** Ce qui s'est passé aujourd'hui : factures émises, encaissements (par mode), commandes et devis créés. */
export async function chiffresDuJour(maintenant = new Date()): Promise<ChiffresDuJour> {
  const depuis = { gte: minuitParis(maintenant) };
  const [factures, encaissements, commandes, devis] = await Promise.all([
    db.facture.aggregate({ where: { dateEmission: depuis }, _count: true, _sum: { totalTTC: true } }),
    db.mouvementCaisse.groupBy({ by: ["mode"], where: { type: "ENCAISSEMENT", date: depuis }, _sum: { montant: true } }),
    db.commande.aggregate({ where: { createdAt: depuis, statut: { not: "ANNULEE" } }, _count: true, _sum: { totalTTC: true } }),
    db.devis.aggregate({ where: { createdAt: depuis }, _count: true, _sum: { totalTTC: true } }),
  ]);
  const parMode = encaissements
    .map((e) => ({ mode: e.mode, montant: e._sum.montant ?? 0 }))
    .filter((e) => e.montant > 0)
    .sort((a, b) => b.montant - a.montant);
  return {
    factures: { nombre: factures._count, totalTTC: factures._sum.totalTTC ?? 0 },
    encaisse: { total: parMode.reduce((s, e) => s + e.montant, 0), parMode },
    commandes: { nombre: commandes._count, totalTTC: commandes._sum.totalTTC ?? 0 },
    devis: { nombre: devis._count, totalTTC: devis._sum.totalTTC ?? 0 },
  };
}
