#!/usr/bin/env bash
# Ships the working tree to the server, builds it there and restarts the service.
#   DEPLOY_HOST=1.2.3.4 DEPLOY_KEY=~/.ssh/key.pem bash deploy/push.sh
set -euo pipefail

: "${DEPLOY_HOST:?set DEPLOY_HOST}"
: "${DEPLOY_KEY:?set DEPLOY_KEY to the ssh key file}"
SSH="ssh -i $DEPLOY_KEY -o StrictHostKeyChecking=accept-new ${DEPLOY_USER:-ubuntu}@$DEPLOY_HOST"

tar czf - --exclude=node_modules --exclude=.next --exclude=.git --exclude=data --exclude='.env*' --exclude='*.pem' \
  --exclude=panel/dist --exclude=.claude --exclude=CLAUDE.md . |
  $SSH 'sudo rm -rf /opt/app.new && sudo mkdir -p /opt/app.new && sudo tar xzf - -C /opt/app.new && sudo chown -R app:app /opt/app.new'

$SSH 'set -e
cd /opt/app.new
sudo -u app -H npm ci --no-audit --no-fund
sudo -u app -H env APP_URL="$(grep -oP "APP_URL=\K.*" /etc/systemd/system/team04-app.service)" npm run build
sudo systemctl stop team04-app || true
sudo rm -rf /opt/app.old && sudo mv /opt/app /opt/app.old && sudo mv /opt/app.new /opt/app
sudo systemctl start team04-app
sleep 3
systemctl is-active team04-app
curl -s -o /dev/null -w "local http %{http_code}\n" http://127.0.0.1:3000/'
