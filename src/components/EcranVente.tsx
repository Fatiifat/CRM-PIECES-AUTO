"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Check, ChevronLeft, ChevronRight, ClipboardList, Columns3, ImageOff, List, RotateCcw, Search, ShoppingCart, X } from "lucide-react";
import { enregistrerCommandeAction } from "@/app/actions/commandes";
import { enregistrerDevisAction } from "@/app/actions/devis";
import { confirmerPieceAction, reglerDelaiAction } from "@/app/actions/vente";
import { MARQUES_PRIORITAIRES } from "@/config/marques";
import type { ReglageDelai } from "@/lib/delais";
import { formatEuros } from "@/lib/montants";
import { aCommander, ajouterAuPanier, blocage, lignesAEnregistrer, type LignePanier } from "@/lib/panier";
import type { OffreVente } from "@/services/vente";
import { ChampSuggestions } from "./ChampSuggestions";
import { BoutonScanCamera } from "./ScannerCamera";
import { achatNet, FicheOffre, venteHT } from "./vente/FicheOffre";
import { ChoixMarge, PanneauPanier, totauxPanier } from "./vente/PanneauPanier";

const MEMOIRE = "crm-panier-vente"; // le panier survit à un rechargement de la page (onglet en cours uniquement)

export type ClientVente = {
  id: string;
  nom: string;
  telephone: string | null;
  pro: boolean;
  adresse: string;
  vehicules: { id: string; libelle: string; annee: number | null }[];
};
type Etat = { panier: LignePanier[]; marge: number | null; recherches: string[] };

/** Origine de chaque résultat (cases à cocher du haut). */
const ORIGINES = ["Déjà choisies au magasin", "Article de notre base", "Références pièces d'origine", "Équivalents de cette pièce", "Référence demandée", "Trouvées par leur nom"] as const;
type Origine = (typeof ORIGINES)[number];
function origines(o: OffreVente): Origine[] {
  const r: Origine[] = [];
  if (o.dejaChoisie) r.push("Déjà choisies au magasin");
  if (o.magasin) r.push("Article de notre base");
  if (o.equivalentDe && /(^|\s)OE(\s|$)/i.test(o.equivalentDe)) r.push("Références pièces d'origine");
  else if (o.lien === "equivalent") r.push("Équivalents de cette pièce");
  if (o.lien === "exacte") r.push("Référence demandée");
  if (o.lien === "texte" && !o.magasin) r.push("Trouvées par leur nom");
  return r;
}
const prio = (marque: string) => MARQUES_PRIORITAIRES.some((m) => m.toLowerCase() === marque.toLowerCase());
const estReference = (q: string) => q.trim().length >= 4 && /\d/.test(q) && !/\s/.test(q.trim());
const enStock = (o: OffreVente) => (o.magasin?.disponible ?? 0) > 0;
const sous = (o: OffreVente, c: "24h" | "48h") => o.fournisseurs.some((f) => f.delai?.colonne === c && f.quantite !== 0);
const DISPOS = [
  { nom: "En stock magasin", test: enStock },
  { nom: "Sous 24 h", test: (o: OffreVente) => sous(o, "24h") },
  { nom: "Sous 48 h", test: (o: OffreVente) => sous(o, "48h") },
];

export function EcranVente({ client }: { client: ClientVente | null }) {
  const router = useRouter();
  const [vehiculeId, setVehiculeId] = useState(client?.vehicules[0]?.id ?? "");
  const [q, setQ] = useState("");
  const [version, setVersion] = useState(0); // relance la même recherche (« Chercher », délai réglé…)
  const [offres, setOffres] = useState<OffreVente[]>([]);
  const [total, setTotal] = useState(0);
  const [cherche, setCherche] = useState(false);
  const [cherchee, setCherchee] = useState("");
  const [relier, setRelier] = useState<string | null>(null); // référence restée sans résultat, à relier à une pièce
  const [{ panier, marge, recherches }, setEtat] = useState<Etat>({ panier: [], marge: null, recherches: [] });
  const [pret, setPret] = useState(false);

  const [masquees, setMasquees] = useState<Origine[]>([]);
  const [portee, setPortee] = useState<"nos" | "autres" | "toutes">("toutes");
  const [familles, setFamilles] = useState<string[]>([]);
  const [marques, setMarques] = useState<string[]>([]);
  const [filtreMarque, setFiltreMarque] = useState("");
  const [dispos, setDispos] = useState<string[]>([]);
  const [colonne, setColonne] = useState(true);
  const [compact, setCompact] = useState(false);
  const [images, setImages] = useState(true);
  const [coches, setCoches] = useState<string[]>([]);
  const [comparer, setComparer] = useState(false);

  const [ouvert, setOuvert] = useState(false);
  const [livraison, setLivraison] = useState(false);
  const [arriveePrevue, setArriveePrevue] = useState("");
  const [erreur, setErreur] = useState("");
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
  }, [q, version]);
  useEffect(() => {
    // Nouvelle recherche : les filtres de la précédente ne cachent rien
    setFamilles([]);
    setMarques([]);
    setDispos([]);
    setMasquees([]);
    setCoches([]);
    setPortee("toutes");
  }, [q]);

  const retenir = (r: string) => {
    const s = r.trim().toUpperCase();
    if (s.length >= 2) setEtat((e) => ({ ...e, recherches: [...e.recherches.filter((x) => x !== s), s].slice(-8) }));
  };

  function ajouter(o: OffreVente, provenance: string, quantite: number) {
    const f = o.fournisseurs.find((x) => x.code === provenance) ?? null;
    const m = o.magasin;
    const ligne: LignePanier = {
      cle: `${provenance}:${m?.reference ?? o.reference}`,
      produitId: m?.produitId ?? null,
      reference: m?.reference ?? o.reference,
      refFournisseur: f?.reference ?? null,
      designation: o.designation,
      quantite,
      provenance,
      prixAchatHT: achatNet(o),
      coefficient: marge,
      prixVenteFiche: m && m.prixVenteHT > m.prixAchatHT ? m.prixVenteHT : null,
      tarifHT: f?.tarifHT ?? null,
      tauxTva: m?.tauxTva ?? 20,
      disponible: provenance === "STOCK" ? (m?.disponible ?? 0) : null,
      recherche: cherchee.toUpperCase(),
    };
    setEtat((e) => ({ ...e, panier: ajouterAuPanier(e.panier, ligne) }));
    retenir(cherchee);
    setErreur("");
  }
  const changerMarge = (m: number | null) => setEtat((x) => ({ ...x, marge: m, panier: x.panier.map((l) => ({ ...l, coefficient: m })) }));
  const aRelier = relier ?? (estReference(cherchee) ? cherchee.toUpperCase() : null);

  async function confirmer(o: OffreVente, oui: boolean) {
    if (!aRelier) return;
    const r = await confirmerPieceAction(aRelier, o.reference, oui);
    if (r.erreur) return setErreur(r.erreur);
    setErreur("");
    if (relier) {
      setRelier(null);
      setQ(relier); // la référence d'origine trouve maintenant la pièce
    } else setVersion((v) => v + 1);
  }
  async function reglerDelai(code: string, reglage: ReglageDelai | null) {
    const r = await reglerDelaiAction(code, reglage);
    if (r.erreur) setErreur(r.erreur);
    else setVersion((v) => v + 1);
  }

  function clientSuivant() {
    if (panier.length && !window.confirm("Vider le panier et passer au client suivant ?")) return;
    setEtat({ panier: [], marge, recherches: [] });
    setQ("");
    setRelier(null);
    setLivraison(false);
    setArriveePrevue("");
    router.push("/vente");
  }

  const bloque = blocage(panier, client?.id ?? null);
  const fermerPanier = useCallback(() => setOuvert(false), []);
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
              arriveePrevue: Object.keys(aCommander(panier)).length ? arriveePrevue : undefined,
              lignes,
            });
      if (r?.erreur) {
        sessionStorage.setItem(MEMOIRE, JSON.stringify(sauvegarde)); // rien n'est perdu
        setErreur(r.erreur);
      }
    });
  }

  // ---- Filtres
  const compter = (cles: (o: OffreVente) => string[]) => {
    const m = new Map<string, number>();
    for (const o of offres) for (const k of cles(o)) m.set(k, (m.get(k) ?? 0) + 1);
    return m;
  };
  const nbOrigines = compter(origines);
  const parFamille = [...compter((o) => (o.famille ? [o.famille] : []))].sort((a, b) => b[1] - a[1]);
  const parMarque = [...compter((o) => [o.marque])].sort((a, b) => Number(prio(b[0])) - Number(prio(a[0])) || b[1] - a[1]);
  const nosMarques = new Set(offres.filter((o) => o.magasin || prio(o.marque)).map((o) => o.marque));
  const nbNos = offres.filter((o) => nosMarques.has(o.marque)).length;
  const visibles = offres.filter((o) => {
    const og = origines(o);
    return (
      (!og.length || og.some((x) => !masquees.includes(x))) &&
      (portee === "toutes" || (portee === "nos") === nosMarques.has(o.marque)) &&
      (!familles.length || (o.famille !== null && familles.includes(o.famille))) &&
      (!marques.length || marques.includes(o.marque)) &&
      (!dispos.length || DISPOS.some((d) => dispos.includes(d.nom) && d.test(o)))
    );
  });
  const groupes = [...new Set(visibles.map((o) => o.marque))]
    .sort((a, b) => Number(prio(b)) - Number(prio(a)))
    .map((marque) => ({ marque, offres: visibles.filter((o) => o.marque === marque) }));
  const magasinSeul = dispos.length === 1 && dispos[0] === DISPOS[0].nom;
  const aComparer = offres.filter((o) => coches.includes(o.cle));
  const repere = offres.find((o) => o.lien === "exacte" || o.dejaChoisie);
  const nbArticles = panier.reduce((s, l) => s + l.quantite, 0);
  const totalHT = totauxPanier(panier).totalHT;
  const vehicule = client?.vehicules.find((v) => v.id === vehiculeId);

  return (
    <div data-pleine-largeur className="-mx-4 -mt-4 min-h-[calc(100vh-4rem)] bg-white pb-24 md:-mx-6 md:-mt-6 lg:-mx-8 lg:-mt-8">
      {/* Barre : 1 client, 2 véhicule, 3 référence, panier */}
      <div className="flex flex-wrap items-stretch border-b border-slate-200">
        <Etape n={1} fait={!!client} titre="Client" className="min-w-[14rem] flex-1">
          {client ? (
            <p className="flex items-center gap-2">
              <span className="truncate font-bold">{client.nom}</span>
              <Link href="/vente" className="shrink-0 text-xs text-slate-500 hover:text-red-700 hover:underline">
                changer
              </Link>
            </p>
          ) : (
            <div>
              <ChampSuggestions type="clients" placeholder="Nom, téléphone, immat…" lien="/vente?clientId={id}" inputClassName="h-8" autoFocus />
              <Link href="/clients/nouveau?retour=vente" className="text-xs text-slate-500 hover:text-red-700 hover:underline">
                + Créer le client
              </Link>
            </div>
          )}
        </Etape>
        <Etape
          n={2}
          fait={!!vehicule}
          titre={
            <>
              Véhicule {vehicule?.annee && <span className="ml-1 rounded bg-slate-200 px-1.5 text-[11px] font-semibold text-marine-950">{vehicule.annee}</span>}
            </>
          }
          className="min-w-[13rem] flex-1"
        >
          <select value={vehiculeId} onChange={(e) => setVehiculeId(e.target.value)} disabled={!client} aria-label="Véhicule" className="-ml-1 w-full truncate bg-transparent font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 disabled:font-normal disabled:text-slate-400">
            <option value="">{client ? "Sans véhicule" : "Après le client"}</option>
            {client?.vehicules.map((v) => (
              <option key={v.id} value={v.id}>
                {v.libelle}
              </option>
            ))}
          </select>
        </Etape>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            retenir(q);
            setVersion((v) => v + 1);
          }}
          className="flex min-w-[20rem] flex-[1.6] items-center gap-2 border-b-2 border-accent px-3 py-2"
        >
          <Pastille n={3} />
          <div className="relative min-w-0 flex-1">
            <label htmlFor="vente-piece" className="text-xs text-slate-500">
              Référence, code-barres ou nom
            </label>
            <input id="vente-piece" ref={champ} value={q} onChange={(e) => setQ(e.target.value)} placeholder="GDB1330, DF0011…" autoFocus={!!client} autoComplete="off" className="block w-full bg-transparent pr-6 text-[15px] font-bold placeholder:font-normal placeholder:text-slate-400 focus:outline-none" />
            {q && (
              <button type="button" onClick={() => (setQ(""), champ.current?.focus())} aria-label="Effacer la recherche" className="absolute bottom-0.5 right-0 text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <BoutonScanCamera libelle="" onScan={(code) => setQ(code)} />
          <button className="btn h-10 bg-accent text-white hover:bg-accent-fonce">
            <Search className="h-4 w-4" /> Chercher
          </button>
        </form>
        <div className="flex flex-wrap items-center gap-3 px-3 py-2">
          <Link href={client ? `/commandes/nouvelle?clientId=${client.id}` : "/commandes/nouvelle"} className="btn-secondaire h-10 whitespace-normal px-3 text-left text-xs font-semibold leading-tight">
            <ClipboardList className="h-4 w-4" /> Commande classique
          </Link>
          <button type="button" onClick={() => setOuvert(true)} className="flex items-center gap-2 text-left" aria-label={`Ouvrir le panier, ${nbArticles} article(s)`}>
            <span className="relative rounded-lg bg-nuit p-2.5 text-white">
              <ShoppingCart className="h-5 w-5" />
              {nbArticles > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold">{nbArticles}</span>}
            </span>
            <span className="text-xs text-slate-500">
              Panier
              <span className="block whitespace-nowrap text-sm font-bold text-marine-950">{formatEuros(totalHT)} HT</span>
            </span>
          </button>
          <button type="button" onClick={clientSuivant} className="flex items-center gap-1.5 text-left text-xs font-semibold leading-tight hover:text-red-700">
            <RotateCcw className="h-4 w-4" /> Nouveau
            <br />
            client
          </button>
          <a href="https://www.partslink24.com" target="_blank" rel="noreferrer" title="Ouvrir partslink24 (vos identifiants)" className="text-xs font-bold text-sky-800 hover:underline">
            partslink24
          </a>
        </div>
      </div>

      {/* Recherches de cette commande */}
      {recherches.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2 text-xs">
          <span className="text-slate-600">Recherches de cette commande</span>
          {recherches.map((r) => {
            const nb = panier.filter((l) => l.recherche === r).reduce((s, l) => s + l.quantite, 0);
            const active = r === cherchee.toUpperCase();
            return (
              <span key={r} className={`inline-flex items-center gap-2 rounded border px-2.5 py-1 ${active ? "border-marine-950 bg-marine-950 text-white" : "border-slate-300"}`}>
                <button type="button" onClick={() => setQ(r)} className="font-mono font-bold">
                  {r}
                </button>
                {nb > 0 && <span className={active ? "text-orange-300" : "text-red-700"}>{nb} au panier</span>}
                <button type="button" onClick={() => setEtat((e) => ({ ...e, recherches: e.recherches.filter((x) => x !== r) }))} aria-label={`Oublier ${r}`} className="opacity-60 hover:opacity-100">
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {relier && (
        <p className="flex flex-wrap items-center gap-3 border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900">
          <span>
            Trouvez la pièce qui remplace <strong className="font-mono">{relier}</strong>, puis cliquez « C'est la bonne pièce » : le CRM la retiendra.
          </span>
          <button type="button" onClick={() => setRelier(null)} className="underline">
            Annuler
          </button>
        </p>
      )}
      {erreur && !ouvert && (
        <p role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
          {erreur}
        </p>
      )}

      {q.trim().length < 2 ? (
        <p className="px-4 py-20 text-center text-sm text-slate-500">{client ? "Tapez ou scannez la référence." : "Choisissez le client, puis tapez ou scannez la référence."}</p>
      ) : offres.length === 0 ? (
        <div className="px-4 py-16 text-center text-sm">
          {cherche ? (
            <p className="text-slate-500">Recherche…</p>
          ) : (
            <>
              <p className="font-semibold">Aucune pièce pour « {cherchee} ».</p>
              {!relier && estReference(cherchee) && (
                <>
                  <p className="mx-auto mt-1 max-w-lg text-slate-600">Le CRM ne connaît pas encore cette référence. Reliez-la une fois à la bonne pièce : il la trouvera ensuite tout seul.</p>
                  <button
                    type="button"
                    onClick={() => {
                      retenir(cherchee);
                      setRelier(cherchee.toUpperCase());
                      setQ("");
                      champ.current?.focus();
                    }}
                    className="btn-primaire mt-4"
                  >
                    Relier {cherchee.toUpperCase()} à une pièce
                  </button>
                </>
              )}
            </>
          )}
        </div>
      ) : (
        <>
          {/* À quoi correspond la recherche */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-2 text-[13px]">
            <div>
              <p>
                <strong className="font-mono">{cherchee.toUpperCase()}</strong> correspond à :{" "}
                {parFamille.slice(0, 4).map(([f, n], i) => (
                  <span key={f}>
                    {i > 0 && ", "}
                    <strong>{f}</strong> ({n})
                  </span>
                ))}
                {!parFamille.length && `${total} pièce(s)`}
              </p>
              {repere && repere.equivalences.length > 0 && (
                <p className="mt-0.5 text-xs text-slate-600">
                  Autres marques pour cette référence : <strong>{repere.equivalences.slice(0, 6).join(", ")}</strong>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-slate-600">
                Pièce voulue
                <select value={familles.length === 1 ? familles[0] : ""} onChange={(e) => setFamilles(e.target.value ? [e.target.value] : [])} className="input h-9 w-44 py-0">
                  <option value="">Toutes</option>
                  {parFamille.map(([f]) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              {estReference(cherchee) && !relier && (
                <button
                  type="button"
                  onClick={() => {
                    retenir(cherchee);
                    setRelier(cherchee.toUpperCase());
                    setQ("");
                    champ.current?.focus();
                  }}
                  className="btn-secondaire h-9 px-3 text-xs font-semibold"
                >
                  Ce n'est pas la bonne pièce
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1 border-b border-slate-200 px-4 py-2 text-xs">
            {ORIGINES.map((x) => {
              const n = nbOrigines.get(x) ?? 0;
              return (
                <label key={x} className={`flex items-center gap-1.5 ${n ? "" : "text-slate-400"}`}>
                  <input type="checkbox" checked={!masquees.includes(x)} disabled={!n} onChange={(e) => setMasquees((l) => (e.target.checked ? l.filter((y) => y !== x) : [...l, x]))} className="h-3.5 w-3.5 accent-red-700" />
                  {x} ({n})
                </label>
              );
            })}
          </div>

          <div className="flex items-start">
            {/* Colonne de gauche */}
            {colonne && (
              <aside className="w-44 shrink-0 space-y-4 border-r border-slate-200 p-3 text-xs max-lg:hidden">
                <div className="space-y-1">
                  {(
                    [
                      ["nos", "Nos marques", nbNos],
                      ["autres", "Autres", offres.length - nbNos],
                      ["toutes", "Toutes", offres.length],
                    ] as const
                  ).map(([v, l, n]) => (
                    <button key={v} type="button" onClick={() => setPortee(v)} aria-pressed={portee === v} className={`flex w-full justify-between rounded px-2 py-1.5 ${portee === v ? "bg-marine-950 font-bold text-white" : "hover:bg-slate-100"}`}>
                      {l} <span className="tabular-nums">{n}</span>
                    </button>
                  ))}
                </div>
                <Filtre titre="Groupe de produits" options={parFamille} choix={familles} onChange={setFamilles} />
                <Filtre titre="Fabricant" options={parMarque.filter(([m]) => m.toLowerCase().includes(filtreMarque.trim().toLowerCase()))} choix={marques} onChange={setMarques} marquerPrio>
                  <div className="relative mb-1">
                    <input value={filtreMarque} onChange={(e) => setFiltreMarque(e.target.value)} aria-label="Chercher un fabricant" className="h-7 w-full rounded border border-slate-300 pl-2 pr-7" />
                    <Search className="absolute right-2 top-1.5 h-3.5 w-3.5 text-slate-400" />
                  </div>
                </Filtre>
                <Filtre titre="Disponibilité" options={DISPOS.map((d) => [d.nom, offres.filter(d.test).length])} choix={dispos} onChange={setDispos} />
              </aside>
            )}

            <section className="min-w-0 flex-1" aria-live="polite">
              {/* Barre grise */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 bg-slate-600 px-3 py-2 text-xs text-white">
                <button type="button" onClick={() => setColonne((v) => !v)} aria-label={colonne ? "Cacher les filtres" : "Montrer les filtres"} className="max-lg:hidden">
                  {colonne ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                <button type="button" onClick={() => setComparer(true)} disabled={aComparer.length < 2} title="Cochez au moins 2 pièces" className="flex items-center gap-1.5 font-semibold disabled:text-slate-300">
                  <Columns3 className="h-4 w-4" /> Comparer la sélection {aComparer.length > 0 && `(${aComparer.length})`}
                </button>
                <button type="button" aria-pressed={compact} onClick={() => setCompact((v) => !v)} className={`flex items-center gap-1.5 font-semibold ${compact ? "text-orange-300" : ""}`}>
                  <List className="h-4 w-4" /> Compact
                </button>
                <button type="button" aria-pressed={!images} onClick={() => setImages((v) => !v)} className="flex items-center gap-1.5 font-semibold">
                  <ImageOff className="h-4 w-4" /> {images ? "Masquer" : "Montrer"} les images
                </button>
                <button type="button" aria-pressed={magasinSeul} onClick={() => setDispos(magasinSeul ? [] : [DISPOS[0].nom])} className={`flex items-center gap-1.5 font-semibold ${magasinSeul ? "text-emerald-300" : ""}`}>
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Uniquement en magasin
                </button>
                <label className="ml-auto flex items-center gap-1.5">
                  Marge <ChoixMarge marge={marge} onChange={changerMarge} className="h-7" />
                </label>
              </div>
              <div className="flex items-center justify-between bg-slate-500 px-3 py-1.5 text-xs font-semibold text-white">
                <span>{familles.length === 1 ? familles[0] : (parFamille[0]?.[0] ?? "Pièces")}</span>
                <span>
                  {visibles.length} article(s){total > offres.length && ` affichés sur ${total}`}
                </span>
              </div>
              {visibles.some(enStock) && (
                <p className="px-3 py-2 text-xs">
                  <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-600" />
                  <strong>En stock au magasin</strong> à servir tout de suite
                </p>
              )}
              {groupes.map((g) => (
                <div key={g.marque}>
                  <h2 className="flex flex-wrap items-center gap-2 border-y border-slate-200 bg-slate-200/70 px-3 py-1.5 text-[13px] font-bold uppercase">
                    <input
                      type="checkbox"
                      aria-label={`Cocher toutes les pièces ${g.marque}`}
                      checked={g.offres.every((o) => coches.includes(o.cle))}
                      onChange={(e) => {
                        const cles = g.offres.map((o) => o.cle);
                        setCoches((l) => (e.target.checked ? [...new Set([...l, ...cles])] : l.filter((x) => !cles.includes(x))));
                      }}
                      className="h-4 w-4 accent-red-700"
                    />
                    {g.marque}
                    {prio(g.marque) && <Etiquette className="bg-orange-400 text-marine-950">★ Prio</Etiquette>}
                    {g.offres.some((o) => o.magasin) && <Etiquette className="bg-white text-emerald-800">✓ Notre BD</Etiquette>}
                  </h2>
                  <ul className="divide-y divide-slate-200">
                    {g.offres.map((o) => (
                      <FicheOffre
                        key={o.cle}
                        o={o}
                        marge={marge}
                        compact={compact}
                        images={images}
                        coche={coches.includes(o.cle)}
                        aRelier={aRelier}
                        enLiaison={relier !== null}
                        onCocher={(v) => setCoches((l) => (v ? [...l, o.cle] : l.filter((x) => x !== o.cle)))}
                        onAjouter={ajouter}
                        onChercher={setQ}
                        onConfirmer={confirmer}
                        onReglerDelai={reglerDelai}
                      />
                    ))}
                  </ul>
                </div>
              ))}
              {!visibles.length && <p className="px-4 py-12 text-center text-sm text-slate-500">Aucune pièce avec ces filtres.</p>}
            </section>
          </div>
        </>
      )}

      {/* Barre du panier */}
      {nbArticles > 0 && !ouvert && (
        <div className="fixed bottom-5 left-1/2 z-30 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-4 rounded-xl bg-marine-950 py-2 pl-4 pr-2 text-sm text-white shadow-flottant lg:left-[calc(50%+136px)]">
          <ShoppingCart className="h-4 w-4 shrink-0" />
          <span>
            <strong>
              {nbArticles} article{nbArticles > 1 ? "s" : ""}
            </strong>{" "}
            au panier, gardé pendant vos recherches
          </span>
          <button type="button" onClick={() => setOuvert(true)} className="shrink-0 rounded-lg bg-accent px-4 py-2 font-semibold hover:bg-accent-fonce">
            Voir le panier
          </button>
        </div>
      )}
      {ouvert && (
        <PanneauPanier
          panier={panier}
          marge={marge}
          client={client}
          livraison={livraison}
          arriveePrevue={arriveePrevue}
          bloque={bloque}
          erreur={erreur}
          enCours={enCours}
          onFermer={fermerPanier}
          onMarge={changerMarge}
          onModifier={(cle, c) => setEtat((e) => ({ ...e, panier: e.panier.map((l) => (l.cle === cle ? { ...l, ...c } : l)) }))}
          onRetirer={(cle) => setEtat((e) => ({ ...e, panier: e.panier.filter((l) => l.cle !== cle) }))}
          onLivraison={setLivraison}
          onArrivee={setArriveePrevue}
          onEnregistrer={enregistrer}
        />
      )}
      {comparer && <Comparaison offres={aComparer} marge={marge} onFermer={() => setComparer(false)} onAjouter={ajouter} />}
    </div>
  );
}

function Pastille({ n, fait = false }: { n: number; fait?: boolean }) {
  return <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${fait ? "bg-emerald-600" : "bg-accent"}`}>{fait ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-label="fait" /> : n}</span>;
}

function Etape({ n, fait, titre, className, children }: { n: number; fait: boolean; titre: React.ReactNode; className: string; children: React.ReactNode }) {
  return (
    <div className={`flex items-center gap-2.5 border-r border-slate-200 px-3 py-2 ${className}`}>
      <Pastille n={n} fait={fait} />
      <div className="min-w-0 flex-1 text-sm">
        <p className="text-xs text-slate-500">{titre}</p>
        {children}
      </div>
    </div>
  );
}

function Etiquette({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold normal-case ${className}`}>{children}</span>;
}

function Filtre({ titre, options, choix, onChange, marquerPrio = false, children }: { titre: string; options: [string, number][]; choix: string[]; onChange: (v: string[]) => void; marquerPrio?: boolean; children?: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 flex items-center justify-between border-b border-slate-200 pb-1 font-bold">
        {titre}
        {choix.length > 0 && (
          <button type="button" onClick={() => onChange([])} aria-label={`Effacer le filtre ${titre}`} className="text-slate-400 hover:text-red-700">
            <RotateCcw className="h-3 w-3" />
          </button>
        )}
      </p>
      {children}
      {options.map(([o, n]) => (
        <label key={o} className="flex cursor-pointer items-center gap-1.5 py-0.5">
          <input type="checkbox" checked={choix.includes(o)} onChange={(e) => onChange(e.target.checked ? [...choix, o] : choix.filter((x) => x !== o))} className="h-3.5 w-3.5 shrink-0 accent-red-700" />
          <span className={`min-w-0 flex-1 truncate ${n ? "text-red-800" : "text-slate-400"}`} title={o}>
            {o} ({n})
          </span>
          {marquerPrio && prio(o) && <Etiquette className="bg-orange-100 text-orange-900">★ Prio</Etiquette>}
        </label>
      ))}
    </div>
  );
}

function Comparaison({ offres, marge, onFermer, onAjouter }: { offres: OffreVente[]; marge: number | null; onFermer: () => void; onAjouter: (o: OffreVente, p: string, q: number) => void }) {
  useEffect(() => {
    const echap = (e: KeyboardEvent) => e.key === "Escape" && onFermer();
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  const lignes: [string, (o: OffreVente) => React.ReactNode][] = [
    ["Marque", (o) => o.marque],
    ["Désignation", (o) => o.designation],
    ["Magasin", (o) => (o.magasin ? `${o.magasin.disponible} en stock` : "--")],
    ["Fournisseur", (o) => o.fournisseurs.map((f) => `${f.code} : ${f.delai?.libelle ?? "délai à régler"}`).join(", ") || "--"],
    ["Achat net HT", (o) => (achatNet(o) ? formatEuros(achatNet(o)!) : "non défini")],
    ["Vente HT", (o) => (venteHT(o, marge) === null ? "--" : formatEuros(venteHT(o, marge)!))],
    ["Équivalences", (o) => o.equivalences.join(", ") || "--"],
  ];
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-marine-950/50" onClick={onFermer} />
      <div role="dialog" aria-modal="true" aria-label="Comparer les pièces" className="relative max-h-full w-full max-w-5xl overflow-auto rounded-xl bg-white p-5 shadow-flottant">
        <div className="mb-3 flex items-center justify-between">
          <h2>Comparer {offres.length} pièces</h2>
          <button type="button" autoFocus onClick={onFermer} aria-label="Fermer" className="rounded p-1 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th />
              {offres.map((o) => (
                <th key={o.cle} className="min-w-[9rem] px-3 py-2 font-mono text-red-700">
                  {o.reference}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lignes.map(([t, rendu]) => (
              <tr key={t} className="border-t border-slate-200 align-top">
                <th className="whitespace-nowrap py-2 pr-3 text-xs font-medium text-slate-500">{t}</th>
                {offres.map((o) => (
                  <td key={o.cle} className="px-3 py-2">
                    {rendu(o)}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-t border-slate-200">
              <th />
              {offres.map((o) => {
                const p = enStock(o) ? "STOCK" : o.fournisseurs[0]?.code;
                return (
                  <td key={o.cle} className="px-3 py-3">
                    {p && (
                      <button type="button" onClick={() => (onAjouter(o, p, 1), onFermer())} className="h-8 rounded bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800">
                        Ajouter
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
