# ParkFlow – AI-Powered Smart Parking System

İstanbul Nişantaşı Üniversitesi · Yazılım Mühendisliği · ESOF433 Bitirme Projesi

**Kamera → vision → backend → mobil** zincirinin tamamı çalışıyor; gerçek kamera yerine
simülatör ve sentetik veri kullanılıyor. Gerçek veriyle (PKLot, CNRPark-EXT, kendi kayıtlarımız)
eğitim ve ölçüm için kod hazır, veri bekleniyor.

```
parkflow/
├── vision/     Python – doluluk CNN'i (ml/), plaka okuma, olay gönderici, simülatör, sentetik veri
├── backend/    Node.js + Express – REST API, SQLite, eşleştirme, ücret, operatör API, push, KVKK, eval/
└── mobile/     React Native + Expo Router – sürücü sekmeleri, kayıt, push, operatör paneli
```

## Yeni bir bilgisayarda kurulum (macOS)

```bash
git clone https://github.com/FarukOz1/parkflow.git
```

1. Klasörde **`ParkFlow-Kurulum.command`** dosyasına çift tıklayın. Eksik olan her şeyi kurar
   (Homebrew, Node.js 22, uv, Tesseract, cloudflared, npm paketleri, Python 3.12 + OpenCV + PyTorch)
   ve sonunda testleri çalıştırıp her şeyin yerinde olduğunu gösterir. 5–10 dk sürer.
2. Sonra **`ParkFlow-Baslat.command`** ile uygulamayı açın (diğer betikler aşağıdaki tabloda).

İlk çift tıklamada macOS "açılamıyor" derse: dosyaya sağ tıklayın → **Aç** → **Aç**.
ZIP olarak indirdiyseniz betiklerin çalışma izni kaybolabilir; o yüzden `git clone` önerilir
(ya da Terminal'de klasörde: `chmod +x *.command`).

Depoda **olmayanlar** (büyük ya da kişisel): `node_modules`, `vision/.venv`, veritabanı
(`backend/parkflow.db`, ilk açılışta demo otoparkla yeniden oluşur) ve CNRPark-EXT veri seti
(sadece O1'i yeniden ölçmek için gerekir, aşağıda indirme komutu var). Eğitilmiş model
(`vision/models/occupancy_cnrpark.pt`) depodadır, yeniden eğitmek gerekmez. Sürümler sabitlendi:
`vision/requirements.txt`, `package-lock.json`, Node 22 (`.nvmrc`), Python 3.12 (`vision/.python-version`).

## Hızlı başlangıç

Gereksinimler: Node.js ≥ 22.13, Python ≥ 3.10, [uv](https://docs.astral.sh/uv/) (ML için), Tesseract (`brew install tesseract`).

```bash
# 1) Backend (ilk çalıştırmada demo otoparkı oluşturur; şema değişince: npm run seed)
cd backend && npm install && npm start          # http://localhost:3000/api

# 2) Mobil uygulama (ayrı terminal)
cd mobile && npm install && npx expo start      # QR kodu Expo Go ile okut, ya da "w" ile web

# 3) Kamera simülasyonu (ayrı terminal; sadece standart kütüphane)
cd vision
python3 simulate.py park                               # 34 ABC 123 girer, B2-A3'e park eder
python3 simulate.py park --plate "06 TST 42" --space B2-A4
python3 simulate.py leave                              # araç çıkar, oturum kapanır
python3 simulate.py simultaneous                       # iki araç aynı anda -> "Please confirm your space"
python3 simulate.py traffic --seconds 60               # rastgele doluluk değişimleri
```

Demo hesaplar (backend seed dosyasındaki test hesapları):

| Rol | E-posta | Şifre |
|---|---|---|
| Sürücü | `demo@parkflow.app` | `parkflow123` |
| Operatör | `operator@parkflow.app` | `operator123` |

Telefon ve bilgisayar aynı Wi-Fi'da olmalı. Uygulama backend adresini Expo'nun IP'sinden bulur;
olmazsa `EXPO_PUBLIC_API_URL=http://<bilgisayar-ip>:3000/api npx expo start`.

### Sunum için: giriş kamerası kartı

Operatör olarak girin (`operator@parkflow.app`). Panelin en üstündeki **Entry camera** kartında son
gelen aracın fotoğrafı, plakanın etrafında yeşil çerçeve, okunan plaka ve süre görünür.
**Upload car photo** ile bilgisayardan (telefonda **Take photo** ile kameradan) bir araba fotoğrafı
seçin: plaka okunur, park kaydı açılır ve araç kayıtlı bir sürücüye aitse sürücüye "Welcome to ParkFlow"
gider. `entry_camera.py` (video / kamera) da fotoğrafı bu karta gönderir.

Fotoğraflar sadece sunucu belleğinde tutulur (son 8 tane), veritabanına yazılmaz (KVKK).
Backend fotoğrafı okumak için `vision/.venv` içindeki Python'u çalıştırır (`VISION_PYTHON` ile değiştirilebilir).

### Canlı giriş kamerası: iPhone (Süreklilik Kamerası)

`ParkFlow-Giris-Kamerasi.command` → `entry_camera.py --camera auto`: iPhone'u (macOS Continuity Camera) bulur
(`cameras.py`, OpenCV ile aynı sırada listeler), en yeni kareyi okur (gecikme birikmez), oylamayla araç başına
bir giriş gönderir ve operatör paneline ~1 sn'de bir canlı önizleme yollar (`POST /api/events/gate-frame`,
sadece en yeni kare bellekte tutulur). Kamera yokken test: `entry_camera.py --video videos/synthetic_gate.mp4 --live`.

### Sürücü: plakayı kamerayla okutma

**My Vehicle → My plate → Scan with camera**: sürücü kendi plakasını telefonla çeker, giriş kapısındaki
aynı plaka okuyucu okur, sürücü onaylarsa profildeki plaka değişir (`POST /api/me/plate-scan`,
`PUT /api/me/plate`). Başka hesabın plakası alınamaz, araç otoparktayken değiştirilemez, fotoğraf saklanmaz.

### Telefon aynı ağda değilse: tunnel

`ParkFlow-Baslat-Tunnel.command` backend'i Cloudflare tüneliyle (`brew install cloudflared`), uygulamayı Expo
tüneliyle açar ve uygulamaya backend'in tünel adresini verir (`EXPO_PUBLIC_API_URL`). İnternet gerekir.
Sunumda önce telefonun hotspot'unu deneyin; tunnel yedek plan.

### Push bildirimleri (FR8)

Kod hazır (`mobile/src/push.js`, `backend/src/services/notify.js`), ama çalışması için:
1. `cd mobile && npx eas-cli@latest init` → `app.json`'a EAS `projectId` yazar.
2. Android'de Expo Go SDK 53'ten beri push desteklemiyor → development build: `npx expo run:android` veya `eas build --profile development`.

Bunlar yokken uygulama push'u sessizce atlar ve 4 sn'de bir yenileyerek çalışmaya devam eder.

## Vision / ML

```bash
cd vision
uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python -r requirements.txt torch torchvision
P=.venv/bin/python

# Gerçek veri: CNRPark-EXT (450 MB, github.com/fabiocarrara/deep-parking releases)
mkdir -p data/cnrpark_ext && cd data/cnrpark_ext && curl -LO https://github.com/fabiocarrara/deep-parking/releases/download/archive/CNR-EXT-Patches-150x150.zip && unzip -q CNR-EXT-Patches-150x150.zip && cd ../..
D=data/cnrpark_ext
$P -m ml.train --data $D/PATCHES --labels $D/LABELS/train.txt --val-labels $D/LABELS/val.txt --epochs 6 --out models/occupancy_cnrpark.pt
$P -m ml.evaluate --data $D/PATCHES --labels $D/LABELS/test.txt --model models/occupancy_cnrpark.pt --json results/o1.json
# Görülmemiş kamera deneyi: splits/ dosyaları LABELS'tan awk ile kamera 8-9 ayrılarak üretildi

# Sentetik veri (sadece kodun çalıştığını gösterir, rapor sonucu DEĞİLDİR)
$P synth.py crops --n 2000 && $P synth.py video && $P synth.py plates --n 200

# Doluluk CNN'i: eğit, ölç, videoda uçtan uca dene
$P -m ml.train --data data/PKLotSegmented --val-groups UFPR05 --epochs 8      # gerçek veriyle
$P -m ml.evaluate --data data/test --model models/occupancy.pt --json results/o1.json
$P -m ml.eval_video --config config/spaces_B2.json --video videos/synthetic_B2.mp4 --model models/occupancy.pt
$P occupancy.py --config config/spaces_B2.json --video videos/B2.mp4 --model models/occupancy.pt   # backend'e gönderir

# Giriş kamerası: plakayı okuyup backend'e "giriş" olarak gönderir (FR2)
$P synth.py gate                                              # 6 araçlık sentetik giriş videosu
$P entry_camera.py --video videos/synthetic_gate.mp4          # video
$P entry_camera.py --images fotograflar/                      # her fotoğraf bir araç
$P entry_camera.py --camera 0                                 # canlı kamera (--dry-run: göndermeden dene)

# Plaka okuma doğruluğu (labels.tsv: "dosya<TAB>34 ABC 123")
$P eval_plates.py --data data/plates_real --json results/o2.json
```

`ml.train` PKLot'un klasör yapısını (`.../Empty`, `.../Occupied`), kendi kayıtlarımızı
(`empty/`, `occupied/`) ve CNRPark-EXT etiket dosyasını (`--labels`) okur. `--val-groups` ile bir
otoparkın tamamı doğrulamaya ayrılır, böylece raporun §3.3'te bahsettiği "yeni otoparka genelleme" ölçülür.

## Değerlendirme (Tablo 5.3.1)

```bash
cd backend && npm run eval:matching     # O3: araç↔yer eşleştirme (sakin / normal / yoğun trafik)
cd backend && npm run eval:latency      # O4: durum değişikliği -> uygulama gecikmesi
```

### Şu anki sonuçlar (30 Kasım 2026)

| Kriter | Hedef | Sonuç | Veri | Not |
|---|---|---|---|---|
| O1 doluluk – CNRPark-EXT resmi test | ≥ %90 | **CNN %99,0** (31.825 görüntü), OpenCV baseline %71,3 | **gerçek** | Güneşli %99,2, bulutlu %99,3, yağmurlu %98,8 |
| O1 doluluk – hiç görülmemiş kameralar | ≥ %90 | **CNN %98,1** (kamera 8–9, 8.148 görüntü), baseline %75,2 | **gerçek** | Kamera 1–7 ile eğitildi |
| O1 doluluk – sentetik otopark | – | CNN %100, baseline %74,3 | sentetik | Sadece kod testi |
| O1 doluluk – video akışı | – | 12/12 değişiklik, 0 yanlış alarm, 2,5 sn gecikme | **sentetik** | Gecikme smoothing'den |
| O2 plaka | ≥ %85 | %95 (10/200 hata, 9'u format kontrolünü geçti) | **sentetik** | Gerçek TR plaka fontu farklı. Canlı iPhone testinde eğik plaka (34 GG 2259) önce yanlış okundu, düzeltildi ve test eklendi |
| O3 eşleştirme | ≥ %85 | **Karşılanmıyor**: sakin %75, normal %68, yoğun %37 | simülasyon | Aşağıya bakın |
| O4 gecikme | ≤ 5 sn | en kötü 4,0 sn (backend p95 < 2 ms + 4 sn polling) | in-memory API | ✓ |
| O5 kullanılabilirlik | ≥ %80 | – | ≥ 10 gönüllü | İnsanla yapılmalı |

**O3 hakkında önemli bulgu:** Sadece "giriş zamanı + kat sürüş süresi" ile eşleştirme, araçlar arka
arkaya girdiğinde hangisinin hangi kata gittiğini ayırt edemiyor. `MATCH_SEARCH_OFFSET_S=15` (boş yer
arama süresi) ile sakin %81, normal %76, yoğun %40'a çıkıyor ama hedefe ulaşmıyor. Raporda da geçen
"şerit boyunca basit araç takibi" gerekiyor. En ucuz seçenek: **her katın rampasına bir sayaç/kamera**
(plaka okumadan, sadece "bir araç B2'ye girdi" zamanı). Bu, aday listesini o kata giden araçlarla
sınırlar. Ekip kararı gerekiyor.

## Testler

```bash
cd backend && npm test                                   # 25 test: ücret, plaka, eşleştirme, auth, API, kayıt, push, operatör, KVKK, giriş kamerası (canlı dahil), plaka okutma
cd vision && .venv/bin/python -m unittest discover -s tests -t .  # 13 test: plaka, pozisyon düzeltme, oylama, smoothing, giriş kapısı, eğik plaka
```

## Rapordaki gereksinimlerin durumu

| Rapor | Durum | Nerede |
|---|---|---|
| FR1 Doluluk | CNN (ParkNet, 48K parametre) CNRPark-EXT ile eğitildi (`models/occupancy_cnrpark.pt`), test %99,0; OpenCV baseline + smoothing | `vision/ml/`, `vision/classifier.py` |
| FR2 Plaka | OpenCV aday bulma + düzeltme + Tesseract + TR format/pozisyon düzeltme; giriş kamerası programı araç başına tek giriş olayı gönderir (oylama, 120 sn tekrar engeli) | `vision/plate_reader.py`, `vision/entry_camera.py` |
| FR3 Eşleştirme | Zaman tabanlı; belirsizse UNCONFIRMED. **O3 hedefi tutmuyor** (yukarı bakın) | `backend/src/services/matcher.js` |
| FR4–FR7, FR9 | Çalışıyor | `mobile/src/screens/` |
| FR8 Bildirim | Expo push kodu hazır; EAS projectId + development build gerekli | `mobile/src/push.js` |
| FR10 Operatör | Canlı durum, giriş kamerası kartı (fotoğraf yükleme), araç kayıtları, kamera olayları; API'de kat/yer/tarife yönetimi | `OperatorScreen.js`, `routes/operator.js` |
| NFR4 KVKK | Kayıtsız plakalar çıkışta anonimleşir; kayıtlı geçmiş 90 gün (`HISTORY_DAYS`) | `backend/src/services/privacy.js` |
| NFR5 Güvenlik | scrypt + imzalı token + cihaz anahtarı + rol kontrolü; HTTPS deploy'da | `backend/src/services/auth.js` |
| Veritabanı | SQLite, veri erişim katmanının arkasında | `backend/src/db/index.js` |

## Ekibin yapması gerekenler

1. **Veri:** CNRPark-EXT ile eğitildi. CNRPark açık otopark; **kapalı otoparkta** (bizim senaryo: düşük ışık, kolonlar) doğruluk düşebilir. Kendi kapalı otopark görüntülerinizi `empty/` ve `occupied/` olarak etiketleyip `--init models/occupancy_cnrpark.pt` ile ince ayar yapın ve ölçün. İkinci doğrulama için PKLot (4,9 GB).
2. **Plaka verisi:** Giriş kapısı açısından Türk plakası fotoğrafları toplayıp `labels.tsv` yazın ve `eval_plates.py` ile ölçün. Sonuç yetmezse YOLO + LPRNet'e geçin (§3.4).
3. **O3 kararı:** Rampa sayacı/kamera eklemeyi ya da şerit takibini seçin. "Hayır, başka yerdeyim" seçeneği (haritadan yer seçme) de eklenmeli: şu an sürücü yanlış önerilen yeri sadece onaylayabiliyor.
4. **SQL / Firebase kararı:** Şu an SQLite. Raporun ER modeli ilişkisel olduğu için PostgreSQL'e geçiş en doğal yol; sadece `db/index.js` değişir.
5. **Push:** `eas init` + development build (yukarıda).
6. **Kullanılabilirlik testi (O5):** ≥ 10 gönüllü, görev tabanlı test + kısa anket.
7. **Oturum kalıcılığı:** Token şimdilik bellekte, uygulama yeniden açılınca tekrar giriş gerekiyor. `expo-secure-store` ile saklanmalı.
