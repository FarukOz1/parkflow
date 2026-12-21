#!/bin/zsh
# Tüm otomatik testleri ve rapor ölçümlerini (Tablo 5.3.1) çalıştırır.
# Finder'da çift tıklayın. Sonuçlar ekrana ve test-sonuclari.txt dosyasına yazılır.
cd "$(dirname "$0")"
source "$PWD"/scripts/env.sh && parkflow_check_setup "$PWD"
ROOT="$PWD"
OUT="$ROOT/test-sonuclari.txt"
: > "$OUT"
run() { echo "\n===== $1 =====" | tee -a "$OUT"; shift; ( "$@" ) 2>&1 | tee -a "$OUT"; }

run "1) Backend birim ve API testleri" zsh -c "cd backend && npm test 2>&1 | grep -E '^(ok|not ok)|^# (pass|fail)'"
run "2) Vision testleri (plaka, oylama, smoothing, giriş kapısı)" zsh -c "cd vision && .venv/bin/python -m unittest discover -s tests -t . 2>&1 | tail -3"
run "3a) O3 araç-yer eşleştirme, sadece zaman (hedef >= %85)" zsh -c "cd backend && npm run --silent eval:matching"
run "3b) O3 araç-yer eşleştirme, park yeri kameraları (plaka + yer)" zsh -c "cd backend && npm run --silent eval:matching -- --cameras space"
run "3c) Park yeri kamerası: tabela + plaka okuma (40 sentetik kare)" zsh -c "cd vision && .venv/bin/python eval_space_camera.py --frames 40"
run "4) O4 gecikme (hedef <= 5 sn)" zsh -c "cd backend && npm run --silent eval:latency"
if [ -f vision/data/cnrpark_ext/LABELS/test.txt ]; then
  run "5) O1 doluluk CNN - CNRPark-EXT test seti (31.825 gerçek görüntü, ~1-2 dk)" zsh -c "cd vision && .venv/bin/python -m ml.evaluate --data data/cnrpark_ext/PATCHES --labels data/cnrpark_ext/LABELS/test.txt --model models/occupancy_cnrpark.pt | grep -E 'samples|\"accuracy|meets'"
else
  echo "\n(5) O1 atlandı: CNRPark-EXT verisi yok, README'deki indirme adımına bakın)" | tee -a "$OUT"
fi
[ -f vision/data/plates_synth/labels.tsv ] || (cd vision && .venv/bin/python synth.py plates --n 200 >/dev/null)
run "6) O2 plaka okuma - 200 sentetik plaka" zsh -c "cd vision && .venv/bin/python eval_plates.py --data data/plates_synth | grep -iE 'accuracy|correct|ms|O2' | head -8"

echo "\nBitti. Sonuçlar: test-sonuclari.txt"
