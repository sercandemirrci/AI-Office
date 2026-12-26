# 01 Proje kapsamı

## Hedef

AI Office, tek kullanıcının 20 uzman rolüne iş verebildiği, kararları ve teslimatları saklayan yerel bir çalışma ortamıdır. Kullanıcı görevlerin kimde olduğunu, hangi adımda beklediğini, ne değiştiğini ve hangi işlemlerin onay beklediğini Türkçe panelden izler.

## Kullanım senaryoları

| Kimlik | Kullanıcı amacı | Beklenen sonuç |
| --- | --- | --- |
| K-01 | Genel Müdür'e doğal dilde iş vermek | Codex kısa bir plan önerir. Motor en az sayıda uygun rolü, gerekli bağımlılıkları ve kaynakları doğrular. |
| K-02 | Belirli bir uzmanla çalışmak | Görev veya bireysel görüşme seçilen ajana gider. Mesaj ve teslimat ilgili proje ve ajan geçmişine bağlanır. |
| K-03 | Karmaşık işi izlemek | Kullanıcı Kanban, bağımlılık görünümü, canlı kayıtlar ve 3D/2D ofisten aynı görev durumunu görür. |
| K-04 | Kritik bir işlemi denetlemek | Onay merkezinde hedef, değişiklik ve etki görünür. Ret veya süre aşımı işlemi engeller. Acil durdurma tüm yeni çalıştırmaları duraklatır. |
| K-05 | Ertesi gün işe devam etmek | Proje kararları, görevler, doğrulanmış çıktılar ve kaldığı adım yeniden açılır. Belirsiz çalışmalar uzlaştırılır. |
| K-06 | Ek ücret oluşmadan çalışmak | Kota dolunca işler saklanır. Demo yerel, deterministik verilerle kullanılabilir. |
| K-07 | Ofisi düzenlemek | Ajan, departman, proje, araç yetkisi ve varsayılan sağlayıcı yönetilebilir. Geçmiş, bağlı kayıtlarla erişilebilir kalır. |
| K-08 | Zamanlanan işi ve sonucunu görmek | Kullanıcı yerel takvime görev ekler. Kuyruk kuralları çalışır, sonuç bildirilir ve arşivlenir. |

## İlk kullanılabilir sürüm

Faz 04–08 sonunda ajan yönetimi, doğrudan atama ve Genel Müdür planı, kalıcı kuyruk, hafıza, kota duraklatma, canlı kayıtlar, onay, arşiv ve Türkçe 2D panel hedeflenir. Gerçek görevler ilgili sağlayıcının Faz 03 ve Faz 07 kontrollerini geçtiğinde açılır. Faz 09’da aynı görev kayıtlarına bağlı izometrik 3D ofis eklenir. Faz 10’da zamanlamanın, bildirimlerin ve kullanıcıca seçilen entegrasyonların tamamlanması hedeflenir.

Tek kullanıcı ve tek bilgisayar temel çalışma modelidir. İnternete açık sunucu, çoklu kullanıcı ve ticari dağıtım mevcut kapsamın dışındadır. Şirket hafızası yerelde tutulur. Gerçek model çağrıları internet bağlantısına ve sağlayıcı hesabına ihtiyaç duyar.

## Eksikler, riskler ve tasarım karşılıkları

| Öncelik | Eksik veya risk | Tasarım karşılığı |
| --- | --- | --- |
| Kritik | Hesabın API, kredi veya ücretli modda çalışması | Sağlayıcı yolu izin listesiyle sınırlandırılır. Hesap ve harcama ayarı belirsizse gerçek çalıştırma kapalı kalır. |
| Yüksek | Claude Code'un yerel Windows kabuğunda yalıtım olmaması | İlk sağlayıcı deneyi araçsız. Dosya veya komut yetkisi yalnızca doğrulanmış sınırla açılır. |
| Yüksek | Sağlayıcı politikasının veya abonelik kapsamının değişmesi | Faz 03’te güncel belgeler, hesap ve kullanım biçimi tekrar doğrulanır. Resmî destek kaybolursa ilgili yol duraklatılır. |
| Yüksek | Modelin yanlış uzman seçmesi, döngü kurması veya dosya çakışması oluşturması | Şemalı plan, yetki ve döngü kontrolü, sınırlı düzeltme, sağlayıcı başına tek aktif deneme ve dosya kilidi. |
| Yüksek | Çökme sonrası aynı işin veya harici etkinin tekrarlanması | Kalıcı deneme kimliği, tekrar anahtarı ve etkisi belirsiz iş için uzlaştırma. |
| Yüksek | Proje verisinin yanlış modele veya projeye gitmesi | Görev için asgari bağlam, proje yetki kapsamı, aktarım ön izlemesi ve erişim testleri. |
| Orta | Yirmi karakter nedeniyle düşük performans veya erişilebilirlik kaybı | 2D önceliği, geç yüklenen 3D ve düşük grafik ayarı. |
| Orta | Bilgisayar uyurken zamanlanan işlerin kaçması | Açık telafi kuralı, tekil çalışma anahtarı ve kullanıcıya gecikme durumu. |
| Orta | Büyüyen kayıtların disk ve model bağlamı tüketmesi | Saklama süreleri, çıktı boyutu sınırı ve kaynaklı özetlerle bağlam bütçesi. |

İlk oturumda ürün kodu ve Git deposu bulunmadı. Yerel kurulum, izinler, hesap hakları ve gerçek çalışma kapasitesi için açık noktalar [proje durumunda](11_Proje_Durumu.md) tutulur.
