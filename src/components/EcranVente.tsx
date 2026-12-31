"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Copy, MapPin, Plus, RotateCcw, Search, ShoppingCart, Trash2, Truck, X } from "lucide-react";
import { enregistrerCommandeAction } from "@/app/actions/commandes";
import { enregistrerDevisAction } from "@/app/actions/devis";
import { COEFFICIENTS, libelleCoefficient, prixAvecCoefficient } from "@/config/marges";
import { libelles } from "@/config/statuts";
import { calculerTotaux, formatEuros } from "@/lib/montants";
import { aCommander, ajouterAuPanier, blocage, lignesAEnregistrer, prixVente, type LignePanier } from "@/lib/panier";
import type { OffreVente } from "@/services/vente";
import { ChampSuggestions } from "./ChampSuggestions";
import { BoutonScanCamera } from "./ScannerCamera";

const PROVENANCES = libelles("provenance");
const MEMOIRE = "crm-panier-vente"; // le panier survit à un rechargement de la page (onglet en cours uniquement)

export type ClientVente = {
  id: string;
  nom: string;
  telephone: string | null;
  pro: boolean;
  adresse: string;
  vehicules: { id: string; libelle: string }[];
};

type Etat = { panier: LignePanier[]; marge: number | null; recherches: string[] };

/** Client → véhicule → pièce → panier → devis ou commande, sans changer d'écran. */
export function EcranVente({ client }: { client: ClientVente | null }) {
  const router = useRouter();
  const [vehiculeId, setVehiculeId] = useState(client?.vehicules[0]?.id ?? "");
  const [q, setQ] = useState("");
  const [offres, setOffres] = useState<OffreVente[]>([]);
  const [total, setTotal] = useState(0);
  const [cherche, setCherche] = useState(false);
  const [cherchee, setCherchee] = useState(""); // recherche dont les résultats sont affichés
  const [{ panier, marge, recherches }, setEtat] = useState<Etat>({ panier: [], marge: null, recherches: [] });
  const [pret, setPret] = useState(false);
  const [marques, setMarques] = useState<string[]>([]);
  const [familles, setFamilles] = useState<string[]>([]);
  const [enMagasin, setEnMagasin] = useState(false);
  const [livraison, setLivraison] = useState(false);
  const [arriveePrevue, setArriveePrevue] = useState("");
  const [erreur, setErreur] = useState("");
  const [copie, setCopie] = useState("");
  const [enCours, demarrer] = useTransition();
  const champ = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const m = JSON.parse(sessionStorage.getItem(MEMOIRE) ?? "null");
      if (Array.isArray(m?.panier)) setEtat({ panier: m.panier, marge: m.marge ?? null, recherches: m.recherches ?? [] });
    } catch {
      /* mémoire illisible : panier vide */
    }
    setPret(true);
  }, []);
  useEffect(() => {
    if (pret) sessionStorage.setItem(MEMOIRE, JSON.stringify({ panier, marge, recherches }));
  }, [pret, panier, marge, recherches]);
  useEffect(() => setVehiculeId(client?.vehicules[0]?.id ?? ""), [client]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setOffres([]);
      setTotal(0);
      setCherchee("");
      setCherche(false);
      return;
    }
    const ctrl = new AbortController();
    setCherche(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/vente?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json();
        setOffres(j.offres);
        setTotal(j.total);
        setCherchee(q.trim());
        setMarques([]);
        setFamilles([]);
        setErreur("");
        setCherche(false);
      } catch {
        if (ctrl.signal.aborted) return; // remplacée par une recherche plus récente
        setErreur("La recherche n'a pas abouti. Réessayez.");
        setCherche(false);
      }
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const retenir = (r: string) => {
    const s = r.trim().toUpperCase();
    if (s.length >= 2) setEtat((e) => ({ ...e, recherches: [s, ...e.recherches.filter((x) => x !== s)].slice(0, 8) }));
  };

  function ajouter(o: OffreVente, provenance: string) {
    const f = o.fournisseurs.find((x) => x.code === provenance) ?? null;
    const m = o.magasin;
    const ligne: LignePanier = {
      cle: `${provenance}:${m?.reference ?? o.reference}`,
      produitId: m?.produitId ?? null,
      reference: m?.reference ?? o.reference,
      refFournisseur: f?.reference ?? null,
      designation: m ? o.designation : (f?.designation ?? o.designation),
      quantite: 1,
      provenance,
      prixAchatHT: m?.prixAchatHT || null,
      coefficient: marge,
      prixVenteFiche: m && m.prixVenteHT > m.prixAchatHT ? m.prixVenteHT : null,
      tarifHT: f?.tarifHT ?? null,
      tauxTva: m?.tauxTva ?? 20,
      disponible: provenance === "STOCK" ? (m?.disponible ?? 0) : null,
    };
    setEtat((e) => ({ ...e, panier: ajouterAuPanier(e.panier, ligne) }));
    retenir(cherchee);
    setErreur("");
  }
  const modifier = (cle: string, c: Partial<LignePanier>) =>
    setEtat((e) => ({ ...e, panier: e.panier.map((l) => (l.cle === cle ? { ...l, ...c } : l)) }));

  function nouvelleVente() {
    if (panier.length && !window.confirm("Vider le panier et passer au client suivant ?")) return;
    setEtat({ panier: [], marge, recherches: [] });
    setQ("");
    setLivraison(false);
    setArriveePrevue("");
    router.push("/vente");
  }

  const aCder = aCommander(panier);
  const bloque = blocage(panier, client?.id ?? null);

  function enregistrer(type: "devis" | "commande") {
    if (bloque || !client) return setErreur(bloque ?? "Choisissez le client.");
    setErreur("");
    const lignes = lignesAEnregistrer(panier);
    const sauvegarde = { panier, marge, recherches };
    demarrer(async () => {
      sessionStorage.setItem(MEMOIRE, JSON.stringify({ panier: [], marge, recherches: [] }));
      const r =
        type === "devis"
          ? await enregistrerDevisAction({ clientId: client.id, vehiculeId: vehiculeId || null, lignes })
          : await enregistrerCommandeAction({
              clientId: client.id,
              vehiculeId: vehiculeId || null,
              source: "MANUELLE",
              modeRemise: livraison && client.pro ? "LIVRAISON" : "RETRAIT",
              adresseLivraison: livraison && client.pro ? client.adresse : undefined,
              arriveePrevue: Object.keys(aCder).length ? arriveePrevue : undefined,
              lignes,
            });
      if (r?.erreur) {
        sessionStorage.setItem(MEMOIRE, JSON.stringify(sauvegarde)); // rien n'est perdu
        setErreur(r.erreur);
      }
    });
  }

  const compter = (cle: (o: OffreVente) => string | null) => {
    const m = new Map<string, number>();
    for (const o of offres) {
      const k = cle(o);
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const parMarque = useMemo(() => compter((o) => o.marque), [offres]); // eslint-disable-line react-hooks/exhaustive-deps
  const parFamille = useMemo(() => compter((o) => o.famille), [offres]); // eslint-disable-line react-hooks/exhaustive-deps
  const nbMagasin = offres.filter((o) => (o.magasin?.disponible ?? 0) > 0).length;
  const visibles = offres.filter(
    (o) =>
      (!marques.length || marques.includes(o.marque)) &&
      (!familles.length || (o.famille !== null && familles.includes(o.famille))) &&
      (!enMagasin || (o.magasin?.disponible ?? 0) > 0),
  );
  const groupes = [...new Set(visibles.map((o) => o.marque))].map((m) => ({ marque: m, offres: visibles.filter((o) => o.marque === m) }));

  const totaux = calculerTotaux(
    panier.map((l) => ({ quantite: l.quantite, prixUnitaireHT: prixVente(l) ?? 0, remisePct: 0, tauxTva: l.tauxTva })),
  );
  const incomplet = panier.some((l) => prixVente(l) === null);

  return (
    <div className="space-y-4">
      {/* 1. Client · 2. Véhicule · 3. Pièce */}
      <div className="carte grid gap-4 p-4 lg:grid-cols-[1fr_1fr_1.6fr_auto] lg:items-start">
        <div>
          <p className="label">1. Client</p>
          {client ? (
            <div className="flex h-10 items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 text-sm">
              <span className="truncate font-medium">{client.nom}</span>
              <Link href="/vente" className="shrink-0 text-xs text-slate-500 hover:text-orange-600">
                changer
              </Link>
            </div>
          ) : (
            <ChampSuggestions type="clients" placeholder="Nom, téléphone, immat…" lien="/vente?clientId={id}" autoFocus />
          )}
          {!client && (
            <Link href="/clients/nouveau?retour=vente" className="lien mt-1 inline-block text-xs">
              + Nouveau client
            </Link>
          )}
        </div>
        <div>
          <label className="label" htmlFor="vente-vehicule">
            2. Véhicule
          </label>
          <select id="vente-vehicule" value={vehiculeId} onChange={(e) => setVehiculeId(e.target.value)} disabled={!client} className="input disabled:bg-slate-50 disabled:text-slate-400">
            <option value="">{client ? "Sans véhicule" : "Choisissez d'abord le client"}</option>
            {client?.vehicules.map((v) => (
              <option key={v.id} value={v.id}>
                {v.libelle}
              </option>
            ))}
          </select>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            retenir(q);
          }}
        >
          <label className="label" htmlFor="vente-piece">
            3. Pièce : référence (TRW, Bosch, Technikit…), code-barres ou nom
          </label>
          <div className="flex gap-1">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                id="vente-piece"
                ref={champ}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="GDB1330, PF0001, plaquette…"
                autoFocus={!!client}
                autoComplete="off"
                className="input px-9"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => {
                    setQ("");
                    champ.current?.focus();
                  }}
                  aria-label="Effacer la recherche"
                  className="absolute right-2 top-2 rounded p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <BoutonScanCamera libelle="" onScan={(code) => setQ(code)} />
          </div>
        </form>
        <button type="button" onClick={nouvelleVente} className="btn-secondaire lg:mt-[22px]">
          <RotateCcw className="h-4 w-4" /> Client suivant
        </button>
      </div>

      {recherches.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Recherches de cette vente :</span>
          {recherches.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setQ(r)}
              className={`rounded-full border px-3 py-1 font-mono ${r === cherchee.toUpperCase() ? "border-nuit bg-nuit text-white" : "border-slate-200 bg-white hover:border-orange-300"}`}
            >
              {r}
            </button>
          ))}
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[190px_minmax(0,1fr)_360px]">
        {/* Filtres */}
        <aside className="carte space-y-4 p-4 text-sm max-xl:hidden">
          <div>
            <p className="label">Disponibilité</p>
            <Case coche={enMagasin} onChange={setEnMagasin} libelle="En magasin" nb={nbMagasin} />
          </div>
          <Filtre titre="Marque" options={parMarque} choix={marques} onChange={setMarques} />
          <Filtre titre="Famille" options={parFamille} choix={familles} onChange={setFamilles} />
        </aside>

        {/* Résultats */}
        <section className="min-w-0 space-y-4" aria-live="polite">
          {q.trim().length < 2 ? (
            <div className="carte py-14 text-center text-sm text-slate-500">
              <Search className="mx-auto mb-3 h-6 w-6 text-slate-300" />
              Tapez ou scannez une référence : le stock du magasin et les fournisseurs s'affichent ensemble.
            </div>
          ) : offres.length === 0 ? (
            <div className="carte py-14 text-center text-sm text-slate-500">
              {cherche ? (
                "Recherche…"
              ) : (
                <>
                  <p className="font-medium text-marine-950">Aucune pièce pour « {cherchee} ».</p>
                  <p className="mt-1">Les références constructeur (Renault, Peugeot…) ne sont pas encore dans le CRM. Essayez la référence d'une marque : TRW, Bosch, Valeo…</p>
                </>
              )}
            </div>
          ) : (
            <>
              <p className={`text-xs text-slate-500 ${cherche ? "opacity-50" : ""}`}>
                {visibles.length} pièce(s) pour « {cherchee} »{total > offres.length && ` (les ${offres.length} premières sur ${total} : précisez la recherche)`}
              </p>
              {groupes.map((g) => (
                <div key={g.marque} className="carte overflow-hidden p-0">
                  <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                    {g.marque} <span className="font-normal text-slate-400">({g.offres.length})</span>
                  </h2>
                  <ul className="divide-y divide-slate-100">
                    {g.offres.map((o) => (
                      <FicheOffre key={o.cle} o={o} marge={marge} panier={panier} onAjouter={ajouter} onChercher={setQ} />
                    ))}
                  </ul>
                </div>
              ))}
              {visibles.length === 0 && <div className="carte text-center text-sm text-slate-500">Aucune pièce avec ces filtres.</div>}
            </>
          )}
        </section>

        {/* Panier */}
        <aside className="carte space-y-4 p-4 xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-accent" /> Panier ({panier.reduce((s, l) => s + l.quantite, 0)})
            </h2>
            <label className="flex items-center gap-1.5 text-xs text-slate-500">
              Marge
              <select
                value={marge ?? ""}
                onChange={(e) => {
                  const m = Number(e.target.value) || null;
                  setEtat((x) => ({ ...x, marge: m, panier: x.panier.map((l) => ({ ...l, coefficient: m })) }));
                }}
                className="input h-8 w-auto py-0 text-xs"
                title="Appliquée à toutes les pièces ; modifiable ligne par ligne"
              >
                <option value="">Choisir…</option>
                {COEFFICIENTS.map((c) => (
                  <option key={c} value={c}>
                    {libelleCoefficient(c)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {panier.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">Vide. Il garde vos pièces pendant vos recherches.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {panier.map((l) => (
                <LignePanierVue key={l.cle} l={l} onModifier={(c) => modifier(l.cle, c)} onRetirer={() => setEtat((e) => ({ ...e, panier: e.panier.filter((x) => x.cle !== l.cle) }))} />
              ))}
            </ul>
          )}

          {Object.entries(aCder).map(([code, pieces]) => (
            <div key={code} className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-amber-900">À commander chez {PROVENANCES[code] ?? code}</p>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(pieces.map((p) => `${p.reference} x ${p.quantite}`).join("\n"));
                      setCopie(code);
                    } catch {
                      setErreur("La copie n'a pas marché : recopiez la liste à la main.");
                    }
                  }}
                  className="inline-flex items-center gap-1 font-medium text-amber-900 hover:underline"
                >
                  <Copy className="h-3 w-3" /> {copie === code ? "Copié" : "Copier la liste"}
                </button>
              </div>
              <p className="mt-1 font-mono">{pieces.map((p) => `${p.reference} × ${p.quantite}`).join(", ")}</p>
              <p className="mt-1.5 text-amber-800">Le CRM n'envoie rien au fournisseur : passez la commande chez lui.</p>
            </div>
          ))}

          {panier.length > 0 && (
            <>
              <dl className="space-y-1 border-t border-slate-200 pt-3 text-sm tabular-nums">
                <div className="flex justify-between text-slate-500">
                  <dt>Total HT</dt>
                  <dd>{formatEuros(totaux.totalHT)}</dd>
                </div>
                <div className="flex justify-between text-base font-semibold">
                  <dt>Total TTC</dt>
                  <dd>{formatEuros(totaux.totalTTC)}</dd>
                </div>
                {incomplet && <p className="text-xs text-amber-700">Total incomplet : il manque un prix ou une marge.</p>}
              </dl>
              {client?.pro && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={livraison} onChange={(e) => setLivraison(e.target.checked)} className="h-4 w-4 accent-orange-600" />
                  <Truck className="h-4 w-4 text-slate-400" /> Livrer ce client (commande)
                </label>
              )}
              {Object.keys(aCder).length > 0 && (
                <label className="block text-xs text-slate-500">
                  Arrivée prévue au magasin (commande)
                  <input type="date" value={arriveePrevue} onChange={(e) => setArriveePrevue(e.target.value)} className="input mt-1 h-9" />
                </label>
              )}
            </>
          )}
          {(erreur || (panier.length > 0 && bloque)) && (
            <p role="alert" className={`text-sm ${erreur ? "text-red-700" : "text-slate-500"}`}>
              {erreur || bloque}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => enregistrer("devis")} disabled={enCours || !!bloque} className="btn-secondaire">
              Faire le devis
            </button>
            <button type="button" onClick={() => enregistrer("commande")} disabled={enCours || !!bloque} className="btn-primaire">
              {enCours ? "Un instant…" : "Créer la commande"}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Case({ coche, onChange, libelle, nb }: { coche: boolean; onChange: (v: boolean) => void; libelle: string; nb: number }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 py-1">
      <input type="checkbox" checked={coche} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 shrink-0 accent-orange-600" />
      <span className="min-w-0 flex-1 truncate" title={libelle}>
        {libelle}
      </span>
      <span className="text-xs tabular-nums text-slate-400">{nb}</span>
    </label>
  );
}

function Filtre({ titre, options, choix, onChange }: { titre: string; options: [string, number][]; choix: string[]; onChange: (v: string[]) => void }) {
  if (!options.length) return null;
  return (
    <div>
      <p className="label">{titre}</p>
      {options.map(([o, nb]) => (
        <Case key={o} libelle={o} nb={nb} coche={choix.includes(o)} onChange={(v) => onChange(v ? [...choix, o] : choix.filter((x) => x !== o))} />
      ))}
    </div>
  );
}

function FicheOffre({
  o,
  marge,
  panier,
  onAjouter,
  onChercher,
}: {
  o: OffreVente;
  marge: number | null;
  panier: LignePanier[];
  onAjouter: (o: OffreVente, provenance: string) => void;
  onChercher: (q: string) => void;
}) {
  const ref = o.magasin?.reference ?? o.reference;
  const auPanier = (p: string) => panier.find((l) => l.cle === `${p}:${ref}`)?.quantite ?? 0;
  const m = o.magasin;
  const vente = m ? (marge && m.prixAchatHT ? prixAvecCoefficient(m.prixAchatHT, marge) : m.prixVenteHT > m.prixAchatHT ? m.prixVenteHT : null) : null;
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-mono text-[15px] font-semibold">{o.reference}</span>
        <span className="text-sm">{o.designation}</span>
        {o.lien === "exacte" && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-700">Référence demandée</span>}
        {o.equivalentDe && <span className="rounded bg-sky-50 px-1.5 py-0.5 text-xs text-sky-700">Équivalent {o.equivalentDe}</span>}
      </div>
      {o.observation && (
        <p className="mt-1 text-xs font-medium text-red-600">
          {o.observation.charAt(0) + o.observation.slice(1).toLowerCase()}
          {o.remplacePar && (
            <>
              {" "}: remplacée par{" "}
              <button type="button" onClick={() => onChercher(o.remplacePar!)} className="font-mono underline">
                {o.remplacePar}
              </button>
            </>
          )}
        </p>
      )}
      <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
        {m && (
          <Offre
            nom="Magasin"
            dispo={
              m.disponible > 0 ? (
                <span className="font-medium text-emerald-700">{m.disponible} en stock</span>
              ) : (
                <span className="text-red-600">Rupture</span>
              )
            }
            detail={
              m.emplacement ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" /> {m.emplacement}
                </span>
              ) : (
                <span title="Casier non renseigné sur la fiche article">Casier : —</span>
              )
            }
            prix={
              <>
                <span className="text-xs text-slate-500">Achat net {m.prixAchatHT ? formatEuros(m.prixAchatHT) : "inconnu"}</span>
                <span className="font-semibold">{vente === null ? <span className="font-normal text-slate-400">marge à choisir</span> : `${formatEuros(vente)} HT`}</span>
              </>
            }
            bouton={m.disponible > 0 ? { libelle: "Ajouter", action: () => onAjouter(o, "STOCK") } : null}
            auPanier={auPanier("STOCK")}
          />
        )}
        {o.fournisseurs.map((f) => (
          <Offre
            key={f.code}
            nom={PROVENANCES[f.code] ?? f.code}
            dispo={
              f.quantite === null ? (
                <span className="text-slate-400">Stock non connecté</span>
              ) : f.quantite > 0 ? (
                <span className="font-medium text-emerald-700">{f.quantite} en stock</span>
              ) : (
                <span className="text-red-600">Rupture</span>
              )
            }
            detail="Délai : à demander"
            prix={
              <>
                <span className="text-xs text-slate-500">Tarif {formatEuros(f.tarifHT)}</span>
                <span className="text-xs text-amber-700">avant votre remise</span>
              </>
            }
            bouton={{ libelle: "Ajouter", action: () => onAjouter(o, f.code) }}
            auPanier={auPanier(f.code)}
          />
        ))}
      </div>
    </li>
  );
}

function Offre({
  nom,
  dispo,
  detail,
  prix,
  bouton,
  auPanier,
}: {
  nom: string;
  dispo: React.ReactNode;
  detail: React.ReactNode;
  prix: React.ReactNode;
  bouton: { libelle: string; action: () => void } | null;
  auPanier: number;
}) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-3 py-2.5 sm:grid-cols-[4.5rem_8rem_minmax(0,1fr)_8.5rem_7rem]">
      <span className="font-medium">{nom}</span>
      <span className="max-sm:text-right">{dispo}</span>
      <span className="text-xs text-slate-500">{detail}</span>
      <span className="flex flex-col text-right tabular-nums">{prix}</span>
      <span className="text-right max-sm:col-span-2">
        {bouton && (
          <button type="button" onClick={bouton.action} className={`${auPanier ? "btn-secondaire" : "btn-primaire"} h-8 px-3 text-xs`} aria-label={`Ajouter au panier, ${nom}`}>
            <Plus className="h-3.5 w-3.5" /> {auPanier ? `${auPanier} au panier` : bouton.libelle}
          </button>
        )}
      </span>
    </div>
  );
}

function LignePanierVue({ l, onModifier, onRetirer }: { l: LignePanier; onModifier: (c: Partial<LignePanier>) => void; onRetirer: () => void }) {
  const [achat, setAchat] = useState(l.prixAchatHT ? (l.prixAchatHT / 100).toFixed(2).replace(".", ",") : "");
  const vente = prixVente(l);
  return (
    <li className="space-y-2 py-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[13px] font-semibold">{l.reference}</p>
          <p className="truncate text-xs text-slate-500" title={l.designation}>
            {PROVENANCES[l.provenance] ?? l.provenance} · {l.designation}
          </p>
        </div>
        <button type="button" onClick={onRetirer} aria-label={`Retirer ${l.reference}`} className="shrink-0 rounded p-1 text-slate-400 hover:text-red-600">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-[3.5rem_5.5rem_1fr] gap-2">
        <label className="text-[11px] text-slate-500">
          Qté
          <input type="number" min={1} value={l.quantite} onChange={(e) => onModifier({ quantite: Math.max(1, Math.floor(Number(e.target.value)) || 1) })} className="input h-8 px-2" />
        </label>
        <label className="text-[11px] text-slate-500">
          Prix net HT
          <input
            inputMode="decimal"
            value={achat}
            placeholder="à saisir"
            onChange={(e) => {
              setAchat(e.target.value);
              const n = Number(e.target.value.replace(/\s/g, "").replace(",", "."));
              onModifier({ prixAchatHT: e.target.value.trim() && Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null });
            }}
            className={`input h-8 px-2 ${l.prixAchatHT ? "" : "border-amber-400"}`}
          />
        </label>
        <label className="text-[11px] text-slate-500">
          Marge
          <select value={l.coefficient ?? ""} onChange={(e) => onModifier({ coefficient: Number(e.target.value) || null })} className={`input h-8 px-2 ${vente === null && !l.coefficient ? "border-amber-400" : ""}`}>
            <option value="">{l.prixVenteFiche ? "Prix de la fiche" : "Choisir…"}</option>
            {COEFFICIENTS.map((c) => (
              <option key={c} value={c}>
                {libelleCoefficient(c)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex justify-between text-xs">
        <span className="text-slate-500">
          {l.disponible !== null && l.quantite > l.disponible ? (
            <span className="text-red-600">Seulement {l.disponible} en stock</span>
          ) : l.provenance !== "STOCK" && l.tarifHT ? (
            `Tarif avant remise : ${formatEuros(l.tarifHT)}`
          ) : (
            ""
          )}
        </span>
        <span className="font-semibold tabular-nums">{vente === null ? "—" : `${formatEuros(vente * l.quantite)} HT`}</span>
      </div>
    </li>
  );
}
