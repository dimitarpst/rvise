#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu server: Node, Caddy, swap, the service and the HTTPS site.
# Run as root on the server:  SITE_HOST=your.domain bash setup.sh
set -euo pipefail

: "${SITE_HOST:?set SITE_HOST to the public hostname}"
APP_DIR=/opt/app
SERVICE=team04-app

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https

# Swap, so a production build fits on a small instance.
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# Node 24
if ! command -v node >/dev/null || [ "$(node -v | cut -c2-3)" != "24" ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

# Caddy, which gets and renews the HTTPS certificate by itself.
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

id app >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin app
mkdir -p "$APP_DIR" /var/lib/app
chown -R app:app "$APP_DIR" /var/lib/app
touch /etc/app.env && chmod 600 /etc/app.env
# Sign-in needs a secret of its own. Made once, never shown.
grep -q '^AUTH_SECRET=' /etc/app.env || { echo "AUTH_SECRET=$(openssl rand -base64 32)"; echo "AUTH_URL=https://$SITE_HOST"; } >> /etc/app.env

cat > /etc/caddy/Caddyfile <<CADDY
$SITE_HOST {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3000 {
		flush_interval -1
	}
}
CADDY

cat > /etc/systemd/system/$SERVICE.service <<UNIT
[Unit]
Description=Study app (Next.js and MCP endpoint)
After=network-online.target
Wants=network-online.target

[Service]
User=app
WorkingDirectory=$APP_DIR
EnvironmentFile=/etc/app.env
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=DATA_DIR=/var/lib/app
Environment=APP_URL=https://$SITE_HOST
ExecStart=/usr/bin/npm start -- -H 127.0.0.1 -p 3000
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable $SERVICE
systemctl reload caddy || systemctl restart caddy
echo "setup done"
