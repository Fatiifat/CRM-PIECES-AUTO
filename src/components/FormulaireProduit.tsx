import { CATEGORIES } from "@/config/categories";
import { versEurosSaisie } from "@/lib/montants";
import { ChampCodeBarre } from "./ChampCodeBarre";
import { Champ } from "./ui";

type ProduitInitial = {
  reference?: string;
  codeBarre?: string | null;
  designation?: string;
  categorie?: string | null;
  compatibilite?: string | null;
  marque?: string | null;
  emplacement?: string | null;
  prixAchatHT?: number;
  prixVenteHT?: number;
  tauxTva?: number;
  seuilAlerte?: number;
};

export function ChampsProduit({ p = {}, avecStockInitial }: { p?: ProduitInitial; avecStockInitial?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <Champ label="Référence" name="reference" defaultValue={p.reference} required autoFocus={avecStockInitial} />
      <ChampCodeBarre defaultValue={p.codeBarre} />
      <div className="sm:col-span-2">
        <Champ label="Désignation" name="designation" defaultValue={p.designation} required />
      </div>
      <label className="block">
        <span className="label">Famille</span>
        <select name="categorie" defaultValue={p.categorie ?? ""} className="input">
          <option value="">— Non classé —</option>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <Champ label="Marque" name="marque" defaultValue={p.marque} />
      <div className="sm:col-span-2">
        <Champ
          label="Véhicules compatibles"
          name="compatibilite"
          defaultValue={p.compatibilite}
          placeholder="ex. Clio III, Mégane II 1.5 dCi, 308 1.6 HDi"
        />
      </div>
      <Champ label="Emplacement magasin" name="emplacement" defaultValue={p.emplacement} placeholder="A3-2" />
      <Champ
        label="Prix achat HT (€)"
        name="prixAchatHT"
        defaultValue={p.prixAchatHT != null ? versEurosSaisie(p.prixAchatHT) : ""}
        placeholder="0,00"
      />
      <Champ
        label="Prix vente HT (€)"
        name="prixVenteHT"
        defaultValue={p.prixVenteHT != null ? versEurosSaisie(p.prixVenteHT) : ""}
        placeholder="0,00"
        required
      />
      <label className="block">
        <span className="label">TVA</span>
        <select name="tauxTva" defaultValue={String(p.tauxTva ?? 20)} className="input">
          <option value="20">20 %</option>
          <option value="10">10 %</option>
          <option value="5.5">5,5 %</option>
          <option value="0">0 %</option>
        </select>
      </label>
      <Champ label="Seuil d'alerte" name="seuilAlerte" type="number" min={0} defaultValue={p.seuilAlerte ?? 0} />
      {avecStockInitial && <Champ label="Stock initial" name="stockInitial" type="number" min={0} defaultValue={0} />}
    </div>
  );
}
