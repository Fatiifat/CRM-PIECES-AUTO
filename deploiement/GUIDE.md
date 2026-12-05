# Mise en ligne automatique du CRM (CI / CD)

## Le principe

```
 Modification (avec Claude Code)          GitHub                                  Serveur OVH
 ───────────────────────────────          ──────                                  ───────────
 1. travail sur une branche  ──envoi──▶  2. Vérification automatique
                                            (types, 140+ tests, construction)
                                            ✔ vert / ✘ rouge (mail si rouge)
 3. vous validez  ──fusion dans main──▶  4. Vérification à nouveau
                                          5. Mise en ligne  ──────────────────▶  6. nouvelle version préparée à côté
                                                                                  7. sauvegarde de la base
                                                                                  8. bascule + contrôle /api/sante
                                                                                  9. si problème : retour automatique
                                                                                     à la version précédente
```

- **Rien ne part en ligne sans votre accord** : seule la fusion dans `main` déclenche la mise en ligne.
- **Le CRM en ligne n'est jamais cassé par une mise en ligne ratée** : la nouvelle version est entièrement préparée à côté ;
  si elle ne répond pas correctement, l'ancienne est remise en service en quelques secondes.
- **La base n'est jamais effacée** : sauvegarde avant chaque mise en ligne, et un changement qui supprimerait des données
  est refusé (la mise en ligne s'arrête, le CRM en ligne ne bouge pas).
- **Aucun secret dans GitHub** : les réglages (mot de passe de session, futurs identifiants SFTP Safa…) sont dans
  `/srv/crm/partage/.env` sur le serveur uniquement.

## Au quotidien

1. Vous demandez une modification à Claude Code.
2. Claude travaille sur une branche, lance les tests, envoie la branche sur GitHub → la vérification tourne (onglet *Actions*).
3. Vous testez si besoin, puis vous dites « on met en ligne » → Claude fusionne dans `main` et envoie.
4. 5 à 10 minutes plus tard, la nouvelle version est en ligne (onglet *Actions* : ✔ « Mettre en ligne »).

En cas d'échec, GitHub envoie un mail ; le CRM en ligne reste sur la version d'avant.

## Revenir en arrière à la main (si un souci est vu après coup)

Sur le serveur : `ssh crm@IP_DU_SERVEUR`, puis :

```bash
bash /srv/crm/courant/deploiement/retour-arriere.sh
```

Les 4 dernières versions sont gardées. La base n'est pas remise en arrière (les ventes saisies sont conservées) ;
les sauvegardes sont dans `/srv/crm/partage/sauvegardes`.

---

## Mise en place (une seule fois, à la création du serveur)

### 1. Clé de déploiement (sur votre PC, PowerShell)

```powershell
ssh-keygen -t ed25519 -C crm-deploiement -N '""' -f "$HOME\.ssh\crm-deploiement"
```

Deux fichiers sont créés dans `C:\Users\<vous>\.ssh\` :
- `crm-deploiement.pub` → la clé **publique** (étape 2) ;
- `crm-deploiement` → la clé **privée** (étape 3). Ne la donnez à personne, ne la collez nulle part ailleurs que dans GitHub.

### 2. Préparer le serveur (une fois le VPS OVH créé et le domaine pointé vers son IP)

Copier le dossier `deploiement/` sur le serveur, puis s'y connecter en root et lancer :

```bash
DOMAINE=crm.votre-domaine.fr CLE_PUBLIQUE="contenu de crm-deploiement.pub" bash installer-serveur.sh
```

Le script installe Node.js 22, Caddy (HTTPS automatique), le pare-feu, les mises à jour de sécurité automatiques,
crée l'utilisateur `crm`, les dossiers, les réglages (`.env` avec un secret de session généré sur place) et le service.
À la fin, il affiche une ligne « empreinte du serveur » à garder pour l'étape 3.

### 3. Secrets GitHub (vous-même, dans le navigateur)

Dépôt GitHub → *Settings* → *Secrets and variables* → *Actions* :

| Onglet | Nom | Valeur |
|---|---|---|
| Secrets | `DEPLOY_HOST` | l'IP du serveur |
| Secrets | `DEPLOY_USER` | `crm` |
| Secrets | `DEPLOY_SSH_KEY` | tout le contenu du fichier **privé** `crm-deploiement` |
| Secrets | `DEPLOY_KNOWN_HOSTS` | la ligne « empreinte » affichée à la fin de l'étape 2 |
| Secrets | `DEPLOY_PORT` | (facultatif) seulement si SSH n'est pas sur le port 22 |
| Variables | `DEPLOIEMENT_ACTIF` | `true` (tant qu'elle n'existe pas, seule la vérification tourne) |

### 4. Protections conseillées (GitHub → *Settings*)

- *Branches* → règle sur `main` : « Require status checks to pass » → cocher **Vérifier (types, tests, construction)**.
  Une version rouge ne peut alors pas être fusionnée.
- *Environments* → `production` → « Required reviewers » : vous-même. GitHub vous demande alors un clic
  « Approve » avant chaque mise en ligne (facultatif : la fusion dans `main` est déjà votre validation).

### 5. Première mise en ligne

Fusionner dans `main` (ou *Actions* → *CI / CD* → *Run workflow* sur `main`). Puis ouvrir `https://crm.votre-domaine.fr` :
la page « Premier démarrage » crée le compte administrateur.

## Fichiers

| Fichier | Rôle |
|---|---|
| `.github/workflows/ci-cd.yml` | Vérification à chaque envoi, mise en ligne depuis `main` |
| `deploiement/deployer.sh` | Mise en ligne sur le serveur (préparation, sauvegarde, bascule, contrôle, retour auto) |
| `deploiement/retour-arriere.sh` | Retour manuel à une version précédente |
| `deploiement/installer-serveur.sh` | Préparation unique du serveur |
| `deploiement/crm.service` | Service systemd du CRM (redémarre seul en cas d'arrêt) |
| `deploiement/Caddyfile` | HTTPS automatique devant le CRM |
| `src/app/api/sante/route.ts` | Page de santé publique (aucune donnée) : `{"ok":true,"version":"<commit>"}` |
