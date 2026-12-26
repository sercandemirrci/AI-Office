# 09 Geliştirme yol haritası

| Faz | Teslimat | Bağımlılık ve çıkış koşulu |
| --- | --- | --- |
| 01 Kapsam ve teknik dokümantasyon | Ortam raporu, referans incelemesi, resmî kaynak araştırması ve 15 Türkçe belge | Doküman sayısı, bağlantılar, rol dağılımı ve kapsam gözden geçirilir. |
| 02 Geliştirme ortamı ve Git | Windows kurulum kılavuzu, yerel Git deposu, sürümü belirlenmiş Node/npm, kilit dosyası ve derleme/test altyapısı | Proje sahibinin açık onayı gerekir. Temiz Windows kurulumunda temel kontroller çalışır. |
| 03 Bağlantı doğrulaması | Claude Code ve Codex için resmî abonelik ve araçsız test kaydı, ücret kontrolü, Windows yalıtımı sonucu | Faz 02. Her sağlayıcı için bağlantı, maliyet ve yetenek sonucu ayrı raporlanır. |
| 04 Ajan altyapısı | Dört departman, 20 sürümlü rol, sağlayıcı bağdaştırıcıları ve deterministik demo | Faz 02–03. Bağlantısı engelli sağlayıcı rollerinde demo ve ayar yönetimi kullanılabilir. |
| 05 Akıllı görev dağıtımı | Doğrudan atama, Genel Müdür planı, bağımlılık grafiği, kalıcı kuyruk, devir, QA, kilit, kesme ve teslim | Faz 04. Çökme, yarış koşulu, yeniden deneme ve iptal sentetik olaylarla doğrulanır. |
| 06 Hafıza ve proje yönetimi | Proje ve şirket hafızası, arama, arşiv, göçler, yedek ve geri yükleme | Faz 05’te kullanılan kalıcı görev depolaması üzerinde genişletilir. Proje ve demo sınırları sınanır. |
| 07 Kota ve maliyet | Çalıştırma ön koşulları, izleme, duraklatma ve yeniden değerlendirme | Faz 03 bulguları ile 05–06 altyapısı gerekir. Ücretli yola geçiş testleri başarılı olana kadar gerçek otomasyon açılmaz. |
| 08 Yönetim paneli | Türkçe erişilebilir 2D ofis ve panel, yönetim, Kanban, görüşme, canlı kayıt, onay, arşiv ve ayarlar | Faz 04–07 servisleri. Ana kullanıcı akışı Playwright ile doğrulanır. Zamanlama ve bildirimlerin tam akışı Faz 10’da bağlanır. |
| 09 3D ofis | Özgün izometrik sahne, insan karakterler, durum animasyonları, kamera ve 2D geçişi | Faz 08. Aynı görev durumunu gösterir, yerel performans ve 2D erişim ölçülür. |
| 10 Entegrasyonlar | Kalıcı yerel zamanlama, bildirimler ve onaylı harici bağlantılar | Faz 07–09. Ücretsiz ve yetkilendirilmiş bağlantılar seçilir. Ödeme veya yayın gerektiren entegrasyon kapsamı kullanıcıya sunulur. |
| 11 Güvenlik, performans ve kabul | Windows uçtan uca senaryoları, veri/işlem kurtarma denemesi ve kabul raporu | Önceki fazların gerekli yetenekleri doğrulanır, açık engeller ve desteklenen profiller kaydedilir. |

## Teslim düzeni

Her faz sonunda tamamlanan işler, çalışan testler, açık engeller, karar değişiklikleri ve sıradaki adım [proje durumuna](11_Proje_Durumu.md) yazılır. Kullanıcıya kısa Türkçe özet verilir. Satır bazında kabul koşulları [test planında](10_Test_ve_Kabul_Kriterleri.md) bulunur.

Faz 02’nin ilk teslimi yerel geliştirme araçlarının ve Git’in güvenilir biçimde kurulmasıdır. Sağlayıcı hesabı ve ödeme kontrolleri Faz 03’ün işidir. WSL2 kurulumu, araçsız Claude denemesi için bir ön koşul değildir. Claude’a doğrudan dosya veya komut yetkisi verilecekse yalıtım seçimi tekrar değerlendirilir.
