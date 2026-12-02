#!/bin/zsh
# ParkFlow'u başlatır: backend (sunucu) + mobil uygulama (Expo).
# Finder'da çift tıklayın. Kapatmak için bu pencerede Ctrl+C.
cd "$(dirname "$0")"
source "$PWD"/scripts/env.sh && parkflow_check_setup "$PWD"
ROOT="$PWD"

echo "== ParkFlow başlatılıyor =="
[ -d mobile/node_modules ] || { echo "Mobil paketler eksik: önce ParkFlow-Kurulum.command"; exit 1; }

# Eski bir kopya açık kaldıysa kapat
lsof -t -iTCP:3000 -sTCP:LISTEN | xargs kill 2>/dev/null
lsof -t -iTCP:8081 -sTCP:LISTEN | xargs kill 2>/dev/null

(cd backend && npm start > "$ROOT/backend.log" 2>&1) &
BACKEND=$!
trap 'kill $BACKEND 2>/dev/null; lsof -t -iTCP:3000 -sTCP:LISTEN | xargs kill 2>/dev/null; echo; echo "ParkFlow kapatıldı."' EXIT

for i in {1..30}; do curl -s localhost:3000/api/health >/dev/null && break; sleep 0.5; done
if curl -s localhost:3000/api/health >/dev/null; then
  echo "✓ Backend çalışıyor: http://localhost:3000/api   (kayıtlar: backend.log)"
else
  echo "✗ Backend açılamadı, backend.log dosyasına bakın."; exit 1
fi

echo ""
echo "Birazdan QR kod çıkacak:"
echo "  • Bilgisayarda açmak için bu pencerede  w  tuşuna basın (tarayıcıda açılır)"
echo "  • Telefonda: Expo Go ile QR kodu okutun (aynı Wi-Fi)"
echo ""
echo "Hesaplar:  sürücü  demo@parkflow.app / parkflow123"
echo "           operatör operator@parkflow.app / operator123"
echo ""
cd mobile && npx expo start
