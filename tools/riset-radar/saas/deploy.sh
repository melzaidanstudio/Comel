#!/usr/bin/env bash
# Pasang / perbarui Riset Radar SaaS di VPS Ubuntu/Debian yang memakai nginx. Jalankan sebagai root:
#   DOMAIN=radar.domainanda.com bash tools/riset-radar/saas/deploy.sh
# Token Apify ditanyakan sekali, lalu disimpan di .env.
# A record domain harus sudah mengarah ke IP VPS. Aplikasi lain (mis. Comel) tidak disentuh.
set -euo pipefail
die() { printf '\n✗ %s\n' "$*" >&2; exit 1; }
say() { printf '\n▶ %s\n' "$*"; }
[ "$(id -u)" -eq 0 ] || die "Jalankan sebagai root"
cd "$(dirname "$(readlink -f "$0")")"
command -v docker >/dev/null || die "Docker belum terpasang"
docker compose version >/dev/null 2>&1 || die "Plugin docker compose belum terpasang"

get() { grep -E "^$1=" .env 2>/dev/null | tail -n1 | cut -d= -f2- || true; }
put() { local t; t=$(mktemp); grep -vE "^$1=" .env > "$t" || true; printf '%s=%s\n' "$1" "$2" >> "$t"; cat "$t" > .env; rm -f "$t"; }
used() { ss -ltnH "( sport = :$1 )" | grep -q .; }

[ -f .env ] || cp .env.example .env
chmod 600 .env
[ -n "$(get POSTGRES_PASSWORD)" ] || put POSTGRES_PASSWORD "$(openssl rand -hex 24)"
HOST=${DOMAIN:-$(get DOMAIN)}
[[ "$HOST" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$ ]] || die "Isi domain: DOMAIN=radar.domainanda.com bash $0"
put DOMAIN "$HOST"; put PUBLIC_URL "https://$HOST"
if [ -n "${ALLOW_SIGNUP:-}" ]; then put ALLOW_SIGNUP "$ALLOW_SIGNUP"; fi
if [ -z "$(get WEB_PORT)" ]; then P=3200; while used "$P"; do P=$((P + 1)); done; put WEB_PORT "$P"; fi
PORT=$(get WEB_PORT)
if [ -z "$(get APIFY_TOKEN)" ]; then
  [ -t 0 ] || die "Isi APIFY_TOKEN di $PWD/.env, lalu jalankan ulang"
  echo "Salin token dari https://console.apify.com/settings/integrations"
  read -rsp "Token Apify (tidak terlihat saat ditempel): " T; echo
  T=$(printf %s "$T" | tr -d '[:space:]')
  [[ "$T" =~ ^[A-Za-z0-9_-]{20,}$ ]] || die "Token itu tidak terbaca. Jalankan ulang dan tempel lagi."
  put APIFY_TOKEN "$T"
fi
# nilai di .env yang dipakai, bukan sisa variabel di terminal
unset DOMAIN APIFY_TOKEN MAX_ADS_PER_DAY

say "Build dan jalankan (pertama kali beberapa menit)"
docker compose up -d --build --remove-orphans
for _ in $(seq 1 60); do curl -fsS -o /dev/null "http://127.0.0.1:$PORT/sehat" 2>/dev/null && break; sleep 2; done
curl -fsS -o /dev/null "http://127.0.0.1:$PORT/sehat" || die "Belum menjawab. Cek: docker compose logs --tail 100 web"
if ! docker compose exec -T worker node src/admin.mjs apify; then
  echo "⚠ Riset belum bisa jalan. Kalau tokennya salah, kosongkan APIFY_TOKEN di $PWD/.env lalu jalankan ulang skrip ini."
fi

if ! ss -ltnpH '( sport = :80 or sport = :443 )' | grep -q '"nginx"'; then
  say "Aplikasi jalan di 127.0.0.1:$PORT, tetapi port 80/443 tidak dipegang nginx."
  echo "Arahkan reverse proxy Anda: https://$HOST → 127.0.0.1:$PORT (header X-Forwarded-For wajib diteruskan)."
  exit 0
fi
say "nginx dan HTTPS untuk $HOST"
CONF=/etc/nginx/conf.d/riset-radar.conf
if ! grep -qs "server_name $HOST;" "$CONF"; then
  [ -f "$CONF" ] && cp "$CONF" "/root/riset-radar.conf.lama"
  cat > "$CONF" <<NGINX
server {
    listen 80;
    listen [::]:80;
    server_name $HOST;
    client_max_body_size 3m;
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
NGINX
  nginx -t 2>/dev/null || { rm -f "$CONF"; die "Konfigurasi nginx tidak valid, dibatalkan. Situs lain tidak berubah."; }
  systemctl reload nginx
fi
if ! grep -q ssl_certificate "$CONF"; then
  command -v certbot >/dev/null || { apt-get update -qq; apt-get install -y -qq certbot python3-certbot-nginx; }
  certbot --nginx -d "$HOST" --redirect --non-interactive --agree-tos --register-unsafely-without-email || die "Sertifikat gagal. Pastikan A record $HOST mengarah ke VPS ini, lalu jalankan ulang."
fi
say "Selesai: https://$HOST"
