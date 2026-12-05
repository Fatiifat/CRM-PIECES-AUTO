#!/usr/bin/env bash
# Revient à la version précédente du CRM, en une commande (sur le serveur, en tant que « crm ») :
#   bash /srv/crm/courant/deploiement/retour-arriere.sh            → version juste avant celle en ligne
#   bash /srv/crm/courant/deploiement/retour-arriere.sh <dossier>  → une version précise de /srv/crm/versions
# La base n'est PAS remise en arrière (les ventes saisies depuis sont gardées) ;
# les sauvegardes sont dans /srv/crm/partage/sauvegardes si besoin.
set -euo pipefail

RACINE=/srv/crm
PORT="${PORT_CRM:-3000}"
EN_LIGNE="$(readlink -f "$RACINE/courant")"
mapfile -t TOUTES < <(ls -1d "$RACINE/versions"/*/ | sed 's:/$::' | sort -r)

if [ $# -ge 1 ]; then
  CIBLE="$(readlink -f "$RACINE/versions/$(basename "$1")")"
else
  CIBLE=""
  for i in "${!TOUTES[@]}"; do
    if [ "${TOUTES[$i]}" = "$EN_LIGNE" ] && [ $((i + 1)) -lt ${#TOUTES[@]} ]; then CIBLE="${TOUTES[$((i + 1))]}"; fi
  done
fi
[ -n "$CIBLE" ] && [ -d "$CIBLE" ] || { echo "Aucune version précédente disponible. Versions : ${TOUTES[*]##*/}"; exit 1; }

echo "En ligne : $(basename "$EN_LIGNE") → retour à : $(basename "$CIBLE")"
ln -sfn "$CIBLE" "$RACINE/courant.nouveau"
mv -Tf "$RACINE/courant.nouveau" "$RACINE/courant"
sudo /usr/bin/systemctl restart crm

for _ in $(seq 1 60); do
  if curl -fsS --max-time 3 "http://127.0.0.1:$PORT/api/sante" 2>/dev/null | grep -q '"ok":true'; then
    echo "OK : le CRM répond avec $(basename "$CIBLE")"
    exit 0
  fi
  sleep 2
done
echo "Le CRM ne répond pas : voir journalctl -u crm -n 100"
exit 1
