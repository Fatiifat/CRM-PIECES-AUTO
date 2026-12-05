#!/usr/bin/env bash
# Met en ligne une version du CRM sur le serveur. Lancé par GitHub Actions (ou à la main, en tant que « crm »).
# Usage : deployer.sh /chemin/crm.tar.gz <commit>
#
# Disposition sur le serveur :
#   /srv/crm/versions/<date>-<commit>/   une version complète (code, dépendances, construction)
#   /srv/crm/courant -> versions/…       la version en ligne (lien)
#   /srv/crm/partage/.env                réglages et secrets (jamais dans GitHub)
#   /srv/crm/partage/crm.db              la base, commune à toutes les versions
#   /srv/crm/partage/sauvegardes/        sauvegardes de la base (une avant chaque mise en ligne)
#
# Étapes : préparation complète de la nouvelle version À CÔTÉ de celle en ligne → sauvegarde de la base →
# mise à jour de la structure de la base (refusée si elle supprimerait des données) → bascule → contrôle.
# Si le CRM ne répond pas correctement après la bascule : retour automatique à la version précédente.
set -euo pipefail

ARCHIVE="${1:?archive manquante}"
COMMIT="${2:?commit manquant}"
RACINE=/srv/crm
PARTAGE="$RACINE/partage"
VERSIONS="$RACINE/versions"
NOUVELLE="$VERSIONS/$(date +%Y%m%d-%H%M%S)-${COMMIT:0:7}"
A_GARDER=4
PORT="${PORT_CRM:-3000}"
export CHECKPOINT_DISABLE=1 NEXT_TELEMETRY_DISABLED=1 # pas d'appels réseau inutiles pendant la mise en ligne

journal() { echo "[$(date '+%F %T')] $*"; }
echec() { journal "ÉCHEC : $*"; exit 1; }

[ -f "$PARTAGE/.env" ] || echec "$PARTAGE/.env manquant (voir deploiement/GUIDE.md)"
mkdir -p "$VERSIONS" "$PARTAGE/sauvegardes"

# Tant que la bascule n'a pas eu lieu, un échec ne touche pas au CRM en ligne : on efface juste la version préparée
trap 'journal "Préparation interrompue : le CRM en ligne n est pas modifié"; rm -rf "$NOUVELLE"' ERR

journal "Préparation de la version $COMMIT"
mkdir "$NOUVELLE"
tar -xzf "$ARCHIVE" -C "$NOUVELLE"
ln -s "$PARTAGE/.env" "$NOUVELLE/.env"
printf 'VERSION_CRM=%s\n' "$COMMIT" > "$NOUVELLE/.env.production.local"
cd "$NOUVELLE"

journal "Installation des dépendances"
npm ci --no-audit --no-fund
journal "Construction"
npm run build

if [ -f "$PARTAGE/crm.db" ]; then
  journal "Sauvegarde de la base avant mise à jour"
  DOSSIER_SAUVEGARDE="$PARTAGE/sauvegardes" ./node_modules/.bin/tsx scripts/sauvegarde.ts
fi
journal "Mise à jour de la structure de la base"
# Sans --accept-data-loss : si un changement devait effacer des données, Prisma refuse et la mise en ligne s'arrête ici
./node_modules/.bin/prisma db push --skip-generate

trap - ERR

PRECEDENTE="$(readlink -f "$RACINE/courant" 2>/dev/null || true)"
basculer() {
  ln -sfn "$1" "$RACINE/courant.nouveau"
  mv -Tf "$RACINE/courant.nouveau" "$RACINE/courant"
  sudo /usr/bin/systemctl restart crm
}
# Le CRM répond, sa base est lisible, et c'est bien la version attendue (2 minutes au plus)
repond() {
  for _ in $(seq 1 60); do
    if curl -fsS --max-time 3 "http://127.0.0.1:$PORT/api/sante" 2>/dev/null | grep -q "\"version\":\"$1\""; then return 0; fi
    sleep 2
  done
  return 1
}

journal "Bascule sur la nouvelle version"
basculer "$NOUVELLE"
if repond "$COMMIT"; then
  journal "En ligne : version $COMMIT"
else
  journal "Le CRM ne répond pas correctement avec la nouvelle version"
  if [ -n "$PRECEDENTE" ] && [ -d "$PRECEDENTE" ]; then
    journal "Retour automatique à la version précédente : $(basename "$PRECEDENTE")"
    basculer "$PRECEDENTE"
  fi
  echec "version $COMMIT non mise en ligne (détails : journalctl -u crm -n 100)"
fi

# Ménage : on garde les dernières versions pour pouvoir revenir en arrière (jamais celle en ligne)
EN_LIGNE="$(readlink -f "$RACINE/courant")"
ls -1d "$VERSIONS"/*/ | sed 's:/$::' | sort -r | tail -n +$((A_GARDER + 1)) | while read -r v; do
  [ "$v" = "$EN_LIGNE" ] || rm -rf "$v"
done
journal "Terminé"
