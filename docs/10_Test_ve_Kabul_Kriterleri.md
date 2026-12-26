# 10 Test ve kabul kriterleri

## Test yaklaşımı

Birim testleri plan doğrulama, yetki ve geçiş kurallarına odaklanır. Entegrasyon testleri geçici SQLite dosyası, sahte CLI olayları ve kontrollü alt süreçlerle kuyruk, izin ve kurtarmayı kapsar. Playwright, Windows üzerinde Türkçe paneli gerçek ağ sağlayıcısı olmadan uçtan uca sınar. Sağlayıcı testleri ayrı ve küçük ölçeklidir. Kota ve ücret senaryolarında sentetik olay kullanılır. [Playwright kılavuzu](https://playwright.dev/docs/intro)

Faz sonucu **Geçti**, **Başarısız** veya **Engelli** olarak tarih, Windows/istemci sürümü ve kanıtla kaydedilir. Performans sayıları aşağıdaki pilot hedeflerdir. Sonuçlar ölçümden sonra durum belgesine eklenir.

| Faz | Kabul senaryosu | Geçme ölçütü |
| --- | --- | --- |
| 01 | Klasör, ortam, kaynağı ve istenen belge setini denetle | Tam 15 Türkçe Markdown dosyası bulunur. Yerel bağlantılar çözülür. Katalogdaki 20 rol ve sağlayıcı ataması istekle eşleşir. Referans ve her iki sağlayıcı için resmî kanıt ve açık noktalar kaydedilir. Uygulama, bağımlılık ve Git değişikliği yoktur. |
| 02 | Temiz Windows çalışma kopyası | Sabitlenmiş Node/npm ile kilit dosyasından kurulum, tür kontrolü, derleme ve başlangıç testi hatasız. Yerel Git geçmişi mevcut. Gizli dosyalar ve veri klasörleri takip dışında. |
| 03 | Her sağlayıcıda resmî hesap ve küçük araçsız çağrı | Plan ve giriş türü doğrulanır. Sınırlı istek beklenen JSON’u döndürür. Kredi hareketi oluşmaz. Sentetik API anahtarı veya ücretli mod çalıştırmayı engeller. Yalıtım ve iptal sonucu kaydedilir. Başarılı koşullar yalnızca test edilen yeteneği açar. |
| 04 | Ajan/departman kayıtlarını yükle ve güncelle | 20 rol ve dört departman istekle eşleşir. Ekleme, düzenleme, devre dışı bırakma, arşivleme ve sağlayıcı değişimi çalışır. Devre dışı role yeni görev verilmez, eski geçmiş bulunur. |
| 05 | Plan, eşzamanlılık, teslim ve kurtarma | Doğrudan işte planlayıcı çağrısı sıfır. Tek adımlı iş tek uzmanla yürür. Döngü reddedilir. Sağlayıcı başına azami bir aktif deneme ve çakışan yazma için tek sahip görülür. Bağımsız iki sağlayıcı işi testte örtüşür. Çıkış, süre ve deneme sınırı uygulanır. Durdurma sonrası çocuk süreç kalmaz ve geç olay sonucu değiştirmez. Çökme sonrası kabul edilmiş çıktı korunur, belirsiz işlem tekrar gönderilmez, üst görev raporu bulunur. |
| 06 | Arama, yalıtım, göç ve yedek | A projesinin metin, dosya ve olayları B projesinden erişilemez. Gerçek ve demo verisi karşılıklı erişilemez. Türkçe arama örnekleri bulunur. Eski şema verisi korunarak ilerler. Yedekten görev, karar ve dosya bütünlüğü yeni dizinde doğrulanır. |
| 07 | Kota, ödeme ve çalıştırma ön koşulları | Sahte kota hatası işi bekletir ve yeniden açılışta korur. Eksik veri bilinmiyor olarak görünür. Kota açılmadan yeniden çağrı veya sağlayıcı değişimi olmaz. Ücret belirsizken gerçek başlatma ve gerçek zamanlama kapalıdır. Boştaki ajanlar 30 dakikalık gözlemde sıfır model çağrısı yapar. |
| 08 | Erişilebilir Türkçe 2D yönetim ve onay | Klavye ile görev oluşturma, Kanban, proje geçişi, ajan görüşmesi, onay/ret, arşiv ve acil durdurma yapılır. Akış kesintisinden sonra kayıp durum görülmez. Aynı onay ikinci kez kullanılamaz. |
| 09 | 20 karakterli ofis ve 2D geri dönüş | Her rolün masası vardır. Yürüme, oturma, çalışma ve bekleme görünür. İsim/rol/durum ve görev paneli eşleşir. Kamera hareketi ve yakınlaştırma çalışır. WebGL yokken 2D kullanılabilir. Düşük ayarda 1080p ve 20 karakterle hedef Windows bilgisayarında 60 saniye boyunca ortanca en az 30 FPS hedeflenir. |
| 10 | Zamanlama, bildirim ve harici onay | Uyku veya yeniden başlatma sonrası atlanan çalışma politikası uygulanır, aynı zaman diliminde tek iş oluşur. Görev durumları bildirilir. Harici gönderim deneme hedefinde bir kez gerçekleşir. Onaysız veya ücretli hedef çağrılmaz. |
| 11 | Yerel sürüm kabulü ve güvenlik | Geçersiz tarayıcı kaynağı, yanlış proje erişimi, kapsam dışı Windows yolu, junction, izinsiz komut ve modelden gelen yetki isteği reddedilir. Durdurma, süreç çökmesi ve geri yükleme senaryolarında kayıt tutarlılığı sürer. 1.000 görevlik sentetik projede görev listesi API’si hedef bilgisayarda 30 ölçümde p95 ≤ 500 ms hedefini karşılar. Kritik kabul testleri geçer ve engelli yetenekler kullanıcıya gösterilir. |

## Faz 11 kontrolleri

- `npm.cmd test` güvenlik senaryolarını (`test/acceptance.test.js`), rastgele anlarda çökmeyi (`test/crash.test.js`) ve 1.000 görevlik hız ölçümünü içerir. Panel tarafı `npm.cmd run test:ui` ile sınanır.
- Daha uzun çökme denemesi için PowerShell’de `$env:AI_OFFICE_CRASH_ROUNDS = 30; node --test test/crash.test.js` çalıştırılır. Testler geçici klasör kullanır, `.ai-office` verisine dokunmaz.
- Sonuçlar [kabul raporundadır](13_Kabul_Raporu.md).

## Faz 01 kontrolleri

- Windows ve araç sürümleri yalnızca tanılama komutlarıyla incelenir. SQLite bellek içi sorgusu çalışma zamanı desteğini sınar.
- Markdown dosyaları UTF-8, başlık, iç bağlantı, faz ve rol eşleşmesi bakımından kontrol edilir. [Gerçekleşen kontroller](11_Proje_Durumu.md)
