# ParkFlow – AI-Powered Smart Parking System

İstanbul Nişantaşı Üniversitesi · Yazılım Mühendisliği · ESOF433 Bitirme Projesi

**Kamera → vision → backend → mobil** zincirinin tamamı çalışıyor; gerçek kamera yerine
simülatör ve sentetik veri kullanılıyor. Gerçek veriyle (PKLot, CNRPark-EXT, kendi kayıtlarımız)
eğitim ve ölçüm için kod hazır, veri bekleniyor.

```
parkflow/
├── vision/     Python – doluluk CNN'i (ml/), plaka okuma, park yeri kamerası (tabela + plaka), simülatör, sentetik veri
├── backend/    Node.js + Express – REST API, SQLite, eşleştirme, ücret, operatör + manuel API, push, KVKK, eval/
│               public/sim/ – simülasyon ve kontrol merkezi sayfası (localhost:3000/sim)
└── mobile/     React Native + Expo Router – sürücü sekmeleri, kayıt, push, operatör paneli
```

## ParkFlow’a giriş

ParkFlow tek Expo uygulamasında iki rol sunar. [Hesap seçimi](http://localhost:8081/login) ekranında rolünüzü, ardından tesisi seçin. Her tesisin kullanıcı ve araç kayıtları ayrıdır. Yerel geliştirmede 8081 Expo önizlemesini, 3000 ise API’yi, haritayı ve 3D sahneyi sunar.

| Bölüm | Kullanım |
|---|---|
| **Müşteri hesabı** | Yeni hesap oluşturun veya giriş yapın. **Doluluk** ve **Kat planı** seçili tesisi gösterir. **Aracım** bölümünde tarife, park geçmişi ve aktif kaydın test ödemesi yer alır. **Hesabım** bölümünde plakanızı elle girerek veya fotoğraftan okutarak güncelleyebilirsiniz. |
| **Operatör yönetimi** | Yetkili operatör hesabıyla giriş yapın. **Saha** ekranında giriş ve park fotoğraflarını yükleyin veya **Giriş-çıkış** formunu açın. **Araçlar** sekmesinde plaka ya da park yeriyle arayın. İçerideki bir araca dokunursanız form otomatik dolar. **Kat planı** ve **Kamera** alt menüdedir. **Raporlar** altında seçili tesiste bugün, son 7 gün veya son 30 gün için hareketleri inceleyin. İşlemler giriş yaptığınız tesisle sınırlıdır. |

### İki hesapla girişten çıkışa

1. Bir cihazda müşteri hesabına girin. İkinci cihazda aynı tesisi seçerek operatör hesabını açın.
2. Operatör **Saha → Fotoğraf** bölümünden aracın giriş ve park fotoğraflarını yükler. Elle denemek için **Giriş-çıkış** sekmesinde müşteri plakasını girip **Giriş** düğmesine dokunun. **Boş yerlerden seç** ile bir yer belirleyip **Yer ata** ile kaydedin.
3. Müşteri **Aracım → Plakayla sorgula** ekranında kendi plakasını girer. Giriş saati, park yeri, süre ve ücret kayda göre güncellenir. Ödeme simülasyonunda para çekilmez.
4. Operatör **Giriş-çıkış → Çıkış** ile kaydı kapatır. Bariyer modu etkinse test ödemesinden sonra çıkış iznini ve geçişi onaylar. Müşteri **Geçmiş parklar** bölümünde giriş ve çıkış saatlerini, yeri ve ücreti görür.

Müşteri ana ekranında **Haritayı aç** İstanbul’daki İSPARK otoparklarını gösterir. Seçili tesiste boş yer aramak için **Boş yerler** bölümünden bir kata dokunun. Plakanızla eşleşen aktif kayıt varsa ana ekranda süre ve ücret görünür. Park yeri belirlendiğinde **Aracıma git · 3D** ile yürüyüş rotasını açabilirsiniz.

Geliştirme ortamında **Müşteri hesabı → Plakayla sorgula · Demo** üzerinden plaka girip **Park bilgilerimi göster** düğmesine basın. İki rolde aynı aracı denemek için operatörle aynı tesisi seçin. Operatör yetkisi müşteri kayıt ekranından verilemez.

## Simülasyon, park yeri kameraları, manuel sistem, veritabanı (Aralık 2026)

**`ParkFlow-Simulasyon.command`** → tarayıcıda **http://localhost:3000/sim** açılır. Bu geliştirme aracı dört sekme içerir.

| Sekme | Ne yapar |
|---|---|
| **Simulation** | Animasyonlu otopark (B1, B2). Araç gelir → giriş kamerası resmi çizilir ve **gerçek plaka okuyucu** okur → araç park eder → **park yeri kamerası** resmi çizilir, tabeladan **park yeri** (`B2-A3`), arabadan **plaka** okunur → sistem aracı yere bağlar. Haritadaki renkler/plakalar veritabanından gelir (✓ doğru, ≈ 1 karakter farklı, kırmızı yanlış). "Scan all cameras", "Auto traffic", "Reset demo". |
| **Photo recognition** | Dışarıdan herhangi bir fotoğraf yükle: tabelalar ve plakalar bulunur, otopark güncellenir. Tabelası olmayan fotoğraftaki plaka "unassigned" olarak listelenir, operatör yerini seçer. Örnek resim indirme butonları var. |
| **Manual control** | Giriş, park yeri atama/düzeltme, çıkış (ücretle), yer durumu (dolu/boş). Her işlem operatör adıyla `operator_actions` tablosuna yazılır. Canlı harita + operatör kaydı. |
| **Database** | SQLite veritabanındaki tüm tablolar, satır sayıları ve son satırlar (şifre/push token gösterilmez). |

Mobil uygulamanın **operatör paneli** de aynı verileri gösterir: *Space cameras* kartı (son kamera resmi,
fotoğraf yükleme, yeri okunamayan plakayı tek dokunuşla atama), *Where is which car* haritası (her yerde
hangi plaka var, nasıl bulundu: camera / manual / time guess) ve *Manual control* kartı. Sürücü, aracının
yerini kendi ekranında görür.

**Nasıl çalışıyor** (`vision/space_camera.py`): her kat sırasına bir "park yeri kamerası" (`cam-B2-A` …).
Resimde mavi park yeri tabelaları bulunur ve OCR ile okunur (`B2-A3`); her tabelanın altı o yerin alanıdır;
o alanda plaka okunur (giriş kapısıyla aynı okuyucu); plaka yoksa kenar yoğunluğuna göre dolu/boş.
Backend (`services/parking.js`) okunan plakayı içerideki araçlarla karşılaştırır: birebir aynıysa o araç;
**1 karakter farklı tek bir araç varsa o araç** (OCR 0/6, 3/5, U/V karıştırır); biri kayıtlı sürücünün plakasıysa
ziyaret sürücüye verilir; hiç yoksa araç kapıda kaçırılmıştır, ziyaret şimdi açılır. Zaman tahminiyle yanlış
eşleşmiş başka bir araç varsa düzeltilir. Python süreci (`vision/vision_worker.py`) backend tarafından bir kere
başlatılır ve açık kalır (her resim ~0,3–1 sn).

**Sonuç (O3):** Sadece zamanla eşleştirme %68 (normal trafik) idi. Park yeri kameralarıyla:

```bash
cd backend && npm run eval:matching -- --cameras space                  # %5 OCR hatası: %100 / %100 / %100
cd backend && npm run eval:matching -- --cameras space --ocr-error 0.15 # %15 OCR hatası: %98,6 / %98,3 / %93,3
cd vision  && .venv/bin/python eval_space_camera.py --frames 40          # tabela %100, dolu/boş %100, plaka %95
```

Bunlar **sentetik** sonuçlar (çizilmiş kamera resimleri). Gerçek kapalı otopark fotoğraflarıyla tekrar ölçülmeli;
gerçek otoparkta tabelalar farklı renk/yazıysa `find_signs` içindeki renk aralığı ayarlanmalı ya da kamera
seçilerek (yer düzeni bilinen kamera) tabelasız da çalışır.

**Veritabanı:** SQLite (`node:sqlite`, ayrıca kurulum gerekmez). Dosya `backend/parkflow.db`, ilk açılışta
şemadan (`backend/src/db/schema.sql`) oluşturulur ve demo otoparkla doldurulur. Yeni tablolar: `space_reads`
(park yeri kamerası okumaları), `operator_actions` (manuel işlemler); `parking_sessions`'a `entry_source` ve
`match_method` eklendi (eski veritabanları otomatik güncellenir). Tüm SQL tek dosyada (`db/index.js`), PostgreSQL'e
geçiş sadece bu dosyayı değiştirir.

Yeni API'ler: `POST /api/events/occupancy` artık `plate` da alır; `GET /api/operator/map`,
`POST /api/operator/space-photo`, `POST /api/operator/manual/{entry,park,exit,space}`, `GET /api/operator/actions`,
`GET /api/operator/db`; simülasyon için `/api/sim/{state,gate,park,leave,scan,reset,db}` (cihaz anahtarıyla).

### İstanbul genelinde otopark arama

**Müşteri hesabı → İstanbul’da otopark bul** ile giriş yapmadan da haritayı açabilirsiniz. Harita ve öneriler Expo ekranında çalışır. İSPARK verisi otopark aramak içindir. Plaka eşleştirme, giriş, çıkış ve ücret yalnızca ParkFlow’a bağlı tesislerde çalışır.

- İBB'nin [İSPARK listesi](https://api.ibb.gov.tr/ispark/Park) ilçe, otopark türü, çalışma saatleri ve boş kapasite bilgilerini sağlar. Tesis seçildiğinde `ParkDetay` servisinden adres ve varsa tarife alınır. Bu kaynak tüm özel otoparkları kapsamaz. Yeşil işaretler boş yer sayısını, lacivert işaretler bir aradaki tesis sayısını gösterir.
- **Hedef seç** ile gideceğiniz noktayı işaretleyin. **Yakınımda** konum izniyle çalışır ve HTTPS veya localhost gerektirir. Mesafeler tarayıcıda kuş uçuşu hesaplanır. **Yol tarifi al** seçilen otoparkın koordinatlarını Google Maps'e açar. Rezervasyon veya ödeme yapılmaz.
- Sunucu `/api/city/parks` listesini 60 saniye, `/api/city/parks/:id` ayrıntılarını 5 dakika bellekte tutar. Veri kaynağına ulaşılamazsa son başarılı yanıt en fazla 15 dakika uyarıyla gösterilir. Üstteki saat, ParkFlow'un veriyi aldığı İstanbul saatidir. Sensör güncelleme zamanı farklı olabilir.
- Harita MapLibre GL JS ile [OpenFreeMap](https://openfreemap.org/) ve OpenStreetMap verilerini kullanır. Harita katmanları internet gerektirir. Üretim için veri sağlayıcıların kullanım koşullarını ve erişim kapasitesini ayrıca doğrulayın.

### Akıllı otopark önerileri

Uygulamadaki İstanbul haritasında **Akıllı öneriler** sekmesine geçin. Örneğin **Taksim Meydanı** yazıp **Ara** düğmesine basın ve doğru adresi seçin. Hedefi haritada işaretleyebilir veya **Konumum** ile bulunduğunuz noktayı hedef olarak kullanabilirsiniz. Varış süresini, park süresini ve önceliğinizi değiştirdiğinizde en fazla üç öneri yenilenir. Her karttan otoparka araçla, otoparktan hedefe yürüyerek yol tarifi açılabilir.

- Sistem 2,3 km çevredeki açık, boş yeri olan ve planlanan çıkışa kadar açık kalacak en yakın 16 tesisi inceler. İleri bir saat seçildiğinde o süreye ait boş yer tahmini gerekir. Güncel veri veya doğrulanabilen yaya rotası yoksa sonuç üretilmez.
- Otoparktan hedefe yürüyüşü en fazla 30 dakika olan ilk 8 tesis karşılaştırılır. Süre ve mesafe harita üzerindeki yaya ağına dayanır. Gerçek giriş ve çıkışlar, tesisin bildirilen koordinatından farklı olabilir.
- **Dengeli** sıralamada yürüyüş süresi %45, boş yer sayısı ve kapasiteye oranı %30, karşılaştırmalı ücret %25 ağırlık taşır. Bunlar ilk sürüm için seçilen ayarlardır. **En kısa yürüyüş**, **En düşük ücret** veya **En çok boş yer** seçildiğinde önce o ölçüt, eşitlikte dengeli sıralama kullanılır. Yüzdeler tahmin doğruluğunu göstermez.
- Standart araç ücretleri seçili süreye karşılık gelen İSPARK tarife diliminden alınır. Örneğin tam iki saat için 1–2 saat diliminin toplamı gösterilir. Belirsiz veya eski ücretler ücretsiz sayılmaz. En düşük ücret sıralamasında bilinen tarifeler önce gelir.
- `POST /api/city/places` bir `q` metni, `POST /api/city/recommendations` ise `lat`, `lng`, `horizon` (0/15/30/60 dakika), `hours` (1/2/3/4/6/8/12) ve `mode` (balanced/walk/price/space) alır. Yanıtlar tarayıcı önbelleğine yazılmaz.
- Adresler yalnızca arama gönderildiğinde [Photon](https://github.com/komoot/photon) servisine, hedef ve tesis koordinatları [OSRM](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server) yaya servisine iletilir. Yaya hesapları sunucu belleğinde 10 dakika paylaşılır. Adres ve hedefler ParkFlow veritabanına yazılmaz. Harita verisi © [OpenStreetMap katkıcıları](https://www.openstreetmap.org/copyright).
- Varsayılan servisler düşük hacimli demo içindir. Ticari kurulumda kendi altyapınızı veya uygun sözleşmeli servisleri kullanın. `PARKFLOW_SEARCH_URL` Photon uyumlu arama adresini, `PARKFLOW_WALK_URL` OSRM uyumlu yaya matrisi adresini (koordinatlardan önceki bölüm, örneğin `https://sunucu.example/table/v1/foot`) belirler.

### Varışta doluluk tahmini

Uygulamadaki İstanbul haritasında **Varış zamanı** bölümünden **+15 dk**, **+30 dk** veya **+60 dk** seçin. Harita, sıralama ve boş yer filtresi seçilen zamana göre değişir. Bir otoparkı açınca kartta güncel boş yer sayısı, üç hedef saatin tahmini ve doluluk yüzdesi görünür. Hedef saatler son tahminin üretildiği İstanbul saatine göre hesaplanır. **Şimdi** ile İSPARK ölçümlerine geri dönebilirsiniz.

- Sunucu çalışırken her beş dakikada bir açık tesislerin geçerli kapasite ve boş yer ölçümlerini `backend/forecast.db` içinde tutar. Veritabanı yolunu `FORECAST_DB` ile değiştirebilirsiniz. Bu iş için plaka, fotoğraf, müşteri veya konum geçmişi kullanılmaz. İlk kurulumda geçmiş yoktur. Kesintisiz veri akışında ilk 15 dakikalık örnekler yaklaşık 15 dakika sonra oluşur. Ölçümler yaklaşık 29 gün, tahminler 7 gün saklanır.
- Her süre için gerçekleşmiş boş yer değişimleri ayrı öğrenilir. Model, kapasite, tür, boş yer sayısı ve oranı, günün saati, hafta sonu ve son 15 dakikalık değişime göre en yakın 8–24 örneği ağırlıklandırır. Başlangıçta aynı türden benzer otoparkların son bir saatte tamamlanmış örneklerini kullanır. En az üç farklı günde 12 uygun kayıt oluşunca tesisin kendi verilerine geçer. 28 günlük geçmişten benzer saatler ve son iki saat dikkate alınır.
- **Ön tahmin** başka tesislerden öğrenilen veya kısa süreli eğilimin ileriye uzatıldığı bir değerdir. Doğrudan yeterli örnek oluşunca uzatma biter. Eşleşen ölçümler hedef süreden en fazla 90 saniye sapabilir. Eski veri, doğrulanamayan çalışma saatleri veya kapanıştan sonraki varış için tahmin gösterilmez. En az yedi farklı günden 24 yerel komşu varsa geçmişte boş yer görülen örneklerin ağırlıklı oranı gösterilir. Bu oran rezervasyon veya boş yer garantisi sağlamaz.
- **Model ve hata ölçümü** son yedi günde gerçekleşen tahminlerin ortalama mutlak hatasını şehir genelinde gösterir. Aynı sonuçlar boş yer sayısının değişmeyeceği varsayımıyla karşılaştırılır. Düşük değer daha iyidir. Kapanan veya kapasitesi değişen tesisin ilgili sonucu puanlanmaz. Veri birikmeden başarı oranı verilmez.
- `GET /api/city/parks` yanıtındaki `forecast.issuedAt` tahmin zamanını, `forecast.metrics` süre bazında sonuç sayısı ve hataları içerir. `parks[].free` anlık ölçümdür. `parks[].forecast[15|30|60]` tahmini boş yer sayısını ve dayanağını (`city`, `site`, `projection`) veya tahmin yapılamama nedenini verir. Veri güncel değilse üst düzey `forecast` alanı `null` döner.

### Three.js ile 3D kat planı ve rota demosu

- Demo müşteri hesabında **3D kat planı**, kayıtlı sürücüde **Kat planı** ekranını açın. Telefonda **Rota seçenekleri** ile girişi, en kısa sürüşü veya asansöre yakınlığı ve yer türünü seçin. Yeşil bir yere dokunmak hedefi değiştirir. Seçim rezervasyon oluşturmaz. Seçili yer dolarsa aynı filtrelere uyan boş bir alternatif aranır.
- Plaka sorgusunda doğrulanmış bir yer varsa **Walk to my car · 3D** ile o kattaki asansörden araca yürüyüş rotasını açın. Hedef boşaldığında başka bir araca yaya rotası verilmez.
- Operatör **Lot** sekmesinden, yönetici **Kat planı** sayfasından araç seçebilir. Plaka, süre ve ücret yalnızca eşleşmiş ziyaret varsa ilgili panelde görünür. Üç boyutlu sahneye plaka, fotoğraf veya oturum anahtarı aktarılmaz.
- Sürükleyerek döndürün, **Top** ile yukarıdan bakın, **↺** ile başlangıç açısına dönün. WebGL 2 desteği olmayan cihazlarda mobil uygulama 2D plana geçer.

Bu örnek iki sıra (A1–A6, B1–B6), 3 m aralıklı yerler, 21 m koridor ve kat başına 30 m rampa varsayar. Mesafeler koridor üzerindeki yer hizasına kadardır. Kat değiştirirken rampa talimatları metinde, son koridor 3D planda gösterilir. Fiziksel konum takibi yapılmaz. Araç renkleri temsilidir. B2 katında örnek şarj ve erişilebilir alanlar `backend/src/network.js` içinde tanımlıdır. Şarj cihazı durumu veya erişilebilirlik uygunluğu ölçülmez.

Sahne `backend/public/parking3d` dizinindedir. Three.js dosyaları backend tarafından yerel olarak sunulur. Gerçek bir tesise uyarlarken `backend/src/services/guidance.js` ile `scene.js` içindeki geometrinin, gerçek kat planının ve geçiş yönlerinin birlikte güncellenmesi gerekir.

### Ücretlendirme (İSPARK tarifesi)

Ücret **araç park yerine girdiği anda** başlar (park yeri kamerasının aracı gördüğü an, `parked_time`); kapıdan
girip yer aramak ücretsizdir. Hiç park etmeden çıkan araç giriş saatinden ücretlendirilir. Park yeri düzeltilirse
(manuel ya da kamera) saat yeniden başlamaz. Varsayılan tarife İSPARK kademeleri (`backend/src/services/fee.js`):

| Süre | Ücret |
|---|---|
| 2 saate kadar | ₺70 |
| 2–4 saat | ₺90 |
| 4–8 saat | ₺110 |
| 8–12 saat | ₺140 |
| Tam gün (12–24 saat) | ₺200 |

24 saatten uzun kalışta her tam gün ₺200, kalan süre yine kademelerden (en fazla ₺200). Sürücü *Aracım*
ekranında park saatini, park süresini, şu anki ücreti, bir sonraki kademeyi ("₺110 olur, 20:57'de") ve tarife
tablosunu (bulunduğu kademe işaretli) görür; ana sayfada da şu ana kadarki ücret yazar. Tarife veritabanında
(`tariffs.bands`) tutulur; operatör `PUT /api/operator/tariff` ile `{"bands":[{"upToMinutes":120,"fee":70},…]}`
gönderip değiştirebilir (`{"bands":"ispark"}` varsayılana döner). Eski veritabanları açılışta otomatik İSPARK
tarifesine geçer. Not: sistemde araç tipi (otomobil/minibüs/motosiklet) yok, tek tarife uygulanır.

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
| Müşteri demosu | `demo@parkflow.app` | `parkflow123` |
| Operatör | `operator@parkflow.app` | `operator123` |

Telefon ve bilgisayar aynı Wi-Fi'da olmalı. Uygulama backend adresini Expo'nun IP'sinden bulur;
olmazsa `EXPO_PUBLIC_API_URL=http://<bilgisayar-ip>:3000/api npx expo start`.

### Sunum için: giriş kamerası kartı

Operatör olarak girin (`operator@parkflow.app`). **Kamera → Giriş kamerası** kartında son
gelen aracın fotoğrafı, plakanın etrafında yeşil çerçeve, okunan plaka ve süre görünür.
**Saha → Fotoğraf → Giriş fotoğrafı → Yükle** ile bilgisayardan (telefonda **Fotoğraf çek** ile kameradan) bir araba fotoğrafı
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

**Hesabım → Kayıtlı plakam → Kamerayla tara**: sürücü kendi plakasını telefonla çeker, giriş kapısındaki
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
| O3 eşleştirme (sadece zaman) | ≥ %85 | **Karşılanmıyor**: sakin %75, normal %68, yoğun %37 | simülasyon | Aşağıya bakın |
| O3 eşleştirme (park yeri kameraları) | ≥ %85 | **%100** (%5 OCR hatası), %93–99 (%15 OCR hatası) | simülasyon | Plaka + tabela okunur, kapıyla çapraz kontrol |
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
cd backend && npm test                                   # 36 test (park yeri kamerası, manuel sistem, simülasyon, veritabanı görünümü dahil): ücret, plaka, eşleştirme, auth, API, kayıt, push, operatör, KVKK, giriş kamerası (canlı dahil), plaka okutma
cd vision && .venv/bin/python -m unittest discover -s tests -t .  # 17 test (park yeri kamerası dahil): plaka, pozisyon düzeltme, oylama, smoothing, giriş kapısı, eğik plaka
```

## Rapordaki gereksinimlerin durumu

| Rapor | Durum | Nerede |
|---|---|---|
| FR1 Doluluk | CNN (ParkNet, 48K parametre) CNRPark-EXT ile eğitildi (`models/occupancy_cnrpark.pt`), test %99,0; OpenCV baseline + smoothing | `vision/ml/`, `vision/classifier.py` |
| FR2 Plaka | OpenCV aday bulma + düzeltme + Tesseract + TR format/pozisyon düzeltme; giriş kamerası programı araç başına tek giriş olayı gönderir (oylama, 120 sn tekrar engeli) | `vision/plate_reader.py`, `vision/entry_camera.py` |
| FR3 Eşleştirme | Park yeri kamerası plakayı + yeri okur → doğrudan bağlantı (O3 %100 simülasyonda); kamera plakayı okuyamazsa zaman tabanlı tahmin, belirsizse UNCONFIRMED | `services/parking.js`, `vision/space_camera.py`, `matcher.js` |
| Manuel sistem | Giriş, park yeri atama/düzeltme, çıkış, yer durumu; kayıt `operator_actions` | `routes/operator.js`, `/sim` Manual sekmesi, `ManualControlCard.js` |
| Simülasyon | Animasyonlu otopark; kamera resimleri çizilir, gerçek okuyucu okur | `backend/public/sim/`, `routes/sim.js` |
| FR4–FR7, FR9 | Çalışıyor | `mobile/src/screens/` |
| FR8 Bildirim | Expo push kodu hazır; EAS projectId + development build gerekli | `mobile/src/push.js` |
| FR10 Operatör | Canlı durum, giriş kamerası kartı (fotoğraf yükleme), araç kayıtları, kamera olayları; API'de kat/yer/tarife yönetimi | `OperatorScreen.js`, `routes/operator.js` |
| NFR4 KVKK | Kayıtsız plakalar çıkışta anonimleşir; kayıtlı geçmiş 90 gün (`HISTORY_DAYS`) | `backend/src/services/privacy.js` |
| NFR5 Güvenlik | scrypt + imzalı token + cihaz anahtarı + rol kontrolü; HTTPS deploy'da | `backend/src/services/auth.js` |
| Veritabanı | SQLite, veri erişim katmanının arkasında | `backend/src/db/index.js` |

## Ekibin yapması gerekenler

1. **Veri:** CNRPark-EXT ile eğitildi. CNRPark açık otopark; **kapalı otoparkta** (bizim senaryo: düşük ışık, kolonlar) doğruluk düşebilir. Kendi kapalı otopark görüntülerinizi `empty/` ve `occupied/` olarak etiketleyip `--init models/occupancy_cnrpark.pt` ile ince ayar yapın ve ölçün. İkinci doğrulama için PKLot (4,9 GB).
2. **Plaka verisi:** Giriş kapısı açısından Türk plakası fotoğrafları toplayıp `labels.tsv` yazın ve `eval_plates.py` ile ölçün. Sonuç yetmezse YOLO + LPRNet'e geçin (§3.4).
3. **O3:** Park yeri kameraları (plaka + tabela) eklendi, simülasyonda hedefi geçiyor. Gerçek fotoğraflarla ölçün. Operatör yanlış yeri Manual control'den düzeltebiliyor; sürücü tarafında "Hayır, başka yerdeyim" (haritadan yer seçme) hâlâ eklenebilir.
4. **Veritabanı:** SQLite kullanılıyor (kurulum gerektirmez, `/sim` → Database sekmesinde görünür). Sunucuya taşınırsa PostgreSQL'e geçiş sadece `db/index.js`'i değiştirir.
5. **Push:** `eas init` + development build (yukarıda).
6. **Kullanılabilirlik testi (O5):** ≥ 10 gönüllü, görev tabanlı test + kısa anket.
7. **Oturum kalıcılığı:** Token şimdilik bellekte, uygulama yeniden açılınca tekrar giriş gerekiyor. `expo-secure-store` ile saklanmalı.
