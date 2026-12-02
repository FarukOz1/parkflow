# ParkFlow – Çalıştırma ve Test Rehberi

Bu rehber sırayla takip edilecek şekilde yazıldı. Terminal komutu bilmenize gerek yok:
proje klasöründeki üç dosyaya **Finder'da çift tıklamanız** yeterli.

| Dosya | Ne yapar |
|---|---|
| `ParkFlow-Baslat.command` | Sunucuyu (backend) ve uygulamayı başlatır. Pencere açık kaldığı sürece sistem çalışır. |
| `ParkFlow-Plaka-Demo.command` | Plaka okumayı fotoğraflar üzerinde adım adım gösterir, sonucu tarayıcıda açar. |
| `ParkFlow-Testler.command` | Tüm otomatik testleri ve rapordaki ölçümleri (Tablo 5.3.1) çalıştırır. |
| `ParkFlow-Giris-Kamerasi.command` | **Canlı giriş kamerası:** iPhone'u kapı kamerası yapar, plakayı gösterdiğin an okur. (Önce Başlat açık olmalı.) |
| `ParkFlow-Baslat-Tunnel.command` | **Yedek plan:** telefon ve Mac aynı ağda değilken (ör. okul Wi-Fi'ı) internet tüneli üzerinden açar. |

> İlk çift tıklamada macOS "açılsın mı?" diye sorabilir → **Aç**. Kamera ya da ağ izni sorarsa → **İzin Ver**.

---

## Sistem nasıl çalışıyor (1 dakikada)

```
Giriş kamerası ──► plakayı okur ("34 ABC 123 girdi, 14:00")
Tavan kamerası ──► yeri görür   ("B2-A3 doldu, 14:01")
        │
        ▼
Backend (beyin) ─► ikisini eşleştirir: "14:00'te giren araç B2-A3'te"
        │
        ▼
Uygulama ───────► sürücü: boş yerler, aracım nerede, ücret
                  operatör: canlı doluluk, giriş kamerası, kayıtlar
```

Gerçek kamera olmadığı için iki yol kullanıyoruz:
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
2. En üstteki **Entry camera** kartında **Upload car photo** → bir araba fotoğrafı seç.
3. Görmen gerekenler: fotoğraf + yeşil çerçeve, okunan plaka, "read in … ms", durum etiketi
   (**Entered** / **Already inside** / **No plate found**), "registered driver" veya "guest vehicle".

**C) Canlı giriş kamerası: iPhone kapı kamerası olarak (sunumun en etkileyici kısmı)**

Hazırlık (bir kere):
- iPhone'da **Ayarlar → Genel → AirPlay ve Süreklilik → Süreklilik Kamerası** açık olsun.
- iPhone ve Mac aynı Apple hesabında, Wi-Fi ve Bluetooth açık.

Deneme:
1. `ParkFlow-Baslat.command` açık olsun. Bilgisayarda operatör paneline gir (`operator@parkflow.app`).
2. iPhone'u kilitle, Mac'in yakınına **yatay ve sabit** koy (bir bardağa/kitaba yaslamak yeterli).
3. `ParkFlow-Giris-Kamerasi.command`'a çift tıkla. Listede iPhone'un "<isim> Kamerası  ← iPhone" olarak görünmeli.
   İlk seferde macOS kamera izni sorar → **İzin Ver** (sonra dosyayı tekrar aç).
4. Operatör panelindeki **Entry camera** kartında kırmızı **LIVE CAMERA** yazısı ve iPhone'un canlı görüntüsü çıkar.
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
| S9 | Çıkış yap → **Create an account** ile yeni hesap + plaka | Hesap açılıyor, giriş yapılıyor | ☐ |
| S11 | **My Vehicle → Scan with camera** ile kendi plakanı okut, **Use … as my plate** | Profildeki plaka değişir | ☐ |
| S12 | Başka bir hesabın plakasını okut | "linked to another account", kaydetme butonu yok | ☐ |
| S10 | Aynı plakayla ikinci hesap açmayı dene | "this plate is already linked to another account" hatası | ☐ |

### Operatör
| # | Ne yap | Ne görmelisin | ✓ |
|---|---|---|---|
| O1 | `operator@parkflow.app` / `operator123` ile giriş | Live status: Free, Occupancy, Inside, To confirm | ☐ |
| O2 | **Upload car photo** ile plakası net bir fotoğraf | Yeşil çerçeve + plaka + **Entered** | ☐ |
| O3 | Aynı fotoğrafı tekrar yükle | **Already inside** (aynı araç iki kez girmez) | ☐ |
| O4 | Plakasız bir fotoğraf (manzara vb.) yükle | **No plate found** | ☐ |
| O5 | Küçük resimlere tıkla | Önceki girişler büyük görünür | ☐ |
| O6 | **Vehicles inside / Exited** sekmeleri | Plaka, giriş saati, yer, durum; çıkanlarda ücret | ☐ |
| O8 | `ParkFlow-Giris-Kamerasi.command` ile iPhone kamerasına bir plaka göster | **LIVE CAMERA** görüntüsü, plaka yeşil çerçevede, **Entered** | ☐ |
| O7 | Bana **"trafik başlat"** de | Kat çubukları ve "Camera events" canlı değişir | ☐ |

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
| Backend testleri | 25/25 geçti | Bölüm 5 – birim/entegrasyon testleri |
| Vision testleri | 13/13 geçti | Bölüm 5 |
| **O1** Doluluk (CNN, 31.825 gerçek görüntü) | **%99,0** ✓ (hedef ≥ %90) | Tablo 5.3.1 |
| **O2** Plaka okuma (200 sentetik plaka) | %95 ✓ (hedef ≥ %85) – *sentetik, gerçek fotoğrafla tekrar ölçülmeli* | Tablo 5.3.1 |
| **O3** Araç-yer eşleştirme | **%75 / %68 / %37** ✗ (hedef ≥ %85) | Tablo 5.3.1 – bkz. README "O3 hakkında" |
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
