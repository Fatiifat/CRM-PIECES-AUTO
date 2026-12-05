import { Champ } from "./ui";

type ClientInitial = {
  nom?: string;
  entreprise?: string | null;
  telephone?: string | null;
  email?: string | null;
  adresse?: string | null;
  codePostal?: string | null;
  ville?: string | null;
  notes?: string | null;
};

export function ChampsClient({ c = {} }: { c?: ClientInitial }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Champ label="Nom et prénom" name="nom" defaultValue={c.nom} required autoFocus className="uppercase" placeholder="DUPONT JEAN" />
      <Champ label="Entreprise (clients pro uniquement : permet la livraison)" name="entreprise" defaultValue={c.entreprise} />
      <Champ label="Téléphone" name="telephone" defaultValue={c.telephone} type="tel" />
      <Champ label="Email" name="email" defaultValue={c.email} type="email" />
      <div className="sm:col-span-2">
        <Champ label="Adresse" name="adresse" defaultValue={c.adresse} />
      </div>
      <Champ label="Code postal" name="codePostal" defaultValue={c.codePostal} />
      <Champ label="Ville" name="ville" defaultValue={c.ville} />
      <label className="block sm:col-span-2">
        <span className="label">Notes</span>
        <textarea name="notes" defaultValue={c.notes ?? ""} rows={2} className="input" />
      </label>
    </div>
  );
}

export function ChampsVehicule() {
  return (
    <div className="grid gap-3 sm:grid-cols-5">
      <Champ label="Marque" name="marque" placeholder="Peugeot" />
      <Champ label="Modèle" name="modele" placeholder="208 1.2 PureTech" />
      <Champ label="Année" name="annee" type="number" min={1900} />
      <Champ label="Immatriculation" name="immatriculation" placeholder="AB-123-CD" />
      <Champ label="N° châssis (VIN)" name="vin" />
    </div>
  );
}
