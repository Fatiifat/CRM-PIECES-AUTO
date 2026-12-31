#!/usr/bin/env bash
# Préparation UNIQUE d'un serveur neuf (Ubuntu 24.04, OVH) pour recevoir le CRM. À lancer en root :
#   DOMAINE=crm.ma-boutique.fr CLE_PUBLIQUE="ssh-ed25519 AAAA… crm-deploiement" bash installer-serveur.sh
# DOMAINE      : l'adresse du CRM (le domaine doit déjà pointer vers l'IP du serveur, pour le certificat HTTPS)
# CLE_PUBLIQUE : la partie PUBLIQUE de la clé de déploiement (voir GUIDE.md) ; la partie privée va dans GitHub
# Le script peut être relancé sans risque : il ne remplace ni la base ni les réglages existants.
set -euo pipefail

: "${DOMAINE:?indiquez DOMAINE=…}"
: "${CLE_PUBLIQUE:?indiquez CLE_PUBLIQUE=…}"
[ "$(id -u)" -eq 0 ] || { echo "À lancer en root (sudo)."; exit 1; }
ICI="$(cd "$(dirname "$0")" && pwd)"
RACINE=/srv/crm

export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a # aucune question pendant l'installation

echo "== Heure de Paris et réserve de mémoire (2 Go, pour la construction des nouvelles versions)"
timedatectl set-timezone Europe/Paris
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
swapon -a
echo "== Mises à jour et outils"
apt-get update
apt-get -y upgrade
apt-get install -y curl ca-certificates gnupg git sqlite3 ufw unattended-upgrades debian-keyring debian-archive-keyring apt-transport-https
dpkg-reconfigure -f noninteractive unattended-upgrades # mises à jour de sécurité automatiques

echo "== Node.js 22 (dépôt officiel NodeSource)"
if ! node --version 2>/dev/null | grep -q '^v22\.'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "== Caddy (HTTPS automatique, dépôt officiel)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update
  apt-get install -y caddy
fi
sed "s/DOMAINE/$DOMAINE/" "$ICI/Caddyfile" > /etc/caddy/Caddyfile
systemctl reload caddy || systemctl restart caddy

echo "== Utilisateur « crm » et dossiers"
id crm >/dev/null 2>&1 || useradd --system --home-dir "$RACINE" --create-home --shell /bin/bash crm
install -d -o crm -g crm -m 750 "$RACINE" "$RACINE/versions" "$RACINE/partage" "$RACINE/partage/sauvegardes"
if [ ! -f "$RACINE/partage/.env" ]; then
  cat > "$RACINE/partage/.env" <<EOF
DATABASE_URL="file:$RACINE/partage/crm.db"
AUTH_SECRET="$(openssl rand -hex 32)"
PUBLIC_URL="https://$DOMAINE"
EOF
  chown crm:crm "$RACINE/partage/.env"
  chmod 600 "$RACINE/partage/.env"
fi

echo "== Accès SSH de GitHub (clé de déploiement)"
install -d -o crm -g crm -m 700 "$RACINE/.ssh"
touch "$RACINE/.ssh/authorized_keys"
grep -qxF "$CLE_PUBLIQUE" "$RACINE/.ssh/authorized_keys" || echo "$CLE_PUBLIQUE" >> "$RACINE/.ssh/authorized_keys"
chown crm:crm "$RACINE/.ssh/authorized_keys"
chmod 600 "$RACINE/.ssh/authorized_keys"

echo "== Droit limité : « crm » peut seulement redémarrer le CRM"
echo 'crm ALL=(root) NOPASSWD: /usr/bin/systemctl restart crm' > /etc/sudoers.d/crm-deploiement
chmod 440 /etc/sudoers.d/crm-deploiement
visudo -cf /etc/sudoers.d/crm-deploiement

echo "== Service du CRM"
install -m 644 "$ICI/crm.service" /etc/systemd/system/crm.service
systemctl daemon-reload
systemctl enable crm # il démarrera à la première mise en ligne

echo "== Pare-feu : SSH, HTTP, HTTPS seulement"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo
IP="$(hostname -I | cut -d' ' -f1)"
echo "Serveur prêt (IP $IP). Ligne à copier dans le secret GitHub DEPLOY_KNOWN_HOSTS (avec DEPLOY_HOST=$IP) :"
ssh-keyscan -t ed25519 localhost 2>/dev/null | sed "s/^localhost/$IP/"
