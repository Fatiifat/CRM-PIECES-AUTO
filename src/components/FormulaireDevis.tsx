"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { enregistrerDevisAction } from "@/app/actions/devis";
import { enregistrerCommandeAction } from "@/app/actions/commandes";
import { calculerTotaux, formatEuros, montantLigneHT, versCentimes } from "@/lib/montants";
import { BoutonScanCamera } from "./ScannerCamera";
import { COEFFICIENTS, libelleCoefficient, prixAvecCoefficient } from "@/config/marges";
import { libelles } from "@/config/statuts";

const PROVENANCES = libelles("provenance");
const FOURNISSEURS = Object.entries(PROVENANCES).filter(([v]) => v !== "STOCK");

/** Fournisseur au prix d'achat le plus bas. */
function moinsCher(prix?: Record<string, number>): string | undefined {
  return Object.entries(prix ?? {}).sort((a, b) => a[1] - b[1])[0]?.[0];
}

type ProduitTrouve = {
  id: string;
  reference: string;
  designation: string;
  prixAchatHT: number;
  prixVenteHT: number;
  tauxTva: number;
  stock: number;
  emplacement: string | null;
  prixFournisseurs?: Record<string, number>; // prix d'achat HT (centimes) par fournisseur
};

/** Pièce du catalogue d'un fournisseur (ex. Safa / Technikit), hors stock magasin. */
type PieceFournisseur = {
  id: string;
  fournisseur: string;
  reference: string;
  marque: string | null;
  designation: string;
  gencode: string | null;
  prixAchatHT: number;
  observation: string | null;
  remplacePar: string | null;
  quantite: number | null;
  correspondance: string | null;
};

export type LigneForm = {
  produitId: string | null; // null = pièce hors catalogue
  reference: string;
  designation: string;
  stock: number;
  quantite: number;
  prixUnitaireHT: number; // centimes
  remisePct: number;
  tauxTva: number;
  provenance: string; // STOCK ou code fournisseur
  prixFournisseurs?: Record<string, number>;
  prixAchatStock?: number; // prix d'achat du stock magasin (0 = inconnu)
  prixCatalogueHT?: number | null; // prix de vente de la fiche produit
  prixAchatHT?: number | null; // prix d'achat retenu ; null = inconnu
  coefficient?: number | null; // null = prix catalogue ou prix libre
};

/** Prix d'achat connu pour une provenance : celui du stock magasin ou celui du fournisseur. */
function prixAchat(l: Pick<LigneForm, "prixAchatStock" | "prixFournisseurs">, provenance: string): number | null {
  const p = provenance === "STOCK" ? l.prixAchatStock : l.prixFournisseurs?.[provenance];
  return p ? p : null;
}

/** Applique la marge : le prix de vente suit le prix d'achat tant qu'un coefficient est choisi. */
function avecMarge(l: LigneForm): LigneForm {
  return l.coefficient && l.prixAchatHT ? { ...l, prixUnitaireHT: prixAvecCoefficient(l.prixAchatHT, l.coefficient) } : l;
}

/** Montant en euros (valeur en centimes) : garde la saisie en cours, se met à jour quand le calcul change. */
function ChampEuros({ valeur, onChange, ...props }: { valeur: number | null; onChange: (v: number | null) => void; title: string }) {
  const texte = (v: number | null) => (v === null ? "" : (v / 100).toFixed(2));
  const [saisie, setSaisie] = useState(texte(valeur));
  const derniere = useRef(valeur);
  useEffect(() => {
    if (valeur === derniere.current) return;
    derniere.current = valeur;
    setSaisie(texte(valeur));
  }, [valeur]);
  return (
    <input
      {...props}
      type="number"
      min={0}
      step="0.01"
      value={saisie}
      onChange={(e) => {
        const n = Number(e.target.value);
        const v = e.target.value === "" || !Number.isFinite(n) || n < 0 ? null : Math.round(n * 100);
        setSaisie(e.target.value);
        derniere.current = v;
        onChange(v);
      }}
      className="input min-w-[6rem] py-1"
    />
  );
}

export function FormulaireDevis({
  devisId,
  clientId,
  vehicules,
  vehiculeIdInitial,
  lignesInitiales = [],
  commande,
}: {
  devisId?: string;
  clientId: string;
  vehicules: { id: string; libelle: string }[];
  vehiculeIdInitial?: string | null;
  lignesInitiales?: LigneForm[];
  /** Mode « commande » : champs source, mode de remise, adresse, note. */
  commande?: { adresseClient: string; pro: boolean };
}) {
  const [source, setSource] = useState("MANUELLE");
  const [referenceClient, setReferenceClient] = useState("");
  const [modeRemise, setModeRemise] = useState("RETRAIT");
  const [adresseLivraison, setAdresseLivraison] = useState(commande?.adresseClient ?? "");
  const [datePrevue, setDatePrevue] = useState("");
  const [arriveePrevue, setArriveePrevue] = useState("");
  const [notes, setNotes] = useState("");
  const [vehiculeId, setVehiculeId] = useState(vehiculeIdInitial ?? vehicules[0]?.id ?? "");
  const [lignes, setLignes] = useState<LigneForm[]>(lignesInitiales);
  const [q, setQ] = useState("");
  const [trouves, setTrouves] = useState<ProduitTrouve[]>([]);
  const [chezFournisseurs, setChezFournisseurs] = useState<PieceFournisseur[]>([]);
  const [erreur, setErreur] = useState("");
  const [scanInfo, setScanInfo] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  const champRecherche = useRef<HTMLInputElement>(null);
  // Pièce hors catalogue (référence fournisseur saisie à la main)
  const [horsCat, setHorsCat] = useState<{ reference: string; designation: string; prix: string; provenance: string; coefficient: string } | null>(null);

  function ouvrirHorsCatalogue(reference = "") {
    setHorsCat({ reference, designation: "", prix: "", provenance: FOURNISSEURS[0][0], coefficient: "" });
  }

  /** Pièce du catalogue fournisseur : la ligne est pré-remplie (réf., désignation, prix d'achat, fournisseur), reste la marge. */
  function choisirChezFournisseur(p: PieceFournisseur) {
    setHorsCat({
      reference: p.reference,
      designation: p.designation,
      prix: (p.prixAchatHT / 100).toFixed(2).replace(".", ","),
      provenance: p.fournisseur,
      coefficient: "",
    });
    setScanInfo({ ok: true, texte: `${PROVENANCES[p.fournisseur] ?? p.fournisseur} : ${p.reference} — choisissez la marge puis « Ajouter la ligne ».` });
    setQ("");
    setTrouves([]);
    setChezFournisseurs([]);
  }

  function ajouterHorsCatalogue() {
    if (!horsCat) return;
    const reference = horsCat.reference.trim().toUpperCase();
    if (!reference) return setErreur("Indiquez la référence de la pièce hors catalogue.");
    // La désignation est seule imprimée, elle ne doit pas être la référence
    if (!horsCat.designation.trim()) return setErreur("Indiquez la désignation : c'est elle que voit le client.");
    let prix: number;
    try {
      prix = versCentimes(horsCat.prix || "0");
    } catch {
      return setErreur("Prix d'achat HT invalide.");
    }
    const coefficient = Number(horsCat.coefficient) || null;
    if (!prix) return setErreur("Indiquez le prix d'achat HT du fournisseur.");
    if (!coefficient) return setErreur("Choisissez la marge.");
    setErreur("");
    setLignes((ls) => [
      ...ls,
      {
        produitId: null,
        reference,
        designation: horsCat.designation.trim(),
        stock: 0,
        quantite: 1,
        prixUnitaireHT: prixAvecCoefficient(prix, coefficient),
        remisePct: 0,
        tauxTva: 20,
        provenance: horsCat.provenance,
        prixAchatHT: prix,
        coefficient,
        prixFournisseurs: { [horsCat.provenance]: prix },
        prixCatalogueHT: null,
      },
    ]);
    setHorsCat(null);
    setScanInfo({ ok: true, texte: `Ajouté hors catalogue : ${reference}` });
    champRecherche.current?.focus();
  }

  /** Entrée (douchette ou clavier) : code-barres / référence exacte d'abord, sinon 1er résultat de la liste. */
  async function valider(codeCamera?: string) {
    const code = (codeCamera ?? q).trim();
    if (!code) return;
    try {
      const r = await fetch(`/api/recherche?type=code&q=${encodeURIComponent(code)}`);
      const { produit } = r.ok ? await r.json() : { produit: null };
      if (produit) {
        ajouter(produit);
        setScanInfo({ ok: true, texte: `Ajouté : ${produit.reference} — ${produit.designation}` });
        return;
      }
    } catch {
      /* réseau : on tente la liste */
    }
    if (!codeCamera && trouves[0]) {
      ajouter(trouves[0]);
      setScanInfo({ ok: true, texte: `Ajouté : ${trouves[0].reference} — ${trouves[0].designation}` });
      return;
    }
    // Pas au magasin : code-barres ou référence exacte dans un catalogue fournisseur ?
    let fournisseurs = chezFournisseurs;
    if (codeCamera) {
      try {
        const r = await fetch(`/api/recherche?type=produits&q=${encodeURIComponent(code)}`);
        fournisseurs = r.ok ? (await r.json()).fournisseurs ?? [] : [];
      } catch {
        fournisseurs = [];
      }
    }
    const exact = fournisseurs.find((p) => p.gencode === code || p.reference === code.toUpperCase());
    if (exact) {
      choisirChezFournisseur(exact);
    } else if (!codeCamera && fournisseurs[0]) {
      choisirChezFournisseur(fournisseurs[0]);
    } else {
      setScanInfo({ ok: false, texte: `Code inconnu : ${code} — vous pouvez l'ajouter comme pièce hors catalogue.` });
      ouvrirHorsCatalogue(code);
      setQ("");
    }
  }

  useEffect(() => {
    if (q.trim().length < 2) {
      setTrouves([]);
      setChezFournisseurs([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/recherche?type=produits&q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (r.ok) {
          const j = await r.json();
          setTrouves(j.produits);
          setChezFournisseurs(j.fournisseurs ?? []);
        }
      } catch {
        /* annulée */
      }
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  function ajouter(p: ProduitTrouve) {
    setLignes((ls) => {
      const existante = ls.findIndex((l) => l.produitId === p.id);
      if (existante >= 0) return ls.map((l, i) => (i === existante ? { ...l, quantite: l.quantite + 1 } : l));
      // Rupture en magasin : on propose le fournisseur le moins cher (modifiable)
      const provenance = p.stock > 0 ? "STOCK" : (moinsCher(p.prixFournisseurs) ?? "STOCK");
      const prix = { prixAchatStock: p.prixAchatHT, prixFournisseurs: p.prixFournisseurs };
      return [
        ...ls,
        {
          produitId: p.id,
          reference: p.reference,
          designation: p.designation,
          stock: p.stock,
          quantite: 1,
          prixUnitaireHT: p.prixVenteHT,
          remisePct: 0,
          tauxTva: p.tauxTva,
          provenance,
          ...prix,
          prixCatalogueHT: p.prixVenteHT,
          prixAchatHT: prixAchat(prix, provenance),
          coefficient: null,
        },
      ];
    });
    setQ("");
    setTrouves([]);
    setChezFournisseurs([]);
    champRecherche.current?.focus();
  }

  function modifier(i: number, champ: Partial<LigneForm>) {
    setLignes((ls) => ls.map((l, j) => (j === i ? { ...l, ...champ } : l)));
  }

  const totaux = calculerTotaux(lignes);

  function enregistrer() {
    setErreur("");
    const sansAchat = lignes.find((l) => l.coefficient && !l.prixAchatHT);
    if (sansAchat) return setErreur(`Indiquez le prix d'achat de ${sansAchat.reference} pour appliquer la marge.`);
    demarrer(async () => {
      const lignesSaisies = lignes.map((l) => ({
        produitId: l.produitId,
        reference: l.reference,
        designation: l.designation,
        tauxTva: l.tauxTva,
        quantite: l.quantite,
        remisePct: l.remisePct,
        prixUnitaireHT: l.prixUnitaireHT,
        provenance: l.provenance,
        prixAchatHT: l.prixAchatHT ?? null,
        coefficient: l.coefficient ?? null,
      }));
      const r = commande
        ? await enregistrerCommandeAction({
            clientId,
            vehiculeId: vehiculeId || null,
            source,
            referenceClient,
            modeRemise,
            adresseLivraison,
            datePrevue,
            arriveePrevue,
            notes,
            lignes: lignesSaisies,
          })
        : await enregistrerDevisAction({ devisId, clientId, vehiculeId: vehiculeId || null, lignes: lignesSaisies });
      if (r?.erreur) setErreur(r.erreur);
    });
  }

  return (
    <div className="space-y-4">
      {commande && (
        <div className="carte grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label className="block">
            <span className="label">Source</span>
            <select value={source} onChange={(e) => setSource(e.target.value)} className="input">
              <option value="MANUELLE">Manuelle (comptoir, téléphone)</option>
              <option value="API">API</option>
            </select>
          </label>
          <label className="block">
            <span className="label">Référence client (optionnel)</span>
            <input value={referenceClient} onChange={(e) => setReferenceClient(e.target.value)} className="input" placeholder="N° de bon, commande web…" />
          </label>
          <label className="block">
            <span className="label">Remise de la commande</span>
            {commande.pro ? (
              <select value={modeRemise} onChange={(e) => setModeRemise(e.target.value)} className="input">
                <option value="RETRAIT">Retrait au comptoir</option>
                <option value="LIVRAISON">Livraison</option>
              </select>
            ) : (
              <p className="input flex items-center bg-slate-50 text-slate-600" title="La livraison est réservée aux clients pro (entreprise renseignée sur la fiche client).">
                Retrait au comptoir (particulier)
              </p>
            )}
          </label>
          <label className="block">
            <span className="label">Arrivée en magasin prévue</span>
            <input
              type="date"
              value={arriveePrevue}
              onChange={(e) => setArriveePrevue(e.target.value)}
              className="input"
              title="Si la pièce n'est pas en stock : quand le fournisseur la livre au magasin"
            />
          </label>
          <label className="block">
            <span className="label">Date de livraison de la pièce</span>
            <input type="date" value={datePrevue} onChange={(e) => setDatePrevue(e.target.value)} className="input" title="Optionnel : quand la pièce sera remise ou livrée au client" />
          </label>
          <label className="block">
            <span className="label">Note interne</span>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} className="input" placeholder="Optionnel" />
          </label>
          {modeRemise === "LIVRAISON" && (
            <label className="block sm:col-span-2 xl:col-span-3">
              <span className="label">Adresse de livraison</span>
              <input value={adresseLivraison} onChange={(e) => setAdresseLivraison(e.target.value)} className="input" placeholder="N°, rue, code postal, ville" />
            </label>
          )}
        </div>
      )}
      <div className="carte grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Véhicule concerné</span>
          <select value={vehiculeId} onChange={(e) => setVehiculeId(e.target.value)} className="input">
            <option value="">— Aucun —</option>
            {vehicules.map((v) => (
              <option key={v.id} value={v.id}>
                {v.libelle}
              </option>
            ))}
          </select>
        </label>
        <div className="relative">
          <span className="label">Ajouter une pièce — scanner ou taper (référence, nom, véhicule)</span>
          <div className="flex gap-1">
          <input
            ref={champRecherche}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setScanInfo(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                valider();
              }
            }}
            placeholder="Scanner le code-barres, ou ex. FILT-001, plaquettes…"
            className="input"
            autoFocus
          />
          <BoutonScanCamera onScan={(code) => valider(code)} />
          </div>
          {scanInfo && (
            <p className={`mt-1 text-xs font-medium ${scanInfo.ok ? "text-emerald-700" : "text-red-700"}`}>{scanInfo.texte}</p>
          )}
          {!horsCat && (
            <button type="button" onClick={() => ouvrirHorsCatalogue(q.trim())} className="lien mt-1.5 text-xs font-medium">
              + Pièce hors catalogue (référence fournisseur)
            </button>
          )}
          {(trouves.length > 0 || chezFournisseurs.length > 0) && (
            <ul className="absolute z-10 mt-1 max-h-96 w-full overflow-auto rounded-md border border-slate-200 bg-white shadow-lg">
              {trouves.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => ajouter(p)}
                    className="flex w-full justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-orange-50"
                  >
                    <span>
                      <span className="font-mono font-medium">{p.reference}</span> — {p.designation}
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">
                      {p.prixAchatHT > 0 && `achat ${formatEuros(p.prixAchatHT)} · `}vente {formatEuros(p.prixVenteHT)} · stock{" "}
                      <strong className={p.stock === 0 ? "text-red-600" : ""}>{p.stock}</strong>
                    </span>
                  </button>
                </li>
              ))}
              {chezFournisseurs.length > 0 && (
                <li className="border-t border-slate-100 bg-slate-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Chez les fournisseurs</li>
              )}
              {chezFournisseurs.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => choisirChezFournisseur(p)}
                    className="flex w-full justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-orange-50"
                  >
                    <span className="min-w-0">
                      <span className="mr-1.5 rounded bg-marine-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-marine-700">
                        {PROVENANCES[p.fournisseur] ?? p.fournisseur}
                      </span>
                      <span className="font-mono font-medium">{p.reference}</span> — {p.designation}
                      {p.correspondance && <span className="block text-xs text-slate-500">équivalent de {p.correspondance}</span>}
                      {p.observation && (
                        <span className="block text-xs font-medium text-red-600">
                          {p.observation.toLowerCase()}
                          {p.remplacePar && ` → remplacée par ${p.remplacePar}`}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">
                      achat {formatEuros(p.prixAchatHT)}
                      {p.quantite != null && (
                        <>
                          {" "}· dispo <strong className={p.quantite === 0 ? "text-red-600" : ""}>{p.quantite}</strong>
                        </>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {horsCat && (
        <div className="carte border-marine-200 bg-marine-50/40">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2>Pièce hors catalogue</h2>
            <button type="button" onClick={() => setHorsCat(null)} className="text-sm text-slate-500 hover:text-slate-800">
              Annuler
            </button>
          </div>
          <div
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_2fr_8rem_9rem_10rem_auto] xl:items-end"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                ajouterHorsCatalogue();
              }
            }}
          >
            <label className="block">
              <span className="label">Référence *</span>
              <input
                value={horsCat.reference}
                onChange={(e) => setHorsCat({ ...horsCat, reference: e.target.value })}
                className="input font-mono uppercase"
                placeholder="Réf. fournisseur"
                autoFocus
              />
            </label>
            <label className="block">
              <span className="label">Désignation (imprimée) *</span>
              <input
                value={horsCat.designation}
                onChange={(e) => setHorsCat({ ...horsCat, designation: e.target.value })}
                className="input"
                placeholder="Ex. Cardan avant gauche"
              />
            </label>
            <label className="block">
              <span className="label">Prix achat HT (€) *</span>
              <input
                value={horsCat.prix}
                onChange={(e) => setHorsCat({ ...horsCat, prix: e.target.value })}
                className="input"
                inputMode="decimal"
                placeholder="0,00"
              />
            </label>
            <label className="block">
              <span className="label">Fournisseur</span>
              <select
                value={horsCat.provenance}
                onChange={(e) => setHorsCat({ ...horsCat, provenance: e.target.value })}
                className="input"
              >
                {FOURNISSEURS.map(([v, lib]) => (
                  <option key={v} value={v}>
                    {lib}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="label">Marge *</span>
              <select value={horsCat.coefficient} onChange={(e) => setHorsCat({ ...horsCat, coefficient: e.target.value })} className="input">
                <option value="">Choisir…</option>
                {COEFFICIENTS.map((c) => (
                  <option key={c} value={c}>
                    {libelleCoefficient(c)}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" onClick={ajouterHorsCatalogue} className="btn-primaire">
              Ajouter la ligne
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">TVA 20 %. La pièce n'est pas ajoutée au catalogue et ne touche pas au stock du magasin.</p>
        </div>
      )}

      <div className="carte overflow-x-auto p-0">
        <table className="tableau">
          <thead>
            <tr>
              <th>Référence</th>
              <th>Désignation</th>
              <th className="min-w-[11rem]">Provenance</th>
              <th className="w-20">Qté</th>
              <th className="w-28">Achat HT (€)</th>
              <th className="min-w-[9.5rem]">Marge</th>
              <th className="w-28">PU HT (€)</th>
              <th className="text-right">TVA</th>
              <th className="text-right">Total HT</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lignes.length === 0 && (
              <tr>
                <td colSpan={10} className="py-6 text-center text-slate-500">
                  Recherchez une pièce ci-dessus pour l'ajouter.
                </td>
              </tr>
            )}
            {lignes.map((l, i) => (
              <tr key={(l.produitId ?? l.reference) + i}>
                <td className="font-mono">
                  {l.reference}
                  {!l.produitId && <span className="block font-sans text-[11px] text-slate-500">hors catalogue</span>}
                </td>
                <td>
                  {l.designation}
                  {l.provenance === "STOCK" && l.quantite > l.stock && (
                    <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs text-amber-800">
                      stock {l.stock} — choisir un fournisseur ?
                    </span>
                  )}
                </td>
                <td>
                  <select
                    value={l.provenance}
                    onChange={(e) => {
                      const provenance = e.target.value;
                      modifier(i, avecMarge({ ...l, provenance, prixAchatHT: prixAchat(l, provenance) }));
                    }}
                    className={`input min-w-[10.5rem] py-1 ${l.provenance === "STOCK" ? "" : "border-marine-300 bg-marine-50 font-medium text-marine-800"}`}
                    title="D'où vient la pièce : stock du magasin ou fournisseur"
                  >
                    {Object.entries(PROVENANCES).map(([v, lib]) => (
                      <option key={v} value={v} disabled={v === "STOCK" && !l.produitId}>
                        {v === "STOCK"
                          ? `${lib}${l.produitId ? ` (${l.stock})` : ""}${l.prixAchatStock ? ` · achat ${formatEuros(l.prixAchatStock)}` : ""}`
                          : l.prixFournisseurs?.[v] != null
                            ? `${lib} · achat ${formatEuros(l.prixFournisseurs[v])}`
                            : lib}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    type="number"
                    min={1}
                    value={l.quantite}
                    onChange={(e) => modifier(i, { quantite: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
                    className="input py-1"
                  />
                </td>
                <td>
                  <ChampEuros
                    title="Prix d'achat HT : stock magasin ou fournisseur choisi (jamais imprimé)"
                    valeur={l.prixAchatHT ?? null}
                    onChange={(v) => modifier(i, avecMarge({ ...l, prixAchatHT: v }))}
                  />
                </td>
                <td>
                  <select
                    value={l.coefficient ?? (l.prixCatalogueHT != null && l.prixUnitaireHT === l.prixCatalogueHT ? "CATALOGUE" : "LIBRE")}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "CATALOGUE") modifier(i, { coefficient: null, prixUnitaireHT: l.prixCatalogueHT ?? l.prixUnitaireHT });
                      else if (v === "LIBRE") modifier(i, { coefficient: null });
                      else modifier(i, avecMarge({ ...l, coefficient: Number(v) }));
                    }}
                    className="input py-1"
                    title="Marge commerciale : prix de vente = prix d'achat × coefficient"
                  >
                    {l.prixCatalogueHT != null && <option value="CATALOGUE">Prix catalogue</option>}
                    {!l.coefficient && l.prixUnitaireHT !== l.prixCatalogueHT && <option value="LIBRE">Prix libre</option>}
                    {COEFFICIENTS.map((c) => (
                      <option key={c} value={c}>
                        {libelleCoefficient(c)}
                      </option>
                    ))}
                  </select>
                  {!!l.coefficient && !l.prixAchatHT && <span className="text-xs text-red-700">Prix d'achat manquant</span>}
                </td>
                <td>
                  <ChampEuros
                    title="Prix de vente unitaire HT"
                    valeur={l.prixUnitaireHT}
                    onChange={(v) => modifier(i, { prixUnitaireHT: v ?? 0, coefficient: null })}
                  />
                </td>
                <td className="text-right">{l.tauxTva} %</td>
                <td className="text-right font-medium">{formatEuros(montantLigneHT(l))}</td>
                <td>
                  <button
                    type="button"
                    onClick={() => setLignes((ls) => ls.filter((_, j) => j !== i))}
                    className="text-red-600 hover:underline"
                    title="Retirer"
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {erreur && <p className="mb-2 rounded bg-red-50 px-3 py-2 text-sm text-red-800">{erreur}</p>}
          <button onClick={enregistrer} disabled={enCours || lignes.length === 0} className="btn-primaire">
            {enCours ? "Enregistrement…" : commande ? "Créer la commande" : devisId ? "Enregistrer les modifications" : "Créer le devis"}
          </button>
        </div>
        <dl className="carte min-w-64 space-y-1 text-sm">
          <div className="flex justify-between">
            <dt>Total HT</dt>
            <dd>{formatEuros(totaux.totalHT)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>TVA</dt>
            <dd>{formatEuros(totaux.totalTVA)}</dd>
          </div>
          <div className="flex justify-between border-t pt-1 text-lg font-bold">
            <dt>Total TTC</dt>
            <dd>{formatEuros(totaux.totalTTC)}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
