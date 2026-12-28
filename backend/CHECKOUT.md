# ParkFlow test ödemesi ve çıkış bariyeri

Yerel demoyu backend klasöründe `PARKFLOW_EXIT_MODE=barrier node src/server.js` ile başlatın.
Bu modda doğrulanmış bir park kaydı, kamera yeri boş gördüğünde de açık kalır.
Varsayılan modda ödeme denenene kadar önceki otomatik çıkış davranışı korunur.
İki modda da ödeme denendikten sonra geçiş onayı gerekir.

## Test akışı

1. Sürücü plakasını sorgular. Park doğrulandıysa Test payment ile onay veya Simulate decline ile ret denenebilir.
2. Operatör Manual ekranında çıkış plakasını girip Check payment and open seçer.
3. Confirm passage aracın geçtiğini bildirir. Yönetim panelinin Araçlar bölümünden sonuç izlenebilir.

## Test API sözleşmesi

Tesis kökü `/sites/{mall|metro}/api/checkout`. İstekler JSON ve POST kullanır.

- `/pay` sürücü oturumuyla sessionId, plate, amount (ana para birimi) ve outcome (approve veya decline) alır.
  Sunucu tarifeyi tekrar hesaplar. Tutar değişmişse 409 döner. Ödeme onaylanmışsa tekrar aynı makbuz döner.
- `/device/open` cihazın x-device-key başlığı ve plate ile çalışır. Ödenmemiş ziyaret için 409 döner.
  Başarı yanıtında plate, ticket ve expires (Unix milisaniye) bulunur. Aynı izin 30 saniye boyunca yeniden döner.
- `/device/pass` aynı cihaz kimlik doğrulamasıyla, open yanıtındaki plate ve ticket alanlarını alır.
  Süre geçtiyse yeni izin gerekir. Yinelenen başarılı bildirim aynı kapanış sonucunu döndürür.
- Operatör oturumuyla aynı işlemler için device yerine operator kullanılır.

## Canlı sisteme geçmeden önce

NODE_ENV=production iken bu simülasyon uçları 503 döner. Kart bilgisi göndermeyin.
Gerçek sağlayıcıda ödeme sonucunu yalnızca doğrulanmış sağlayıcı bildirimiyle kaydedin.
Cihaz başına kimlik, tesis ve şerit yetkilendirmesi, fiziksel geçiş sensörü ve güvenli kapanma kontrolü gerekir.
Test ödemesinin geçerliliği ziyaret boyunca sürer. 30 saniyelik süre yalnızca bariyer iznine aittir.
