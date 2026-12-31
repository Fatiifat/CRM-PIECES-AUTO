# CRM Pièces Auto

CRM de comptoir pour une boutique de pièces auto : clients et véhicules, devis et suivi, facturation, stock magasin.

## Démarrage

```bash
npm install            # installe et génère le client Prisma
npx prisma db push     # crée la base prisma/crm.db
npm run db:seed        # produits et client de démo
npm run dev            # http://localhost:3000
```

Avant `npm install` : copier `.env.example` en `.env` et y mettre un `AUTH_SECRET` généré avec la commande indiquée dans ce fichier (la valeur d'exemple est refusée).

Au premier démarrage, ouvrir le CRM : la page « Premier démarrage » crée le compte administrateur (elle disparaît dès qu'un compte existe).
Mise à jour d'une installation existante : `npm install` puis `npx prisma db push`.
Avant la mise en service : renseigner les vraies infos boutique dans `src/config/boutique.ts` (SIRET, TVA, adresse : elles apparaissent sur les devis et factures).

En production sur le PC du comptoir : `npm run build` puis `npm start`.

En ligne (serveur) : mise en ligne automatique depuis GitHub (vérification à chaque envoi, déploiement depuis `main`, retour automatique en cas de problème). Tout est expliqué dans [`deploiement/GUIDE.md`](deploiement/GUIDE.md).

## Stack

| Élément | Choix | Raison |
|---|---|---|
| Application | Next.js 15 (TypeScript) + Tailwind | Un seul projet, interface et serveur |
| Base | SQLite via Prisma | Un fichier, rien à installer, sauvegarde simple |
| Logique métier | `src/services/` | Indépendante de l'interface, testée |
| Montants | Entiers en centimes | Aucune erreur d'arrondi |
| PDF | Page d'impression A4 + « Enregistrer en PDF » du navigateur | Aucune dépendance |
| Sécurité | Mots de passe bcrypt, session signée (cookie httpOnly, 12 h), toutes les pages protégées | |

## Workflow commercial

```
CREE → ENVOYE → EN_SUIVI → ACCEPTE → FACTURE (conversion)
  └───────┴─────────┴──→ REFUSE / EXPIRE (auto à la date de validité)
```

- Chaque changement de statut est enregistré dans `HistoriqueStatut` (date, utilisateur, commentaire).
- Un devis peut contenir plusieurs pièces ; il reste modifiable tant qu'il est ouvert (créé / envoyé / en suivi).
- Suivi : date de relance (listée sur le tableau de bord) + notes de suivi.
- **Conversion en facture** (une seule transaction, tout ou rien) : contrôle du stock → décrémentation + journal → numéro continu `FA-AAAA-000001` → copie figée des lignes et du client → devis passé en `FACTURE`. Si une pièce manque, rien n'est enregistré et les pièces manquantes sont listées.
- Paiement : montant encaissé (partiel ou total) + mode → statut Non payée / Partielle / Payée.

## Navigation (refonte du 21/11/2026)

Barre latérale bleu nuit `#1B2A4A`, entrée active en orange `#F0763A` avec un filet à gauche, compteurs rouges sur les éléments en attente.

| Groupe | Entrées |
|---|---|
| COMMERCIAL | Commandes, Livraisons, Devis, Factures, Régularisation paiements, Retours, Avoirs, Remboursements, Clients |
| OPÉRATIONS | Stock, Réception (saisie terrain), Créer un article, Inventaire, Catalogue articles |
| PILOTAGE | KPI Dashboard (`/`), Caisse |

- Les statuts (libellé + couleur du badge) sont définis **une seule fois** dans `src/config/statuts.ts`, puis affichés partout par `StatusBadge`.
- Composants partagés : `Navigation` (barre latérale), `PageHeader` (bouton Retour + titre + actions), `StatusBadge`, `DataTable`, `Alerte`, `Filtres` (dans `src/components/ui.tsx`) et `OrderDocument` (bon de commande).

## Commandes

- Numéro `CMD-AAAAMM-NNNN` (continu par mois). Source : `MANUELLE`, `API`. Remise : retrait au comptoir ou livraison.
- Statuts : `NOUVELLE → EN_PREPARATION → PRETE → EN_LIVRAISON → LIVREE / ECHEC_LIVRAISON` (relivrable). `RETIREE` (« Remis en main propre ») est possible à tout moment avant la remise. `ANNULEE` est possible avant le départ.
- Catalogues fournisseurs (aujourd'hui Safa, marque Technikit) : `scripts/importer-catalogue.ts SAFA tarif.json [--importer]` (JSON produit par `scripts/lire-xlsx.ps1`). Le tarif = prix d'achat. Recherche par réf., code-barres, libellé, véhicule ou référence d'une autre marque (équivalences) ; dans le devis, un clic pré-remplit la ligne (provenance Safa), reste à choisir la marge. La quantité viendra du fichier de stock SFTP (mis à jour toutes les heures).
- **Nouvelle vente** (`/vente`) : client, véhicule, pièce et panier sur un seul écran, puis devis ou commande. `src/services/vente.ts` réunit sur une fiche la pièce du magasin et celle du fournisseur (préfixe `TEC` = Technikit) et ses équivalents ; `src/lib/panier.ts` calcule les prix. Le tarif Safa importé est un prix AVANT remise : il est affiché pour information et n'est jamais repris comme prix d'achat dans cet écran. Rien n'est envoyé au fournisseur (liste à copier).
- Dates de la pièce (optionnelles) : arrivée en magasin prévue (pièce pas en stock ; « en retard » une fois la date passée), « Pièce arrivée » (date du jour proposée) et date de livraison au client. Saisies sur la fiche commande (la livraison aussi à la création) ; affichées sur le bon, la liste des commandes, la page Livraisons et la page de suivi.
- **Doublon** : même client et mêmes lignes (référence × quantité, dans n'importe quel ordre) qu'une commande non annulée des 30 derniers jours. La saisie n'est pas bloquée, mais une alerte « Dupliqué de CMD-… » s'affiche. Le bouton « Dupliquer » crée aussi cette alerte.
- Autres alertes (calculées à l'affichage) : référence inconnue au catalogue (commande API, à relier à un article), prix à 0 €, adresse manquante ou non localisée, stock insuffisant.
- Le bon de commande comporte un QR code « Suivi commande » qui ouvre la page publique `/suivi/<jeton>`, sans connexion et sans les prix. Si l'application est derrière un nom de domaine, mettre `PUBLIC_URL` dans `.env`.
- Facturation depuis la commande : mêmes règles que pour un devis (stock contrôlé et décrémenté, numéro FA continu).
- Livraison : réservée aux clients pro (champ « Entreprise » rempli). Une seule page « Livraisons » : un tableau des commandes à livrer (date prévue, en retard en rouge, client, adresse) avec deux boutons « Livrée » / « Pas livrée » (raison facultative), utilisables à n'importe quelle étape ; puis les livrées des 7 derniers jours. Le livreur enregistré est la personne connectée qui clique.

## Après-vente et caisse

- Retour (depuis une commande ou une facture) → réception (remise en stock optionnelle, tracée au journal) → avoir → remboursement → « Effectué » = sortie de caisse.
- Un avoir ne peut pas dépasser le total de la facture (avoirs précédents compris).
- Caisse : uniquement le **statut de paiement des factures** du mois (payée / partielle / en attente, en retard), avec encaissement rapide. Ce n'est pas une caisse enregistreuse : pas de fond de caisse ni de saisie de mouvements (décision de Sofiane, 21/11/2026).

## Données de démonstration

`npm run db:demo` : 18 commandes, livraisons du jour, retours, avoirs et caisse, toutes fictives. Le script ne fait rien si des commandes existent déjà. Comptes livreurs de démo : `karim@boutique.fr` et `julie@boutique.fr` (mot de passe à définir par un administrateur, dans Utilisateurs). Créer d'abord le compte administrateur.

## Stock magasin

- Le stock ne change **jamais** sans mouvement dans le journal (`ENTREE`, `SORTIE`, `AJUSTEMENT`).
- Entrée de marchandise rapide par référence (Stock → Entrée).
- Inventaire ponctuel : filtrer une zone (ex. `A3`), saisir les quantités comptées, valider → ajustements automatiques.
- Suivi par produit : emplacement, stock, seuil d'alerte, valeur, historique complet des mouvements.

## Scan douchette (code-barres)

Une douchette USB fonctionne comme un clavier (elle tape le code puis Entrée) : rien à installer.
Chaque produit peut avoir un **code-barres (EAN)** : ouvrir la fiche produit, cliquer dans « Code-barres », scanner la boîte, enregistrer.

| Où | Effet d'un scan |
|---|---|
| Devis (champ « Ajouter une pièce ») | Ajoute la pièce ; re-scanner = quantité +1 |
| Stock → Entrée | Entrée de stock enregistrée aussitôt (quantité indiquée, 1 par défaut) |
| Stock → Inventaire | +1 sur la ligne de la pièce dans « Quantité comptée » |
| Barre de recherche du haut | Ouvre la fiche du produit |

La référence fonctionne partout à la place du code-barres.

### Scan avec la caméra du téléphone

Un bouton **📷** est disponible aux mêmes endroits (devis, entrée, inventaire en mode continu, recherche, fiche produit). Il lit les codes EAN-13, EAN-8, UPC, Code 128, Code 39 et ITF, puis fait vibrer le téléphone et émet un bip.

Les navigateurs n'autorisent la caméra qu'en **https://**. Pour utiliser le CRM depuis un téléphone :

```bash
npm run build          # après chaque modification du code
npm run start:reseau   # serveur HTTPS sur le port 3443
```

1. Le téléphone doit être sur le **même Wi-Fi** que le PC.
2. Sur le téléphone, ouvrir l'adresse `https://<IP-du-PC>:3443` affichée au démarrage.
3. Au premier accès, un avertissement de sécurité apparaît (le certificat est local, auto-signé) : choisir « Paramètres avancés », puis « Continuer vers le site ». Autoriser ensuite la caméra.
4. Si Windows demande l'autorisation du pare-feu pour Node.js, cocher « Réseaux privés ».

Le certificat est créé automatiquement dans `certificats/`. Si l'adresse IP du PC change, supprimer ce dossier puis relancer.
L'interface s'adapte aux écrans de téléphone : la barre latérale est remplacée par le bouton « ☰ Menu ».

## Familles de pièces

Les produits sont classés par famille (Freinage, Filtration, Distribution, Éclairage…, liste dans `src/config/categories.ts`).
Page Produits : menu des familles avec le nombre de pièces, tri (référence, désignation, famille, emplacement, stock, prix), filtre « en alerte ».
Champ « Véhicules compatibles » : taper « clio » dans une recherche trouve les pièces compatibles.

## Comptes utilisateurs

Menu **Utilisateurs** (bas de la barre latérale) :
- **Administrateur** : crée les comptes vendeurs, réinitialise un mot de passe oublié, change un rôle, désactive ou réactive un compte.
- **Vendeur** : accès à tout le CRM. Dans « Mon compte », il peut seulement changer son mot de passe.
- Les comptes ne sont jamais supprimés : un compte désactivé ne peut plus se connecter (coupure immédiate), mais son nom reste dans l'historique.
- Sécurités : mot de passe de 8 caractères minimum, mots de passe courants refusés ; 5 essais ratés bloquent le compte 15 minutes (une réinitialisation le débloque) ; changer un mot de passe ferme les sessions ouvertes ; impossible de se désactiver soi-même, il reste toujours au moins un administrateur actif.

## Comptoir

- Touche **/** : recherche globale (référence, pièce, client, téléphone, immatriculation même partielle, n° devis/facture). Entrée ouvre le 1er résultat.
- Boutons rapides en haut : + Devis, + Client, + Entrée stock.
- Dans un devis : taper une référence puis Entrée ajoute la pièce.

## Tests

```bash
npm test
```

Tests sur une base dédiée (`prisma/test.db`) : calculs, clients, comptes utilisateurs, stock, statuts de devis (transitions autorisées et interdites, traçabilité datée, expiration), facturation (décrémentation, quantités cumulées, annulation complète si stock insuffisant, double facturation, numérotation sans trou), paiements.

## Sauvegarde

```bash
npm run sauvegarde
```

Copie cohérente de la base (même application ouverte) dans `sauvegardes/crm-AAAA-MM-JJ_HH-MM.db`, avec les 30 dernières conservées. Dossier configurable : variable `DOSSIER_SAUVEGARDE` (ex. un dossier OneDrive ou une clé USB).

À planifier chaque soir avec le Planificateur de tâches Windows (action : `cmd /c cd /d C:\chemin\crm-pieces-auto && npm run sauvegarde`).
Restaurer = arrêter l'application, remplacer `prisma/crm.db` par la sauvegarde, relancer.

Recommandé : activer BitLocker sur le PC (la base contient des données clients) et garder une copie des sauvegardes hors du PC.

## Arborescence

```
prisma/schema.prisma        modèle de données
prisma/seed.ts              données de démarrage
scripts/sauvegarde.ts
src/config/boutique.ts      identité et mentions légales
src/lib/                    db, auth/session, montants, formats
src/services/               clients, produits, stock, devis, factures, numerotation
src/app/actions/            actions serveur (formulaires)
src/app/(app)/              pages : tableau de bord, clients, produits, stock, devis, factures
src/app/impression/         devis et factures imprimables
tests/                      tests Vitest
```
