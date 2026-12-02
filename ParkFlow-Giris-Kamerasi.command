#!/bin/zsh
# CANLI GİRİŞ KAMERASI: iPhone'u (Süreklilik Kamerası) giriş kapısı kamerası olarak kullanır.
# Önce ParkFlow-Baslat.command (veya -Tunnel) çalışıyor olmalı.
# iPhone'u Mac'in yakınına koyun, plakayı kameraya gösterin: plaka okunur, araç "girdi"
# olarak kaydedilir; operatör panelinde canlı görüntü + okunan plaka görünür.
# Finder'da çift tıklayın. Durdurmak için bu pencerede Ctrl+C.
cd "$(dirname "$0")/vision"
source "$PWD/.."/scripts/env.sh && parkflow_check_setup "$PWD/.."

if ! curl -s --max-time 2 localhost:3000/api/health | grep -q ok; then
  echo "✗ ParkFlow çalışmıyor. Önce ParkFlow-Baslat.command'a çift tıklayın, sonra bunu tekrar açın."
  read -k1 "?Kapatmak için bir tuşa basın..."; exit 1
fi

echo "== Kameralar =="
.venv/bin/python entry_camera.py --list-cameras
if ! .venv/bin/python entry_camera.py --list-cameras | grep -q "iPhone"; then
  echo ""
  echo "! iPhone kamerası görünmüyor. Kontrol edin:"
  echo "  1. iPhone'da: Ayarlar > Genel > AirPlay ve Süreklilik > Süreklilik Kamerası AÇIK"
  echo "  2. iPhone ve Mac aynı Apple hesabında, Wi-Fi ve Bluetooth açık"
  echo "  3. iPhone kilitli, Mac'in yakınında ve sabit (yatay tutmak en iyisi)"
  echo "Şimdilik Mac'in kendi kamerası kullanılacak."
fi
echo ""
echo "İlk seferde macOS kamera izni isteyebilir: İzin Ver."
echo "Operatör panelinde (Entry camera kartı) canlı görüntüyü izleyebilirsiniz."
echo ""
.venv/bin/python entry_camera.py --camera auto --cooldown 20
