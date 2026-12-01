// Localisation d'une adresse française (pour la carte de tournée).
// Service public gratuit de la Base Adresse Nationale (api-adresse.data.gouv.fr), sans clé.
// En cas d'échec (pas d'internet, adresse floue), on renvoie null : la commande reste valable,
// une alerte « Adresse non localisée » s'affiche simplement.
export async function geocoder(adresse: string | null | undefined): Promise<{ latitude: number; longitude: number } | null> {
  if (!adresse?.trim() || process.env.VITEST) return null;
  try {
    const r = await fetch(`https://api-adresse.data.gouv.fr/search/?limit=1&q=${encodeURIComponent(adresse)}`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) return null;
    const json = (await r.json()) as { features?: { geometry: { coordinates: [number, number] }; properties: { score: number } }[] };
    const f = json.features?.[0];
    if (!f || f.properties.score < 0.5) return null;
    const [longitude, latitude] = f.geometry.coordinates;
    return { latitude, longitude };
  } catch {
    return null;
  }
}
