# 02 Teknik mimari

## Yerel çalışma modeli

Tek Windows uygulama süreci yerel HTTP sunucusunu ve görev yöneticisini barındırır. Tarayıcı paneli aynı kaynaktan sunulur. Sağlayıcı istemcileri kontrollü alt süreçlerdir. SQLite tek uygulama yazarıyla kullanılır. Model yanıtını beklerken veritabanı işlemi açık tutulmaz.

```mermaid
flowchart LR
    UI["React paneli ve 2D / 3D ofis"] <-->|"Yerel HTTP ve SSE"| API["Uygulama servisi"]
    API --> Q["Görev planlayıcı ve kuyruk"]
    API --> M["Hafıza ve arşiv"]
    Q --> P["Yetki, onay ve kota denetimi"]
    P --> R["Sağlayıcı çalıştırıcısı"]
    R --> C["Yerel Codex istemcisi"]
    R --> A["Yerel Claude Code istemcisi"]
    R --> D["Yerel demo çalıştırıcısı"]
    Q --> DB[("SQLite")]
    M --> DB
    M --> F["Proje çıktı deposu"]
```

## Teknoloji seçimi

| Seçim | Gerekçe ve kontrol |
| --- | --- |
| TypeScript ve npm | Panel, servis ve sağlayıcı olayları ortak tip kullanır. Dış girdiler çalışma zamanında doğrulanır. Faz 02’de sürümler ve kilit dosyası sabitlenir. |
| Node.js 26 LTS | Windows ortamında 26 serisi mevcut. Güncel 26 LTS yaması, kullanılacak paketlerin desteği ve temiz kurulum Faz 02’de doğrulanır. [Node.js sürüm takvimi](https://nodejs.org/en/about/previous-releases) |
| Fastify | Yerel API için rota şeması, istek doğrulama ve kontrollü yanıt yapısı sağlar. Girdi şemaları uygulamanın sürümlü kaynaklarıdır. [Fastify doğrulama belgeleri](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/) |
| React ve Vite | Görev ekranları ve ofis görünümleri aynı durum modelini paylaşır. Vite geliştirme ve statik derleme için kullanılır. [Vite kılavuzu](https://vite.dev/guide/) |
| SQLite ve `node:sqlite` adayı | Tek makinede ayrı bir veritabanı servisi gerektirmez. Hazır Node modülü ek Windows yerel derlemesini azaltır. Modülün sürüm adayı statüsü nedeniyle depo arayüzü arkasında tutulur. Faz 06’da göç ve yedekleme testlerinden geçmesi gerekir. [Node SQLite belgesi](https://nodejs.org/api/sqlite.html) |
| Three.js ve React Three Fiber | 3D sahne React durumuna bağlanır. Faz 09’da React 19 ile R3F 9 kullanıldı. Modeller ve ışık Blender ile önceden hazırlanır, panel yalnızca hazır dosyaları çizer. [R3F sürüm uyumu](https://r3f.docs.pmnd.rs/getting-started/introduction) |
| Git ve Playwright | Git geliştirme geçmişini ve uygun dosya görevlerinin geçici çalışma alanlarını sağlar. Playwright Türkçe paneli ve uçtan uca demo akışlarını doğrular. [Playwright gereksinimleri](https://playwright.dev/docs/intro#system-requirements) |

Tek kullanıcı ve tek makine ölçeğinde PostgreSQL ve mikroservis altyapısının işletim yükü yüksek kalır. Çoklu yazıcı veya uzak çalışma ihtiyacı ortaya çıkarsa depo ve servis sınırları üzerinden yeniden değerlendirilir. Masaüstü paketleme ancak tarayıcıyla çalışmanın ölçülmüş bir kullanım sorununa dönüşmesi hâlinde değerlendirilir.

## Modüller ve sözleşmeler

- **Panel ve API** görev, ajan, departman, proje, onay ve arşiv kaynaklarını sunar. Durum değiştiren istekler kimlik, kapsam ve tekrar anahtarıyla doğrulanır.
- **Görev motoru** planı doğrular ve başlatma, bekleme, devir, iptal ve teslim kararlarını verir. İki sağlayıcı için ortak sınırları uygular.
- **Sağlayıcı bağdaştırıcısı** bağlantı ve yetenek durumunu bildirir, görev başlatır veya durdurur ve olayları ortak biçime çevirir. Kota bilgisinin kaynağını ve ne zaman alındığını taşır. Desteklenmeyen yetenek açıkça belirtilir.
- **Politika ve onay** çalışma alanını, araç listesini, abonelik koşullarını ve işleme özgü onayları denetler. Demo çalıştırıcısına gerçek kimlik bilgisi verilmez.
- **Hafıza ve arşiv** kapsamlı bağlam araması, sürümlü görev raporları, dosya listesi ve geri yükleme işlemlerini yönetir.
- **Zamanlama ve bildirim** planlanan işi mevcut kuyruğa ekler. Kullanıcı tanımlı zaman dilimini ve atlanan çalışma politikasını saklar. Çalışma zamanı ve görev aynı SQLite işleminde yazılır.
- **Dış bağlantı** tamamlanan görevin sonucunu izin listesindeki ücretsiz hedefe gönderir. Yalnızca onay merkezinden çağrılır ve her onay için en fazla bir istek yapar.

İstemci açılışta durum görüntüsünü alır. Ardından sunucudan tarayıcıya tek yönlü SSE akışıyla değişiklikleri izler. Durum ve olay aynı SQLite işleminde yazılır. Bağlantı koparsa olay sıra numarasıyla devam edilir. Saklama penceresi aşılmışsa istemci güncel görüntüyü çeker. Olaylar görev ve deneme kimliği, tür, zaman ve güvenli özet içerir. Ağ ve tarayıcı kayıtlarına ham sağlayıcı çıktısı taşınmaz.

## Başlatma ve kurtarma

Gerçek ve demo modları farklı süreç profilleri, veri dizinleri, portlar ve tarayıcı oturum kimlikleri kullanır. Aynı profilin iki örneği eşzamanlı yazamaz. Durdurma bayrağı, kuyruk ve son doğrulanmış çıktı veritabanında kalıcıdır. İşlem çökerse sistem açık denemeleri ve mevcut süreçleri uzlaştırır. Kaynağı doğrulanamayan sonuçlar arşive kabul edilmez. [Görev kurtarma akışı](04_Akilli_Gorev_Yonetimi.md)
