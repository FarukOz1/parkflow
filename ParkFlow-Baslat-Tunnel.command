#!/bin/zsh
# YEDEK PLAN: Telefon ve Mac aynı ağda değilse (ör. okul Wi-Fi'ı cihazları birbirinden
# ayırıyorsa) ParkFlow'u internet tüneli üzerinden açar. İnternet bağlantısı gerekir.
#   • Backend  -> Cloudflare tüneli (https://....trycloudflare.com)
#   • Uygulama -> Expo tüneli (QR kod)
# Finder'da çift tıklayın. Kapatmak için bu pencerede Ctrl+C.
cd "$(dirname "$0")"
source "$PWD"/scripts/env.sh && parkflow_check_setup "$PWD"
ROOT="$PWD"
CLOUDFLARED=$(command -v cloudflared || echo /opt/homebrew/bin/cloudflared)

echo "== ParkFlow (tunnel modu) başlatılıyor =="
if [ ! -x "$CLOUDFLARED" ]; then
  echo "cloudflared kurulu değil. Kurmak için Terminal'de:  brew install cloudflared"; exit 1
fi
[ -d mobile/node_modules ] || { echo "Mobil paketler eksik: önce ParkFlow-Kurulum.command"; exit 1; }

lsof -t -iTCP:3000 -sTCP:LISTEN | xargs kill 2>/dev/null
lsof -t -iTCP:8081 -sTCP:LISTEN | xargs kill 2>/dev/null

(cd backend && npm start > "$ROOT/backend.log" 2>&1) &
BACKEND=$!
"$CLOUDFLARED" tunnel --no-autoupdate --url http://localhost:3000 > "$ROOT/tunnel.log" 2>&1 &
TUNNEL=$!
trap 'kill $BACKEND $TUNNEL 2>/dev/null; lsof -t -iTCP:3000 -sTCP:LISTEN | xargs kill 2>/dev/null; echo; echo "ParkFlow kapatıldı."' EXIT

for i in {1..30}; do curl -s localhost:3000/api/health >/dev/null && break; sleep 0.5; done
curl -s localhost:3000/api/health >/dev/null || { echo "✗ Backend açılamadı, backend.log'a bakın."; exit 1; }
echo "✓ Backend çalışıyor"

echo "Backend tüneli açılıyor (10-20 sn)..."
URL=""
for i in {1..60}; do
  URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$ROOT/tunnel.log" | head -1)
  [ -n "$URL" ] && break; sleep 0.5
done
[ -n "$URL" ] || { echo "✗ Tünel açılamadı (internet var mı?). tunnel.log'a bakın."; exit 1; }
for i in {1..90}; do curl -s --max-time 3 "$URL/api/health" | grep -q ok && break; sleep 1; done
if curl -s --max-time 5 "$URL/api/health" | grep -q ok; then
  echo "✓ Backend internetten erişilebilir: $URL/api"
else
  echo "! Tünel adresi henüz cevap vermiyor, yine de devam ediliyor: $URL/api"
fi

echo ""
echo "Birazdan QR kod çıkacak (Expo tüneli, ilk seferde 30 sn sürebilir):"
echo "  • Telefonda Expo Go ile QR kodu okutun - aynı Wi-Fi GEREKMEZ"
echo "  • Bilgisayarda açmak için bu pencerede  w  tuşuna basın"
echo ""
echo "Hesaplar:  sürücü  demo@parkflow.app / parkflow123"
echo "           operatör operator@parkflow.app / operator123"
echo ""
cd mobile && EXPO_PUBLIC_API_URL="$URL/api" npx expo start --tunnel --clear
