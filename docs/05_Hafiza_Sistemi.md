# 05 Hafıza sistemi

## Kapsamlar ve veri modeli

| Kapsam | İçerik | Erişim |
| --- | --- | --- |
| Şirket | Kullanıcı tercihleri, ortak standartlar ve açıkça paylaşılmış kararlar | Kullanıcı ve izinli roller, yalnızca görevle ilgili alanlar |
| Proje | Kararlar, teknik belgeler, görev geçmişi, raporlar ve öğrenilen dersler | Seçili proje ve açık erişim yetkisi |
| Ajan | Uzmanlık talimatı sürümleri ve doğrulanmış çalışma tercihleri | Kullanıcı ve ilgili ajan, proje dersleri için aynı proje |
| Görev | İstek, plan, denemeler, onaylar, durumlar, devirler ve oturum kimlikleri | Görevin projesi ve atanmış rol |

Temel SQLite varlıkları `departments`, `agents`, `agent_versions`, `projects`, `tasks`, `task_dependencies`, `runs`, `events`, `approvals`, `usage_records`, `memory_entries`, `artifacts`, `schedules` ve `settings`. Sağlayıcı slotları ve dosya kilitleri aynı görev kimliğiyle ilişkilendirilir. Projeye ait ilişkiler proje kimliğiyle bağlanır. Bu sınır bağımlılık, arşiv indirme, canlı olay ve arama sorgularının tamamında uygulanır.

Her hafıza kaydı kapsam, proje veya ajan kimliği, tür, kaynak görevi, oluşturma ve güncelleme zamanı, sürüm ve duyarlılık taşır. Kullanıcı yanlış kaydı düzeltebilir ya da arşivleyebilir. Ajanın önerdiği genelleme, kullanıcı doğrulamasından sonra şirket hafızasına alınır. Proje dersi varsayılan olarak oluşturulduğu projede kalır.

## Arama ve modele verilen bağlam

1. Kullanıcının seçtiği proje ve ajanın yetkisiyle aday kayıtları daralt.
2. İlk sürümde SQLite FTS5 desteğini yerel Node sürümünde doğrula. Metin aramasında Türkçe `I/İ/ı/i` ve diakritik davranışını gerçek örneklerle ölç. Sade kapsam filtreleri FTS5 desteği bulunmadığında temel aramayı sağlar.
3. Önce geçerli kullanıcı tercihini, sonra doğrulanmış proje kararlarını ve doğrudan bağlı görev çıktılarını seç. Kaynak kimliği ve tarihini ekle.
4. Görev ve bağlam boyut limitinde kal. Gizli veya bu sağlayıcıya aktarımı kapalı kayıtları çıkar. Ajan sohbetini varsayılan olarak bütünüyle yeniden gönderme.

Kullanıcıya erişilebilen teslim raporu ve hafıza yerel arşivde tutulur. Sağlayıcı oturum kimliği devam için yardımcı kayıttır ve tek kurtarma kaynağı olamaz. Kota, bağlantı veya izin değişimi sonrasında eski oturumun kapsamı yeniden doğrulanır.

## Depolama, sürüm ve yedek

- Gerçek ve demo veritabanı, arşiv, çalışma klasörü, log ve yedek dizinleri fiziksel olarak ayrılır. Demo, sentetik kayıtlarla başlar ve gerçek projelere erişemez.
- Dosyalar uygulamanın yönettiği çıktı dizinine yazılır. Veritabanı sürümü, boyutu, içerik özeti, bütünlük değeri ve proje kapsamını saklar. Geçici çıktı doğrulanıp yayımlandıktan sonra görevin arşiv referansı kesinleşir. Açılışta sahipsiz geçici dosyalar inceleme durumuna alınır.
- Veri klasörünün altındaki sembolik bağ ve junction izlenmez. Açılışta kayıtsız dosyalar incelemeye taşınırken yalnızca bağlantının kendisi kenara alınır. Yarım kalan yedekleme veya onaylanmış yedek silme, sonraki açılışta temizlenir. Bildirimi okunamayan yedek listede görünmez.
- Göçler sürümlenir ve işlem içinde uygulanır. Yerel diskte WAL ile kısa yazma işlemleri ve sınırlı bekleme kullanılır. [SQLite WAL](https://sqlite.org/wal.html)
- Yedek önce yeni yazmaları ve arşiv değişikliklerini geçici olarak duraklatır. SQLite’ın tutarlı yedekleme mekanizması ile dosya manifesti aynı anlık görüntüye bağlanır. Kimlik bilgisi ve sağlayıcı önbelleği yedek kapsamı dışındadır. [SQLite Yedekleme API’si](https://sqlite.org/backup.html)
- Geri yükleme ayrı dizinde açılır. Şema sürümü, veritabanı bütünlüğü, dosya özetleri ve örnek görev arşivi kontrol edildikten sonra kullanıcı seçimiyle etkinleştirilir. Önceki kopya geri dönüş için korunur.

Pilot için önerilen saklama süreleri otomatik yedeklerde 7 günlük kopya ve ayrıntılı çalışma kayıtlarında 30 gün. Teslim raporları ve onay geçmişi kullanıcı arşivinde kalır. Süreler ayarlardan görünür. Saklama süresi dolan kayıtlar temizleme listesine alınır. Kalıcı silme [onay akışına](06_Guvenlik.md) bağlıdır.
