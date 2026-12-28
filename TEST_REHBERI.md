# ParkFlow – Çalıştırma ve Test Rehberi

Bu rehber sırayla takip edilecek şekilde yazıldı. Terminal komutu bilmenize gerek yok:
proje klasöründeki üç dosyaya **Finder'da çift tıklamanız** yeterli.

| Dosya | Ne yapar |
|---|---|
| `ParkFlow-Baslat.command` | Sunucuyu (backend) ve uygulamayı başlatır. Pencere açık kaldığı sürece sistem çalışır. |
| `ParkFlow-Plaka-Demo.command` | Plaka okumayı fotoğraflar üzerinde adım adım gösterir, sonucu tarayıcıda açar. |
| `ParkFlow-Testler.command` | Tüm otomatik testleri ve rapordaki ölçümleri (Tablo 5.3.1) çalıştırır. |
| `ParkFlow-Giris-Kamerasi.command` | **Canlı giriş kamerası:** iPhone'u kapı kamerası yapar, plakayı gösterdiğin an okur. (Önce Başlat açık olmalı.) |
| `ParkFlow-Simulasyon.command` | **Simülasyon + kontrol merkezi** tarayıcıda (`localhost:3000/sim`): animasyonlu otopark, fotoğraftan park yeri + plaka tanıma, manuel sistem, veritabanı. |
| `ParkFlow-Baslat-Tunnel.command` | **Yedek plan:** telefon ve Mac aynı ağda değilken (ör. okul Wi-Fi'ı) internet tüneli üzerinden açar. |

> İlk çift tıklamada macOS "açılsın mı?" diye sorabilir → **Aç**. Kamera ya da ağ izni sorarsa → **İzin Ver**.

---

## Sistem nasıl çalışıyor (1 dakikada)

```
Giriş kamerası     ──► plakayı okur          ("34 ABC 123 girdi, 14:00")
Park yeri kamerası ──► tabelayı + plakayı okur ("B2-A3'te 34 ABC 123 var, 14:01")
(Tavan kamerası    ──► sadece dolu/boş görür; plaka yoksa zamana göre tahmin edilir)
        │
        ▼
Backend (beyin) ─► ikisini eşleştirir: "14:00'te giren araç B2-A3'te"
        │
        ▼
Uygulama ───────► sürücü: boş yerler, aracım nerede, ücret
                  operatör: canlı doluluk, giriş kamerası, kayıtlar
```

Gerçek kamera olmadığı için:
- **Simülasyon sayfası** (`ParkFlow-Simulasyon.command`): kamera resimlerini çizer, gerçek okuyucu okur (aşağıda Adım 2B).
- **Giriş kamerası** yerine: operatör panelinden **araba fotoğrafı yüklemek** (gerçek plaka okuma çalışır).
- **Tavan kamerası** yerine: `simulate.py` ("B2-A3 doldu" mesajını taklit eder).

---

## ADIM 1 – Uygulamayı başlat

1. `ParkFlow-Baslat.command` dosyasına çift tıkla.
2. "✓ Backend çalışıyor" yazısını ve QR kodu bekle (ilk seferde 1 dk sürebilir).
3. O pencerede **`w`** tuşuna bas → uygulama tarayıcıda açılır.
   Telefonda denemek için: telefona **Expo Go** kur, aynı Wi-Fi'da QR kodu okut.

> Pencereyi kapatırsan sistem durur. Kapatmak için pencerede **Ctrl + C**.

**Telefon QR kodu okuyor ama uygulama açılmıyor / "Cannot reach the server" diyorsa:**
1. En kolayı: Mac'i telefonun **kişisel erişim noktasına (hotspot)** bağla, Başlat dosyasına tekrar çift tıkla.
2. Olmazsa: `ParkFlow-Baslat-Tunnel.command`'a çift tıkla. Aynı Wi-Fi gerekmez, internet yeterli.
   "✓ Backend internetten erişilebilir" yazısını ve QR kodu bekle (ilk seferde ~1 dk).

---

## ADIM 2 – Plaka okumayı somut olarak gör

**A) Adım adım demo (en anlaşılır hali)**
1. `ParkFlow-Plaka-Demo.command`'a çift tıkla. Tarayıcıda bir sayfa açılır.
2. Her fotoğraf için 4 adım görürsün:
   1. Fotoğrafta bulunan plaka bölgesi (yeşil çerçeve)
   2. OCR'ın okuduğu düzleştirilmiş siyah-beyaz şerit
   3. Tesseract'ın ham çıktısı
   4. Türk plaka formatına göre düzeltilmiş son hali
3. Kendi fotoğrafını denemek için: `vision/ornek_fotograflar/` klasörüne at, tekrar çift tıkla.
   (İstersen `labels.tsv` dosyasına `dosya_adi.jpg<TAB>34 ABC 123` satırı ekle, doğru/yanlış da işaretlenir.)

Şu anki örneklerde sonuç: **7 fotoğrafın 6'sı doğru**. Bilerek bırakılan hata: `11 EAM 030` → `41 EAM 030`
(1 rakamı 4 okundu). Sunumda "sistem nerede zorlanıyor" sorusuna iyi bir örnek.

**B) Uygulamanın içinde (sunumda göstereceğin hali)**
1. Uygulamada `operator@parkflow.app` / `operator123` ile giriş yap.
2. **Saha → Fotoğraf** ekranında **Giriş fotoğrafı → Yükle** ile bir araç fotoğrafı seç.
3. Plaka okunduğunda ekranda giriş durumu ve kayıtlı müşteri ya da misafir bilgisi görünür.
4. **Park fotoğrafı → Yükle** ile aynı aracın park görüntüsünü seç. Kat belirsizse uygun park yerini seçerek onayla.

**C) Canlı giriş kamerası: iPhone kapı kamerası olarak (sunumun en etkileyici kısmı)**

Hazırlık (bir kere):
- iPhone'da **Ayarlar → Genel → AirPlay ve Süreklilik → Süreklilik Kamerası** açık olsun.
- iPhone ve Mac aynı Apple hesabında, Wi-Fi ve Bluetooth açık.

Deneme:
1. `ParkFlow-Baslat.command` açık olsun. Bilgisayarda operatör paneline gir (`operator@parkflow.app`).
2. iPhone'u kilitle, Mac'in yakınına **yatay ve sabit** koy (bir bardağa/kitaba yaslamak yeterli).
3. `ParkFlow-Giris-Kamerasi.command`'a çift tıkla. Listede iPhone'un "<isim> Kamerası  ← iPhone" olarak görünmeli.
   İlk seferde macOS kamera izni sorar → **İzin Ver** (sonra dosyayı tekrar aç).
4. Operatör panelindeki **Kamera → Giriş kamerası** kartında yeşil **CANLI** yazısı ve iPhone'un canlı görüntüsü çıkar.
5. Bir plakayı (gerçek araba ya da ekranda/kâğıtta plaka fotoğrafı) kameraya 1-2 saniye göster:
   görüntüde yeşil çerçeve belirir, plaka **Last vehicle at the gate** altında **Entered** olarak düşer.
   Plaka kayıtlı bir sürücünün plakasıysa, o sürücünün uygulamasında araç "girdi" görünür.
6. Durdurmak için kamera penceresinde **Ctrl + C**. Panel birkaç saniye içinde **CAMERA OFF** olur.

Notlar: Aynı plaka 20 sn içinde ikinci kez sayılmaz. Plaka uzak/açılı/karanlıksa okunmayabilir; yaklaştır ve düz tut.
iPhone listede yoksa pencere ne kontrol edeceğini yazar ve Mac'in kendi kamerasını kullanır.

**D) Canlı test: telefon kamerasıyla kendi plakanı okut**
1. Telefonda uygulamayı aç (Adım 1), kendi hesabınla giriş yap.
2. **My Vehicle** sekmesi → **My plate** kartı → **Scan with camera**.
3. Arabanın plakasını düz ve yakından çek (plaka fotoğrafın en az üçte biri kadar olsun).
4. Görmen gerekenler: fotoğraf + yeşil çerçeve, okunan plaka ve süre.
5. **Use … as my plate**'e bas → profildeki plaka değişir ("Your plate is now …").
   - Okunan plaka zaten seninse: "This is already your plate ✓"
   - Başka bir hesaba aitse: değiştirilmez ("linked to another account")
   - Aracın şu an otoparktaysa: çıkış yapana kadar değiştirilemez
   - Fotoğraf da saklanmaz, sadece okumak için kullanılır.

> İpucu: Gerçek plakada okuma bazen yanlış olabilir (ör. 1↔4, C↔O). Yanlış okursa kaydetme, tekrar çek.
> Bu durum sunumda "neden onay adımı var" sorusunun cevabı.

---

## ADIM 2B – Simülasyon, fotoğraftan tanıma, manuel sistem, veritabanı

1. `ParkFlow-Simulasyon.command`'a çift tıkla (Başlat açıksa onun sunucusunu kullanır). Tarayıcıda
   **localhost:3000/sim** açılır.
2. Sunumda önerilen sıra (yaklaşık 3 dk):
   1. **Simulation** → **Scan all cameras**: dört park yeri kamerası resim çeker, içerideki araçların plakaları
      okunur; gri "plate ?" etiketleri yeşil ✓ plakalara döner.
   2. Plaka kutusuna `34 ABC 123` yaz, **Car arrives**: araç kapıda durur, sağda giriş kamerası resmi ve okunan
      plaka; araç yerine gider, park yeri kamerası resmi (tabela + plaka kutuları) ve "linked by plate".
      Aynı anda telefonda demo sürücüde "My vehicle: B2 · A…" görünür.
   3. **Auto traffic** + hız 2×: araçlar girer/çıkar; sağ alttaki sayaçlar doğruluğu gösterir
      (kapı okuma, park yeri okuma, doğru yere bağlanan araç).
   4. **Photo recognition**: `vision/ornek_fotograflar/park_yeri/` içindeki bir resmi (ya da "Download a space
      camera image" ile indirdiğin resmi) sürükle-bırak → her yer için plaka/boş tablosu.
      `vision/ornek_fotograflar/araba_34VIP01.webp` yükle → tabela yok, plaka "unassigned" → yer seç → **Assign**.
   5. **Manual control**: plaka yaz → Register entry → Assign (yer seç) → Register exit (ücret). Operatör kaydı
      aşağıda görünür.
   6. **Database**: tablolar ve son satırlar (`parking_sessions`, `space_reads`, `operator_actions` …).
3. Demo verisini baştan almak için **Reset demo** (veritabanını boşaltır, demo otoparkı ve hesapları yeniden kurar;
   açık uygulamalarda tekrar giriş gerekir).

| # | Ne yap | Ne görmelisin | ✓ |
|---|---|---|---|
| Y1 | Scan all cameras | Dolu yerlerin altında yeşil ✓ plaka | ☐ |
| Y2 | Car arrives (`34 ABC 123`) | Kapı resmi "read ✓", park yeri resmi "linked ✓", telefonda aracın yeri | ☐ |
| Y3 | Auto traffic 1 dk | Event log akar, sayaçlar ~%90–100 | ☐ |
| Y4 | Fotoğraf yükle (kamera resmi) | Her yer için plaka/boş, "already known" ya da "linked by plate" | ☐ |
| Y5 | Fotoğraf yükle (tabelasız araba) | Sarı kutu: plaka + yer seçimi, Assign sonrası haritada | ☐ |
| Y6 | Manuel giriş → atama → çıkış | Her adımda yeşil mesaj, çıkışta ücret, operatör kaydında 3 satır | ☐ |
| Y7 | Database sekmesi | 12 tablo, satır sayıları; `users` tablosunda şifre sütunu yok | ☐ |
| Y8 | Mobil operatör paneli | *Space cameras* kartında son kamera resmi, *Where is which car* haritasında plakalar, *Manual control* çalışıyor | ☐ |

---

## ADIM 3 – Uygulamada test edilecekler (kontrol listesi)

Testler sırayla yapılırsa birbirini takip eder. Her satırın sonundaki kutuyu işaretle.

### Sürücü
| # | Ne yap | Ne görmelisin | ✓ |
|---|---|---|---|
| S1 | `demo@parkflow.app` / `parkflow123` ile giriş | "Hello, Demo", boş yer sayısı, katlar | ☐ |
| S2 | Yanlış şifreyle giriş | Hata mesajı, giriş yok | ☐ |
| S3 | **Availability** sekmesi | B1 ve B2 için boş/toplam yer | ☐ |
| S4 | **Map** sekmesi → üstten B1/B2 seç | Yeşil = boş, gri = dolu | ☐ |
| S5 | Operatör panelinden `34 ABC 123` plakalı bir fotoğraf yükle (veya bana "park ettir" de) | Sürücü ana sayfasında araç "girdi" görünür | ☐ |
| S6 | Bana **"park ettir"** de (tavan kamerası taklidi) | 5 sn içinde "My vehicle: B2 · A3", haritada "My car" | ☐ |
| S7 | Bana **"iki araç aynı anda"** de | "Please confirm your space" → **Confirm** butonu çalışıyor | ☐ |
| S8 | Bana **"çıkar"** de | Araç kartı kayboluyor, **My Vehicle** geçmişinde ücret | ☐ |
| S13 | Araç park etmişken **My Vehicle** | "Parked at / Parked for / Fee now", sarı kutuda sonraki kademe, tarife tablosunda "you are here" (2 saate kadar ₺70) | ☐ |
| S14 | Araç girmiş ama henüz park etmemişken **My Vehicle** | "The fee starts when you park", ücret yok | ☐ |
| S9 | Çıkış yap → **Create an account** ile yeni hesap + plaka | Hesap açılıyor, giriş yapılıyor | ☐ |
| S11 | **My Vehicle → Scan with camera** ile kendi plakanı okut, **Use … as my plate** | Profildeki plaka değişir | ☐ |
| S12 | Başka bir hesabın plakasını okut | "linked to another account", kaydetme butonu yok | ☐ |
| S10 | Aynı plakayla ikinci hesap açmayı dene | "this plate is already linked to another account" hatası | ☐ |

### Operatör
| # | Ne yap | Ne görmelisin | ✓ |
|---|---|---|---|
| O1 | Operatör hesabıyla giriş yap | Saha ekranında tesis, boş yer, doluluk, içerideki ve onay bekleyen araç sayısı | ☐ |
| O2 | **Fotoğraf → Giriş fotoğrafı → Yükle** ile net plakalı bir görüntü seç | Önizleme, plaka ve giriş bilgisi | ☐ |
| O3 | Aynı fotoğrafı tekrar yükle | **Zaten içeride** görünür. İkinci giriş oluşmaz. | ☐ |
| O4 | Plakasız bir fotoğraf yükle | **Plaka okunamadı** | ☐ |
| O5 | **Kamera** sekmesinde küçük resimlere dokun | Önceki girişler büyük görünür | ☐ |
| O6 | **Araçlar** sekmesinde plakayı boşluksuz ara, içerideki aracı seç | **Giriş-çıkış** ekranına plaka ve varsa park yeri aktarılır. | ☐ |
| O7 | **Giriş-çıkış → Boş yerlerden seç → Yer ata** | Park yeri araç kartına ve kat planına yansır. | ☐ |
| O8 | Giriş kamerasını başlatıp plaka göster | Kamera ekranında canlı görüntü ve okunan plaka | ☐ |
| O9 | **Çıkış** yapıp **Araçlar → Çıkış yapanlar** bölümüne geç | Çıkış saati ve hesaplanan ücret | ☐ |
| O10 | **Raporlar** ekranında dönemi değiştir | Giriş, çıkış, ücret ve ortalama süre yeni dönemi gösterir. | ☐ |

### Sistem (hızlı kontrol)
| # | Ne yap | Ne görmelisin | ✓ |
|---|---|---|---|
| X1 | Sürücü hesabıyla tarayıcıda `localhost:8081/operator` adresine git | Operatör paneli açılmaz | ☐ |
| X2 | Kayıtsız bir aracı çıkar, sonra bana **"KVKK temizliğini çalıştır"** de (normalde saatte bir kendiliğinden çalışır) | **Exited** listesinde plaka "(anonymised)" olur | ☐ |

---

## ADIM 4 – Otomatik testler ve rapor ölçümleri

`ParkFlow-Testler.command`'a çift tıkla (yaklaşık 2–3 dk). Sonuçlar ekrana ve
`test-sonuclari.txt` dosyasına yazılır. 2 Aralık 2026'daki sonuç:

| Test | Sonuç | Raporda |
|---|---|---|
| Backend testleri | 36/36 geçti (17 Aralık) | Bölüm 5 – birim/entegrasyon testleri |
| Vision testleri | 17/17 geçti (17 Aralık) | Bölüm 5 |
| **O1** Doluluk (CNN, 31.825 gerçek görüntü) | **%99,0** ✓ (hedef ≥ %90) | Tablo 5.3.1 |
| **O2** Plaka okuma (200 sentetik plaka) | %95 ✓ (hedef ≥ %85) – *sentetik, gerçek fotoğrafla tekrar ölçülmeli* | Tablo 5.3.1 |
| **O3** Araç-yer eşleştirme, sadece zaman | **%75 / %68 / %37** ✗ (hedef ≥ %85) | Tablo 5.3.1 – bkz. README "O3 hakkında" |
| **O3** Araç-yer eşleştirme, park yeri kameraları | **%100 / %100 / %100** ✓ (%15 OCR hatasıyla %98,6 / %98,3 / %93,3) – *simülasyon* | Tablo 5.3.1 – yeni çözüm |
| Park yeri kamerası (40 sentetik kare, 240 yer) | tabela %100, dolu/boş %100, plaka %95 | Bölüm 5 |
| **O4** Gecikme | en kötü 4,0 sn ✓ (hedef ≤ 5 sn) | Tablo 5.3.1 |
| **O5** Kullanılabilirlik | – | ≥ 10 gönüllüyle siz yapacaksınız (Adım 3 listesi görev olarak kullanılabilir) |

---

## Sorun çıkarsa

| Sorun | Çözüm |
|---|---|
| "Cannot reach the ParkFlow server" | `ParkFlow-Baslat.command` penceresi kapanmış → tekrar çift tıkla |
| Telefonda "network request failed" | Telefon ve Mac aynı Wi-Fi'da olmalı (misafir ağı olmaz) |
| Expo Go "incompatible SDK" | Expo Go'yu mağazadan güncelle (proje SDK 58) |
| Upload butonu hata veriyor | Başlat penceresinde Ctrl+C, sonra tekrar çift tıkla |
| Push bildirimi gelmiyor | Normal: `eas init` + development build gerekiyor (README "Push bildirimleri") |
| Demo verisi karıştı, baştan başlamak istiyorum | Başlat penceresini kapat, `backend/parkflow.db` dosyasını sil, tekrar başlat |
