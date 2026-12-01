// Familles de pièces (classement type magasin auto : Carter-Cash, Norauto…).
// Pour en ajouter une : l'ajouter à cette liste, c'est tout.
export const CATEGORIES = [
  "Freinage",
  "Filtration",
  "Huiles et liquides",
  "Distribution et courroies",
  "Allumage et préchauffage",
  "Batteries et démarrage",
  "Éclairage",
  "Essuie-glaces",
  "Suspension et direction",
  "Embrayage et transmission",
  "Refroidissement",
  "Échappement",
  "Moteur",
  "Électricité",
  "Carrosserie",
  "Accessoires et équipement",
] as const;

export type Categorie = (typeof CATEGORIES)[number];
