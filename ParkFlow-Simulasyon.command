#!/bin/zsh
# Otopark simülasyonu + kontrol merkezi: tarayıcıda http://localhost:3000/sim açılır.
#   Simulation        : araçlar girer, park eder, çıkar; kameraların gördüğü resimler
#                       gerçek plaka/park yeri okuyucusuyla okunur, sistem güncellenir
#   Photo recognition : dışarıdan bir fotoğraf yükle -> park yeri + plaka tanınır
#   Manual control    : kamera bozuksa giriş / park yeri / çıkış elle
#   Database          : veritabanındaki tablolar (SQLite, backend/parkflow.db)
# Finder'da çift tıklayın. ParkFlow-Baslat.command açıksa onun sunucusunu kullanır.
# Kapatmak için bu pencerede Ctrl+C.
cd "$(dirname "$0")"
source "$PWD"/scripts/env.sh && parkflow_check_setup "$PWD"
ROOT="$PWD"

echo "== ParkFlow simülasyonu =="
if curl -s localhost:3000/api/health >/dev/null; then
  echo "✓ Backend zaten çalışıyor (ParkFlow-Baslat açık)."
  STARTED=""
else
  (cd backend && npm start > "$ROOT/backend.log" 2>&1) &
  STARTED=$!
  trap 'kill $STARTED 2>/dev/null; lsof -t -iTCP:3000 -sTCP:LISTEN | xargs kill 2>/dev/null; echo; echo "Simülasyon kapatıldı."' EXIT
  for i in {1..30}; do curl -s localhost:3000/api/health >/dev/null && break; sleep 0.5; done
  curl -s localhost:3000/api/health >/dev/null || { echo "✗ Backend açılamadı, backend.log dosyasına bakın."; exit 1; }
  echo "✓ Backend çalışıyor (kayıtlar: backend.log)"
fi

open "http://localhost:3000/sim/"
echo ""
echo "Tarayıcıda açıldı: http://localhost:3000/sim"
echo "  1) 'Scan all cameras'  -> otoparktaki araçların plakaları okunur"
echo "  2) 'Car arrives' / 'Auto traffic' -> giriş kamerası + park yeri kamerası canlı çalışır"
echo "  3) Mobil uygulamadaki operatör paneli ve sürücü ekranı aynı anda güncellenir"
echo ""
echo "Operatör hesabı: operator@parkflow.app / operator123"
if [ -n "$STARTED" ]; then
  echo "Kapatmak için bu pencerede Ctrl+C."
  wait $STARTED
fi
