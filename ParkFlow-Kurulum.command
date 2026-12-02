#!/bin/zsh
# ParkFlow'u yeni bir Mac'e kurar. Bir kez çift tıklamanız yeterli; tekrar
# çalıştırmak zararsızdır (eksik olanı kurar, kurulu olanı atlar).
# Kurulanlar: Homebrew paketleri (node@22, uv, tesseract, cloudflared),
# backend + mobil npm paketleri, vision Python ortamı (.venv, Python 3.12).
cd "$(dirname "$0")"
ROOT="$PWD"
set -e
step() { echo ""; echo "== $1 =="; }

step "1/5 Homebrew"
if ! command -v brew >/dev/null; then
  [ -x /opt/homebrew/bin/brew ] && eval "$(/opt/homebrew/bin/brew shellenv)"
  [ -x /usr/local/bin/brew ] && eval "$(/usr/local/bin/brew shellenv)"
fi
if ! command -v brew >/dev/null; then
  echo "Homebrew (Mac paket yöneticisi) kurulu değil."
  echo "Kurulsun mu? Bilgisayar şifreniz istenecek. (e/h)"
  read -r ans
  [ "$ans" = "e" ] || { echo "Homebrew olmadan devam edilemez: https://brew.sh"; exit 1; }
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  [ -x /opt/homebrew/bin/brew ] && eval "$(/opt/homebrew/bin/brew shellenv)"
  [ -x /usr/local/bin/brew ] && eval "$(/usr/local/bin/brew shellenv)"
fi
echo "✓ Homebrew: $(brew --version | head -1)"

step "2/5 Programlar (Node.js 22, uv, Tesseract, cloudflared)"
for pkg in node@22 uv tesseract cloudflared; do
  if brew list --formula "$pkg" >/dev/null 2>&1; then echo "✓ $pkg kurulu"
  else echo "→ $pkg kuruluyor..."; brew install "$pkg"; fi
done
source "$ROOT/scripts/env.sh"
echo "✓ node $(node -v), $(uv --version), $(tesseract --version 2>&1 | head -1)"

step "3/5 Backend paketleri"
(cd backend && npm ci --no-audit --no-fund)

step "4/5 Mobil uygulama paketleri (birkaç dakika sürebilir)"
(cd mobile && npm ci --no-audit --no-fund)

step "5/5 Vision Python ortamı (Python 3.12 + OpenCV + PyTorch)"
cd vision
[ -x .venv/bin/python ] || uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
[ -f data/plates_synth/labels.tsv ] || .venv/bin/python synth.py plates --n 200 >/dev/null
cd "$ROOT"

step "Kontrol"
(cd backend && npm test 2>&1 | grep -E '^# (pass|fail)')
(cd vision && .venv/bin/python -m unittest discover -s tests -t . 2>&1 | tail -1)
(cd vision && .venv/bin/python read_plate_cli.py < ornek_fotograflar/sentetik_0000.png | .venv/bin/python -c "import json,sys; print('Plaka okuma:', json.load(sys.stdin)['plate'])")

echo ""
echo "✓ Kurulum tamam. Şimdi ParkFlow-Baslat.command dosyasına çift tıklayın."
echo "  (Gerçek veriyle O1 ölçümü için CNRPark-EXT verisi ayrıca indirilir: README → Vision / ML)"
