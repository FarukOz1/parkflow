#!/bin/zsh
# Plaka okuma sistemini somut olarak gösterir: vision/ornek_fotograflar klasöründeki
# her fotoğrafta plakayı bulur, yeşil çerçeveyle işaretler ve sonuçları tarayıcıda açar.
# Kendi fotoğraflarınızı o klasöre koyup tekrar çift tıklayabilirsiniz.
cd "$(dirname "$0")/vision"
source "$PWD/.."/scripts/env.sh && parkflow_check_setup "$PWD/.."
.venv/bin/python plaka_demo.py ornek_fotograflar --out plaka_sonuclari && open plaka_sonuclari/index.html
