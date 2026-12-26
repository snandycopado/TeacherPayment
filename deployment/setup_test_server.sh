#!/bin/bash
# Prepares ONE small Ubuntu server for TESTING: database, backend and website.
# Payments stay in TEST mode, so use only made-up data here.
#
# Run it on the server:   sudo bash setup_test_server.sh
# Run it again to update: it gets the newest code and keeps the data.
# With your own domain:   sudo bash setup_test_server.sh app.yoursite.com

set -euo pipefail   # stop at the first error

CODE_ADDRESS="https://github.com/snandycopado/TeacherPayment"
FOLDER="/opt/tuition"
SETTINGS="$FOLDER/backend/.env"

if [ "$(id -u)" -ne 0 ]; then
  echo "Please start this script with sudo."
  exit 1
fi

run_as_app() { sudo -u tuition -H "$@"; }

# HTTPS needs a name, not only a number. The free service sslip.io gives
# every IP address a name: 1.2.3.4 becomes 1-2-3-4.sslip.io
DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  IP_ADDRESS="$(curl -fsS4 https://checkip.amazonaws.com)"
  DOMAIN="${IP_ADDRESS//./-}.sslip.io"
fi
echo "=== The address will be https://$DOMAIN"

echo "=== 1. Extra memory from the disk, because the server is small"
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi
swapon -a

echo "=== 2. Programs"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
apt-get update
apt-get install -y curl git openssl postgresql python3-venv caddy
if ! command -v node > /dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_24.x -o /tmp/setup_node.sh
  bash /tmp/setup_node.sh
  apt-get install -y nodejs
fi

echo "=== 3. Code"
if ! id tuition > /dev/null 2>&1; then
  useradd --system --create-home --shell /usr/sbin/nologin tuition
fi
if [ ! -d "$FOLDER/.git" ]; then
  install -d -o tuition -g tuition "$FOLDER"
  run_as_app git clone "$CODE_ADDRESS" "$FOLDER"
else
  run_as_app git -C "$FOLDER" pull --ff-only
fi

echo "=== 4. Settings, with new random passwords the first time"
if [ ! -f "$SETTINGS" ]; then
  install -m 600 -o tuition -g tuition /dev/null "$SETTINGS"
  cat > "$SETTINGS" <<END
# "development" allows TEST payments. Never use this server for real money.
APP_ENV=development
PAYMENT_GATEWAY=TEST
APP_TIMEZONE=Asia/Kolkata
DATABASE_URL=postgresql://tuition:$(openssl rand -hex 24)@localhost:5432/tuition_fees
DEMO_PASSWORD=$(openssl rand -hex 6)
END
fi
sed -i '/^FRONTEND_ORIGINS=/d' "$SETTINGS"
echo "FRONTEND_ORIGINS=https://$DOMAIN" >> "$SETTINGS"

echo "=== 5. Database"
DATABASE_PASSWORD="$(sed -n 's|^DATABASE_URL=postgresql://tuition:\(.*\)@.*|\1|p' "$SETTINGS")"
systemctl enable --now postgresql
cd /tmp   # the postgres user cannot open every folder
if [ -z "$(sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname = 'tuition'")" ]; then
  sudo -u postgres psql -qc "CREATE ROLE tuition LOGIN"
fi
echo "ALTER ROLE tuition PASSWORD '$DATABASE_PASSWORD'" | sudo -u postgres psql -q
if [ -z "$(sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'tuition_fees'")" ]; then
  sudo -u postgres createdb --owner=tuition --encoding=UTF8 --template=template0 tuition_fees
fi

echo "=== 6. Backend"
cd "$FOLDER/backend"
[ -d .venv ] || run_as_app python3 -m venv .venv
run_as_app .venv/bin/pip install --quiet -r requirements.txt
run_as_app .venv/bin/python -m scripts.setup_database
if [ -z "$(cd /tmp && sudo -u postgres psql -d tuition_fees -tAc "SELECT 1 FROM users WHERE email = 'admin@example.com'")" ]; then
  run_as_app .venv/bin/python -m scripts.add_demo_data
fi
cat > /etc/systemd/system/tuition.service <<END
[Unit]
Description=Tuition Fee API
After=network.target postgresql.service

[Service]
User=tuition
WorkingDirectory=$FOLDER/backend
ExecStart=$FOLDER/backend/.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
END
systemctl daemon-reload
systemctl enable tuition
systemctl restart tuition

echo "=== 7. Website"
cd "$FOLDER/frontend"
run_as_app npm ci --no-fund --no-audit
run_as_app npm run build

echo "=== 8. HTTPS. Caddy gets the certificate and renews it by itself"
cat > /etc/caddy/Caddyfile <<END
$DOMAIN {
	encode gzip
	header X-Robots-Tag noindex
	handle /api/* {
		reverse_proxy 127.0.0.1:8000
	}
	handle {
		root * $FOLDER/frontend/dist
		try_files {path} /index.html
		file_server
	}
}
END
systemctl enable caddy
systemctl restart caddy

echo "=== 9. Check from the outside"
for attempt in $(seq 1 30); do
  if curl -fsS -m 5 "https://$DOMAIN/api/health" 2> /dev/null; then
    echo
    echo "READY: https://$DOMAIN"
    echo "Logins: admin@example.com, teacher@example.com, student@example.com"
    echo "Password for all of them: $(sed -n 's/^DEMO_PASSWORD=//p' "$SETTINGS")"
    exit 0
  fi
  sleep 4
done
echo "https://$DOMAIN does not answer yet."
echo "Check that port 443 is open in the Lightsail Networking tab. Then look at:"
echo "  sudo journalctl -u caddy -u tuition -n 50"
exit 1
