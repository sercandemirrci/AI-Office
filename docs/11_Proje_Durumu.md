# 11 Proje durumu

**Güncelleme** 26 Aralık 2026

Faz 01’in teknik tasarımı ve Faz 02’nin Windows geliştirme altyapısı hazır. Faz 03’te Claude Code ve Codex abonelik bağlantıları araçsız profilde doğrulandı. Dosya ve komut erişimi iki sağlayıcıda da kapalıdır. Faz 04’te 20 rol, dört departman, sağlayıcı bağdaştırıcıları ve kota kullanmayan demo hazırlandı. Faz 05’te kalıcı görev kuyruğu, planlama, kalite kontrolü ve kurtarma demo üzerinde çalışıyor. Faz 06’da projeler, hafıza, Türkçe arama, dosya arşivi ve yedekleme eklendi. Faz 07’de kota ve ücret denetimi tamamlandı. Gerçek görev, proje sahibi hesap ayarlarını teyit edince başlar. Teyit bir saat geçerlidir. Faz 08’de Türkçe yönetim paneli, 2D ofis, onay merkezi ve yerel oturum koruması eklendi. Faz 09’da özgün modellerle 3D ofis eklendi. Faz 10’da yerel zamanlama, bildirimler ve onaylı dış gönderim eklendi. Faz 11’de güvenlik, çökme, geri yükleme ve hız denemeleri tamamlandı. Yol haritasındaki bütün fazlar bitti. Gerçek mod 25 Aralık 2026’da iki sağlayıcıyla uçtan uca çalıştı ve masaüstü kısayolu eklendi. [Kabul raporu](13_Kabul_Raporu.md) [Windows kurulumu](../README.md#windows-kurulumu)

## Yerel geliştirme ortamı

| İnceleme | Gözlem |
| --- | --- |
| Çalışma klasörü | Başlangıçta boştu. `git status` Git deposu bulamadı. |
| İşletim sistemi | Windows 11 x64, Windows PowerShell 5.1. |
| Git | `2.56.1.windows.2`. Faz 02’de `main` dalında yerel depo başlatıldı. |
| Node.js ve npm | Bilgisayarda Node `26.15.1` ve npm `11.21.3` kurulu. Faz 11 sonunda, 25 Aralık 2026’da `26.13.1` sürümünden güncellendi. [Node.js sürümleri](https://nodejs.org/en/about/previous-releases) |
| SQLite | `node:sqlite` üzerinden bellek içi veritabanı açıldı, sürüm sorgusu başarıyla `3.54.1` döndürdü. Dosya tabanlı depolama Faz 04’te, tam metin arama (FTS5) ve yedekleme Faz 06’da sınandı. |
| Codex | PATH, VS Code eklentisinin `codex.exe` dosyasını gösteriyor. `codex --version` sonucu `0.180.0-alpha.5.1`; çalışırken ev dizini ve PATH takma adı uyarısı verdi. Sabit resmî CLI ve yalıtımı Faz 03’te doğrulanacak. |
| Claude Code | Bu PowerShell oturumunun PATH’inde `claude` bulunamadı. Faz 03’te resmî kararlı istemci kurulum ve giriş durumu doğrulanacak. |
| WSL | `wsl.exe` bulunuyor. `wsl.exe --list --verbose` çalıştığı oturumda WSL’nin yüklü olmadığını bildirdi. Gerektiğinde ayrı kurulum ve yalıtım deneyi değerlendirilecek. |
| Ortam anahtarları | Bu oturumda bakılan OpenAI/Codex API anahtarı ve seçili Anthropic anahtar, token ve bulut sağlayıcı değişkenleri tanımlı görünmedi. Yalnızca değişken adlarının varlığı kontrol edildi. |

## Faz 01 araştırma sonucu

- Referans kılavuz ve kurulum yönergesi incelendi. Yerel panel, doğrudan görev atama, demo ve akış yaklaşımı [ofis tasarımına](07_Arayuz_ve_3D_Ofis.md) işlendi.
- ChatGPT Plus ve Claude Pro’nun resmî komut satırı yöntemleri belgelendi. Hesap etkinliği, ek kredi koruması ve Windows yalıtımının açık noktaları [maliyet ve kota tasarımında](08_Maliyet_ve_Kota.md).
- Boş klasör, araç sürümleri ve bellek içi SQLite sorgusu kontrol edildi. Sağlayıcı hesabına giriş, model isteği, bağımlılık kurulumu ve Git başlatma Faz 01 kapsamında yapılmadı.

## Faz 01 kabul sonucu

**Geçti.** İstenen 15 dosya adı, UTF-8 içeriği, başlıkları ve 40 yerel Markdown bağlantısı doğrulandı. Katalogdaki 20 rolün adı, sırası ve varsayılan sağlayıcısı proje talebiyle karşılaştırıldı. Dört departman ve yol haritasındaki 11 faz, kabul planıyla kontrol edildi. Faz 01’in sonunda klasörde yalnızca istenen Markdown dosyaları vardı. Hesap ve uygulama testleri sonraki fazların kabul koşullarıdır.

## Faz 02 kabul sonucu

**Geçti.** Node ve npm sürümleri proje ayarına, bağımlılıklar bütünlük değerleriyle kilit dosyasına yazıldı. Doğrudan bağımlılıklar resmî npm deposundan alındı. Fastify yerel sağlık denetimini ve React/Vite derlemesini aynı adresten sunuyor.

| Kontrol | Kanıt |
| --- | --- |
| Temiz Windows kurulumu | Ayrı ve boş bir geçici klasörde kilit dosyasıyla `npm ci --offline --ignore-scripts` çalıştırıldı. 97 paket önceden doğrulanan npm önbelleğinden kuruldu. |
| Tür kontrolü, test ve derleme | Temiz kopyada `npm run typecheck`, `npm test` ve `npm run build` geçti. Sağlık denetimi testi 1/1 başarılı. |
| Derlenmiş başlangıç | `127.0.0.1:4747` üzerinde Türkçe HTML, JavaScript, CSS ve sağlık yanıtı doğrulandı. |
| Geliştirme başlangıcı | `127.0.0.1:5173` üzerindeki Vite sayfası, TypeScript modülü ve sağlık isteğinin Fastify’a yönlendirilmesi doğrulandı. |
| Git ve gizli veriler | Yerel `main` dalı hazırlandı. Örnek ortam dosyası, sağlayıcı kimliği, veri, arşiv, yedek ve derleme yollarının Git dışında kaldığı denetlendi. |

Bağlantı testleri yalnızca localhost ile yapıldı. Bu fazda model kotası kullanılmadı.

## Faz 03 kabul sonucu

**Araçsız bağlantı: Geçti. Dosya ve komut erişimi: Engelli.** Testler 24–25 Aralık 2026’da Windows `10.0.26200` üzerinde yapıldı. Her sağlayıcıya bir gerçek istek gönderildi.

| Kontrol | Claude Code | Codex |
| --- | --- | --- |
| İstemci | `2.1.358`, VS Code eklentisinin içinde. Anthropic imzası geçerli. | `0.180.0-alpha.5.1`, VS Code eklentisinin içinde. OpenAI imzası geçerli. |
| Giriş ve plan | `claude.ai`, abonelik planı | `chatgpt`, abonelik planı. İstemcinin bildirdiği plan adı beklenenden farklıydı, proje sahibi onayladı. |
| Ek ücret kontrolü | Hesap ekranında kullanım kredileri kapalıydı. | İstemci kredi olmadığını bildirdi. Otomatik yüklemenin kapalı olduğunu proje sahibi teyit etti. |
| Araçsız istek | Geçti. Şemaya uygun JSON, çıkış 0, 1,98 sn. | Geçti. Şemaya uygun JSON, çıkış 0, 5,37 sn. Araç olayı görülmedi. |
| Bildirilen kullanım | 2 giriş, 86 çıkış token. Önbellek alanları kaydedilmedi. | 8.255 giriş, 33 çıkış token |
| İstekten sonra | Kullanım ekranına yeniden bakılmadı. | Kredi yok. Kota göstergesi değişmedi. |
| Girişsiz istemci | Boş yapılandırmayla istek göndermeden hata verdi. | Boş yapılandırmayla istek göndermeden hata verdi. |

| Ortak kontrol | Sonuç |
| --- | --- |
| Otomatik testler | `npm test` 10/10, `npm run typecheck` ve `npm run build` geçti. |
| Ücretli yol | API anahtarı, özel uç nokta, kredi, dolu kota, eksik veri, farklı plan ve süresi dolmuş teyit sentetik testlerde başlatmayı engelledi. |
| İptal ve süre sınırı | Sentetik süreç ağacında ana ve alt süreç kapandı. Gerçek bir model isteği iptal edilerek denenmedi. |
| Limit | Sentetik limit hatası ayrı sonuç olarak tanındı. Gerçek kota tüketilerek denenmedi. |
| Windows yalıtımı | Codex `elevated` kipi, `:workspace` profiliyle proje klasörüne yazmayı, internet ve localhost bağlantısını engelledi. Çalışma alanı dışındaki dosyaları **okumayı engellemedi**. `mxc` kipi bu bilgisayarda kullanılamıyor. |

`ANTHROPIC_API_KEY` tanımlıyken `claude auth status` yine `claude.ai` ve `pro` gösteriyor. Anahtar yalnızca `apiKeySource` alanında görünüyor. Denetim bu alanı ve ortam değişkenlerini ayrıca kontrol eder.

Durum denetimi `npm.cmd run provider:check` ile çalışır ve model isteği göndermez. Teyit verilmediği için **allowed: false** göstermesi beklenir.

## Faz 04 kabul sonucu

**Geçti.** Testler 25 Aralık 2026’da Windows `10.0.26200`, Node `26.13.1` üzerinde yapıldı. Bu fazda model isteği gönderilmedi.

| Kontrol | Kanıt |
| --- | --- |
| Otomatik testler | `npm test` 32/32, `npm run typecheck` ve `npm run build` geçti. |
| Rol ve departmanlar | 20 rolün adı, sırası, departmanı, sağlayıcısı, talimatı ve yetkisi [katalog tablosuyla](03_Ajan_Organizasyonu.md) otomatik karşılaştırıldı. |
| Yönetim | Ekleme, düzenleme, devre dışı bırakma, arşivleme, geri alma ve sağlayıcı değişimi çalışıyor. Her düzenleme yeni sürüm oluşturur, eski sürüm değiştirilemez ve silinemez. |
| Görev reddi ve geçmiş | Devre dışı ve arşivdeki ajan yeni görev alamadı. Önceki çalışması ve o günkü ajan sürümü bulundu. |
| Yetki sınırı | Sağlayıcı değişimi yetkileri değiştirmedi. Yetki üst sınırının genişletilmesi reddedildi. |
| Demo | 20 rolde aynı girdi aynı sonucu verdi. Hata, kota, iptal ve süre sınırı ayrı kaydedildi. |
| Bağdaştırıcılar | Sahte istemcilerle sonuç, limit, iptal ve engel durumları iki sağlayıcıda sınandı. Resmî istemcilerden yalnızca giriş, plan ve kota okundu. |
| Veri ayrımı ve kurtarma | Gerçek ve demo veritabanları birbirinin yerine açılamadı. İkinci örnek reddedildi. Yarım deneme yeniden açılışta kesildi olarak işaretlendi. |
| Canlı başlangıç | Demo `4748`, gerçek mod `4747` ve Vite `5173` birlikte çalıştı. Gerçek modda görev başlatma ve yabancı kaynaktan gelen istek reddedildi. |

Bağdaştırıcı düzenlemesinden sonra gerçek model isteği yinelenmedi. Yeni ortak yol gerçek yanıtla ilk kez Faz 07 öncesindeki kontrollü denemede sınanacak.

## Faz 05 kabul sonucu

**Geçti, yalnızca demo ve sahte istemcilerle.** Testler 25 Aralık 2026’da Windows `10.0.26200`, Node `26.13.1` üzerinde yapıldı. Bu fazda model isteği gönderilmedi.

| Kontrol | Kanıt |
| --- | --- |
| Otomatik testler | `npm test` 55/55, `npm run typecheck` ve `npm run build` geçti. Motor testleri üç kez daha hatasız yinelendi. |
| Doğrudan ve otomatik atama | Doğrudan işte planlayıcı çağrısı sıfır. Tek adımlı plan tek uzmanla yürüdü. |
| Plan doğrulama | Döngü, bilinmeyen veya kapalı rol, fazla yetki, izinsiz yazma alanı ve sınır aşımı reddedildi. Belirsiz istek kullanıcıya soru olarak döndü. |
| Eşzamanlılık ve kilit | Sağlayıcı başına en fazla bir aktif deneme görüldü. İki sağlayıcının bağımsız işleri örtüştü. Çakışan yazma alanının tek sahibi oldu. |
| Devir ve kalite kontrolü | Sonraki adıma yalnızca kabul edilmiş çıktı geçti. Kontrolü farklı bir ajan yaptı, düzeltme bir kezle sınırlı kaldı. |
| Sınırlar | Adım başına 2 deneme, deneme başına 5 dakika ve görev başına 20 dakika uygulanıyor. Kota beklemesi deneme hakkını harcamadı ve sağlayıcıyı duraklattı. |
| Durdurma | Acil durdurma gerçek bir süreç ağacını kapattı ve kalıcı kaldı. İptalden sonra gelen sonuç görevi değiştirmedi. |
| Çökme | Zorla kapatılan süreçten sonra kabul edilmiş çıktı korundu, artık süreç kapatıldı, iş kendiliğinden yinelenmedi ve teslim raporu bulundu. |
| Göç | Faz 04 veritabanı kayıtları korunarak yeni şemaya geçti. |

Testler, kilidi elinde tutan işin onu bekleyen işin arkasına düşerek kuyruğu kilitlediğini gösterdi. Hata düzeltildi ve aynı test artık bunu denetliyor.

## Faz 06 kabul sonucu

**Geçti.** Testler 25 Aralık 2026’da Windows `10.0.26200`, Node `26.13.1`, SQLite `3.54.1` üzerinde yapıldı. Bu fazda model isteği gönderilmedi.

| Kontrol | Kanıt |
| --- | --- |
| Otomatik testler | `npm test` 71/71, `npm run typecheck` ve `npm run build` geçti. Proje ve motor testleri üç kez daha hatasız yinelendi. |
| Proje sınırı | Bir projenin hafıza, dosya, görev, çalışma ve olaylarına başka projeden yapılan 12 tür istek 404 döndü. Aynı kayıtlar kendi projesinde açıldı. |
| Gerçek ve demo ayrımı | Hafıza, dosya, arama ve yedek karşı moddan açılamadı. |
| Türkçe arama | `ışık`, `IŞIK`, `isik`, `İSTANBUL`, `ILIK`, `şoför` ve `görev` gibi örnekler doğru kaydı buldu. SQLite’ın kendi sadeleştirmesi `ı` harfinde yetersiz kaldığı için metin ve sorgu ortak bir işlevden geçiyor. |
| Modele verilen bağlam | Yalnızca izinli, ilgili ve gizli olmayan kayıtlar, en fazla yaklaşık 6.000 karakter olarak eklendi. Paylaşıma kapalı projede gerçek sağlayıcı çağrılmadı. |
| Dosya ve rapor | Dosyalar sürümleniyor ve okunurken bütünlüğü denetleniyor. Her sonuçlanan görevin raporu bir kez arşivleniyor. Kayıtsız dosyalar silinmeden inceleme klasörüne taşınıyor. |
| Göç | Faz 04 ve Faz 05 veritabanları kayıtları korunarak yeni şemaya geçti. |
| Yedek ve geri yükleme | Görev, karar ve dosya yeni klasörde doğrulandı. Seçilen kopya yeniden başlatınca açıldı, önceki veriye dönülebildi. Bozuk veya değiştirilmiş yedi yedek türü reddedildi. |

Geri yüklenen kopyada kuyruk durdurulmuş olarak açılır. Yedekten sonra tamamlanmış bir işin yeniden çalışması böylece önlenir. Canlı denemede UTF-8 olmayan metnin bozuk kaydedildiği görüldü, bu istekler artık reddediliyor.

## Faz 07 kabul sonucu

**Geçti, sahte istemcilerle.** Testler 25 Aralık 2026’da Windows `10.0.26200`, Node `26.13.1` üzerinde yapıldı. Bu fazda model isteği gönderilmedi.

| Kontrol | Kanıt |
| --- | --- |
| Otomatik testler | `npm test` 86/86, `npm run typecheck` ve `npm run build` geçti. Kota, motor ve bağdaştırıcı testleri üç kez daha hatasız yinelendi. |
| Kota beklemesi | Sahte kota hatası işi bekletti. Bekleme ve açılma zamanı yeniden açılışta korundu. Süre dolmadan veya kullanıcı kotayı kontrol ettiğini bildirmeden yeni çağrı yapılmadı, başka sağlayıcıya geçilmedi. |
| Kotanın açılması | Codex işi yalnızca resmî durum kotayı açık bildirince sıraya döndü. Dolu veya bilinmeyen durumda bekledi. Claude kendiliğinden açılmadı. |
| Eksik veri | Okunamayan kota **bilinmiyor** olarak gösterildi. Token bildirmeyen çalışmalar ayrı sayıldı. |
| Hesap teyidi | Teyit yokken görev kaydedildi, sağlayıcı çağrılmadı. Bir saatlik süre, istek sayısı, hesap veya sürüm değişikliği ve yeniden başlatma teyidi geçersiz kıldı. |
| Ücret belirtisi | Hızlı mod, kullanım kredisi, API anahtarı, araç veya harici araç sunucusu gösteren sahte Claude olayları süreci durdurdu. Sağlayıcı yeni teyide kadar kilitli kaldı. |
| Zamanlama | Zamanlanmış gerçek görev, geçerli teyit varken de başlamadı. |
| Boşta gözlem | 20 etkin ajan ve teyit bekleyen bir görevle 31 dakika gerçek süreli gözlem yapıldı. Model çağrısı 0, istemci çağrısı 0. Sahte saatli 30 dakikalık test de sıfır model çağrısı gösterdi. |
| Göç | Faz 05 ve Faz 06 veritabanları kayıtları korunarak yeni şemaya geçti. |
| Canlı başlangıç | Derlenmiş uygulama iki modda açıldı. Gerçek modda teyitsiz görev bekledi, yanlış plan ve yabancı kaynak reddedildi. Codex kotası model isteği olmadan okundu. |

Kod incelemesinde üç açık bulundu ve düzeltildi: satır sonu gelmeden biten son olayın denetlenmemesi, kota dolu bildirimine rağmen gelen yanıtın kabul edilmesi ve teyit sırasında gelen ücret uyarısının silinmesi. Üçü de artık testle denetleniyor.

## Faz 08 kabul sonucu

**Geçti, demo ve sahte istemcilerle.** Testler 25 Aralık 2026’da Windows `10.0.26200`, Node `26.13.1` ve Brave üzerinde yapıldı. Bu fazda model isteği gönderilmedi.

| Kontrol | Kanıt |
| --- | --- |
| Otomatik testler | `npm test` 94/94, `npm run test:ui` 7/7, `npm run typecheck` ve `npm run build` geçti. Tarayıcı testleri bir kez daha hatasız yinelendi. |
| Klavye ile kullanım | Görev oluşturma, Kanban, proje açma ve geçiş, ajan görüşmesi, onay ve ret, arşiv, acil durdurma ve yeniden açma yalnızca klavyeyle tamamlandı. |
| Akış kesintisi | Sunucu kapalıyken tamamlanan iş, bağlantı dönünce sayfa yenilenmeden göründü. Uygulama yeniden başlayınca eski oturum kapandı ve giriş yönergesi açıldı. |
| Tek kullanımlık onay | Aynı onay ikinci istekte ve eski kalmış ikinci sekmede reddedildi. Hedefi değişen, süresi dolan, durdurulan veya önceki oturumdan kalan onay uygulanmadı. |
| Yerel oturum | Giriş bağlantısı bir kez çalıştı. Oturumsuz, CSRF anahtarsız ve diğer modun çerezini taşıyan istekler reddedildi. |
| Erişilebilirlik | 13 görünüm ve yeni görev penceresi, açık ve koyu temada otomatik WCAG denetiminden bulgusuz geçti. 360 piksel genişlikte sayfa taşmadı. |
| Güvenli gösterim | Görev metnindeki HTML çalışmadı, metin olarak göründü. |
| Gerçek mod akışı | Sahte istemciyle görev, panelden hesap teyidi verilene kadar bekledi, sonra bir kez çalıştı. |
| Göç | Faz 05, 06 ve 07 veritabanları kayıtları korunarak yeni şemaya geçti. |
| Canlı başlangıç | Derlenmiş uygulama iki modda ve Vite geliştirme sunucusunda giriş bağlantısıyla açıldı. |

Tarayıcı testleri dört hata gösterdi ve hepsi düzeltildi: görüşme ekranından çıkınca panelin çökmesi, pencerede odağın yanlış yere gitmesi, yeni açılan projeden Genel projesine dönülmesi ve görev ayrıntısının dar ekranda taşması. Artık bir ekrandaki hata bütün paneli kapatmaz.

## Faz 09 kabul sonucu

**Geçti, demo verisiyle.** Testler 25 Aralık 2026’da Windows `10.0.26200`, Node `26.13.1`, Brave ve AMD Radeon RX 580 üzerinde yapıldı. Bu fazda model isteği gönderilmedi.

| Kontrol | Kanıt |
| --- | --- |
| Otomatik testler | `npm test` 101/101, `npm run test:ui` 12/12, `npm run typecheck` ve `npm run build` geçti. |
| Masa ve yerleşim | 20 rolün kendi odasında ayrı masası var. Yeni, taşınan ve arşivlenen ajan masası çakışmadan yerleşti. |
| Hareket | Yürüme, oturma, çalışma ve bekleme ekran görüntüleriyle görüldü. Masalardan toplantı koltuklarına giden bütün yollar otomatik denetlendi, hiçbiri masadan veya duvardan geçmiyor. |
| Eşleşme | Etiketteki ad ve durum, ajan listesi ve görev paneli aynı kaydı gösterdi. Teslim ve hata kısa etiketle göründü. |
| Kamera | Kaydırma, yakınlaştırma, döndürme ve başa dönme fare, düğme ve klavyeyle çalıştı. |
| 2D geri dönüş | WebGL yokken, sahne sonradan durunca ve dosya açılamayınca ofis 2D görünümle çalıştı. |
| Hareket azaltma | Karakter yürümeden yerine geçti, kamera animasyonsuz konum değiştirdi. |
| Performans | 1920×1080 pencerede (sahne alanı 1342×854), 20 karakterle 60 saniye ölçüldü. Ortanca kare hızı düşük ayarda **67**, yüksek ayarda **67** FPS. En yavaş %5’lik dilim 66 ve 66 FPS. Hedef 30, uygulama kendini yaklaşık 60 ile sınırlar. |
| Erişilebilirlik | İki ofis görünümü de açık ve koyu temada otomatik WCAG denetiminden bulgusuz geçti. |
| Yükleme | 3D dosyaları (yaklaşık 25 MB) yalnızca 3D ofis açılınca yerelden okundu. |

Modeller ve ışık, bu iş için kurulan ücretsiz Blender 4.5.10 LTS ile üretildi. Dışarıdan model veya doku alınmadı. [Model araçları](../tools/office3d/README.md)

## Faz 10 kabul sonucu

**Geçti, demo verisi ve yerel deneme hedefiyle.** Testler 25 Aralık 2026’da Windows `10.0.26200`, Node `26.13.1` ve Brave üzerinde yapıldı. Bu fazda model isteği ve gerçek dış ileti gönderilmedi.

| Kontrol | Kanıt |
| --- | --- |
| Otomatik testler | `npm test` 117/117, `npm run test:ui` 15/15, `npm run typecheck` ve `npm run build` geçti. |
| Kaçırılan çalışma | İki gün kapalı kalma ve uyanış benzetildi. Yalnızca son çalışma bir kez sıraya girdi, öncekiler **Kaçırıldı** olarak görüldü. Telafi kapalıyken hiçbiri girmedi. |
| Tek iş | Yinelenen kontrol, üç yeniden başlatma ve kayıt sırasında kesinti sonunda her planlanan zaman için tek görev oluştu. |
| Saat hesabı | Saat dilimi, ayın 31’i ve yaz saatine geçiş örnekleri doğru sonuç verdi. |
| Gerçek saatle deneme | Bir dakika sonraya kurulan iş, zamanından 1,7 saniye sonra kendiliğinden ve bir kez çalıştı. |
| Bildirim | Teslim, hata, soru, kota ve onay birer kez bildirildi. Aynı olay yeniden işlendiğinde yeni bildirim oluşmadı. Windows bildiriminde görev metni yok. |
| Tek gönderim | Çift tıklama ve üç eşzamanlı onayda deneme hedefine tek ileti ulaştı. |
| Onaysız gönderim | Onay öncesinde, reddedince, içerik özeti uyuşmayınca, bağlantı kaldırılınca ve proje paylaşımı kapanınca hedefe istek gitmedi. |
| Belirsiz sonuç | Yanıtsız hedef, sunucu hatası, acil durdurma ve yarım kalan gönderim yinelenmedi. Kullanıcı sonucu işaretleyene kadar yenisi açılmadı. |
| Ücretli hedef | İzin listesi dışındaki adresler ve ücretli gönderim seçeneği taşıyan adres reddedildi. |
| Gizli adres | Konu adı veritabanı dosyasında ve API yanıtlarında bulunmadı. Windows şifrelemesi gerçek olarak sınandı. |
| Gerçek mod | Zamanı gelen iş geçerli teyit varken de başlamadı. Kullanıcı başlatınca, yalnızca teyitle çalıştı. |

Erişilebilirlik testi, çalışma geçmişindeki bağlantının ekran okuyucu adında bir uyuşmazlık buldu ve düzeltildi.

## Faz 11 kabul sonucu

**Geçti, demo verisi ve sahte istemcilerle.** Testler 25 Aralık 2026’da Windows `10.0.26200`, Node `26.13.1` ve `26.15.1`, Brave üzerinde yapıldı. Bu fazda model isteği ve gerçek dış ileti gönderilmedi. Koşul bazında sonuçlar, düzeltilen sorunlar ve desteklenen çalışma biçimi [kabul raporundadır](13_Kabul_Raporu.md).

| Kontrol | Kanıt |
| --- | --- |
| Otomatik testler | `npm test` 127/127, `npm run test:ui` 18/18, `npm run typecheck` ve `npm run build` geçti. Aynı tur Node `26.15.1` ile önce temiz bir kopyada, güncellemeden sonra proje klasöründe yinelendi. |
| Çökme | Yük altında 300’den fazla rastgele zorla kapatmada kayıtlar tutarlı kaldı, kesinleşen kayıt kaybolmadı. Çökme durdurma emrinin hemen ardına denk gelince emir korundu. Test bu durumu başta hesaba katmadığı için seyrek olarak zaman aşımına uğruyordu, düzeltildi. |
| Hız | 1.000 görevde görev listesi p95 31–55 ms. Hedef 500 ms. |
| Büyük veri | 1.000 görev ve raporu gerçek motordan geçti. Yedek 2,9 saniye, yeniden açılış 0,1 saniye sürdü. Bellek 223 MB. |
| Derlenmiş uygulama | Ayrı kopyada açıldı. İkinci örnek reddedildi, veri klasörü daraltıldı, zorla kapatmadan sonra biten iş korundu ve yarım iş bekledi. |
| Bağımlılıklar | 163 paketin hiçbirinde bilinen açık yok. |

Denetim yedi sorun buldu ve hepsi düzeltildi. En önemlisi, veri klasöründeki bir junction’ın dışarıdaki dosyaları taşıtabilmesiydi.

## Tasarım yenileme sonucu

**Geçti, demo verisiyle.** 25 Aralık 2026’da proje sahibinin isteğiyle panel baştan tasarlandı ve ofise boşta hareketleri eklendi. Testler Node `26.15.1`, Brave ve AMD Radeon RX 580 üzerinde yapıldı. Model isteği gönderilmedi, dış bağlantı kurulmadı. [Görsel dil](07_Arayuz_ve_3D_Ofis.md#görsel-dil)

| Kontrol | Kanıt |
| --- | --- |
| Otomatik testler | `npm test` 130/130, `npm run test:ui` 20/20, `npm run typecheck` ve `npm run build` geçti. |
| Ofiste hareket | Kahve, sohbet, pano ve kanepe molaları çalışan sahnede izlendi. Mola yerlerine giden bütün yollar otomatik denetlendi, hiçbiri masadan veya duvardan geçmiyor. |
| Molanın sınırı | Üç kez 30 dakikalık benzetimde aynı anda en çok üç ajan uzaktaydı. İş gelen ajan molasını hemen bıraktı, etiketler **Boşta** kaldı. |
| Okunabilirlik | Bütün departman ışıkları en parlak hâldeyken 16 ekrandaki 909 yazı parçası iki temada gerçek piksellerden ölçüldü, WCAG AA sınırının altında kalan yok. |
| Erişilebilirlik | Bütün ekranlar düz renk görünümde, açık ve koyu temada otomatik WCAG denetiminden bulgusuz geçti ve 360 piksel genişlikte taşmadı. |
| Performans | 1920×1080 pencerede 20 karakterle ortanca kare hızı düşük ayarda 67 (60 saniye), yüksek ayarda 67 FPS (22 saniye). |

Bu bilgisayarda Windows’un animasyon ve saydamlık efektleri kapalıdır. Önceki panel Windows’a uyduğu için ofisteki karakterler hareketsiz görünüyordu. Artık seçim panelden yapılır. [K-049](12_Karar_Kayitlari.md)

## Gerçek kullanıma geçiş sonucu

**Geçti.** 25 Aralık 2026’da proje sahibi iki hesapta ek ücret ayarlarının kapalı olduğunu teyit etti ve en çok 8 gerçek isteğe izin verdi. Sekizi de kullanıldı: Claude 4, Codex 4. Uygulama ücret belirtisi görmedi. Hesap ekranındaki harcama bu oturumdan okunamaz, proje sahibi kontrol eder.

| Kontrol | Kanıt |
| --- | --- |
| Tek uzmanlı iş | İş Analisti (Claude) 9,6 saniyede, Maliyet Analisti (Codex) 10,7 saniyede doğru sonuç verdi. |
| Genel Müdür | Codex 12,5 saniyede geçerli, tek adımlı bir plan üretti. İçerik Üreticisi (Claude) istenen iki metni 8,9 saniyede yazdı. |
| Kalite kontrolü | QA Engineer ilk taslağı gerekçesiyle geri çevirdi, Satış Uzmanı yeniden yazdı. İkinci kontrol istek sınırı dolduğu için yapılmadı. Uygulama sınırda durdu, görev iptal edildi. |
| Yarıda kesilme | Deneme betiği uygulamayı planlama sırasında yanlışlıkla kapattı. Görev **Kesildi** olarak açıldı, kendiliğinden yinelenmedi ve panelden devam ettirilince tamamlandı. Kesilen istek de sayıya dahildir. |
| Masaüstü kısayolu | Çift tıklamadan sonra 2,7 saniyede açıldı ve panel Brave’de kendiliğinden geldi. İkinci tıklama yeni kopya başlatmadı. Pencere kapatılınca uygulama 0,1 saniyede, veritabanını düzgün kapatarak durdu. |
| Otomatik testler | `npm test` 134/134, `npm run test:ui` 20/20, tür kontrolü ve derleme geçti. `npm audit` 0 açık buldu. |

Gerçek yanıtlar üç kusuru gösterdi, üçü de düzeltildi. Uzman tek cümlelik işe uzun bir teslim raporu ekliyordu. Ajanlara dosya, komut ve internet erişimleri olmadığı söylenmiyordu. Panel, yanıttaki Markdown işaretlerini ham gösteriyordu. [K-050, K-051 ve K-052](12_Karar_Kayitlari.md)

İlk kendi işinde (tek sayfalık bir site) yalnızca Genel Müdür çalıştı. Listeden ajan olarak seçildiği için plan adımı atlanmıştı. Artık ona verilen her görev planlanıp uzmanlara dağıtılır. Düzeltme sahte yanıtlarla sınandı, gerçek modelle henüz denenmedi. [K-053](12_Karar_Kayitlari.md)

## Teslim, araç ve silme çalışması

**Geçti, sahte yanıtlarla.** 25 Aralık 2026’da proje sahibinin isteğiyle Codex başladı, Codex’in kullanım sınırı dolunca Claude tamamladı. Gerçek model isteği gönderilmedi. `npm test` 142/142, `npm run test:ui` 21/21, tür kontrolü ve derleme geçti, `npm audit` 0 açık buldu.

| Konu | Sonuç |
| --- | --- |
| Kalite kontrolünde kesilme | Frontend Developer’ın siteyi yazdığı görev reddedildi. Kontrol ajanına HTML’nin yalnızca ilk 4.000 karakteri gidiyordu. Artık adımlar arası aktarım ve kontrol tam metinle yapılır, bir milyon karakteri aşan girdi açık bir mesajla durur. |
| ZIP teslimi | Proje sayfasından ve görev ekranından **ZIP indir** ile proje dosyaları ve kabul edilen işler tek dosyada iner. Ajan çıktısında `~~~dosya yol` blokları ayrı dosya olur, yollar ve JSON doğrulanır. |
| Yerel araçlar | Bütün ajanlar JSON biçimlendirebilir ve metin ölçebilir. Test yetkili ajanlar, görev metni üzerinde yalıtılmış JavaScript hesabı yapabilir (bellek, süre ve ağ sınırlı). Dosya, komut ve internet erişimi yine kapalıdır. [K-054](12_Karar_Kayitlari.md) |
| Silme | Görev, proje ve teslim raporu arayüzden silinebilir. Her silme Onaylar ekranında ayrı onay ister. Silinen rapor kendiliğinden yeniden oluşmaz. [K-055](12_Karar_Kayitlari.md) |

Gerçek denemede (tek sayfalık bir site) iki şey görüldü. Adım 3 dakika 16 saniye ile 4 dakika 25 saniye sürdü, 5 dakikalık sınır yakın. İş, kontrol reddi yüzünden 12 dakika 15 saniyede üç denemeden sonra başarısız oldu. Düzeltmeler gerçek modelle henüz denenmedi.

## Ofis ve görüşme güncellemesi

**Geçti, 25 Aralık 2026.** Proje sahibinin istediği altı arayüz değişikliği tamamlandı. [Kullanım](07_Arayuz_ve_3D_Ofis.md) ve [K-056, K-057](12_Karar_Kayitlari.md).

- Ofiste seçim yapılınca ajan ayrıntısı açılır. Gizleme, geri açma, çarpı, dışarı tıklama ve Esc desteklenir. Hareket ayarı kapalıysa geçiş anında olur.
- Yazılım Mimarı, Backend Developer, Security Engineer ve DevOps Engineer sakalsız olarak Blender’da yeniden üretildi. Paneldeki dört portre de yenilendi. Yalnızca bıyığı olan karakterler korundu.
- Kamera açılışta binayı karşıdan gösterir. Döndürme düğmeleri komşu cepheye geçer. Ayrıntı kapalıyken sahne tüm genişliği kullanır. Kamera düğmeleri kaidenin altında kalır.
- Sol kenar çubuğu gizlenebilir ve masaüstündeki seçim hatırlanır. Dar ekranda menü soldan açılır.
- Sağ alttaki hızlı görüşme son seçilen ajanı ve açık projenin görüşme geçmişini kullanır. Görüşme ekranında ajan seçerken hızlı ok tuşlarının aynı seçenekte takılması giderildi.
- Ajan durumları ofiste, listelerde, genel bakışta, görevlerde ve hızlı görüşmede ortak renklerle gösterilir.

Windows’ta tür kontrolü, 143/143 otomatik test, derleme ve Brave’de 23/23 tarayıcı testi geçti. Kısıtlı ortamın engellediği yerel bağlantı ve süreç testleri normal Windows ortamında tekrarlandı. Karşı kenarların eşitliği ve köşelerin dikliği dört cephede, üç çerçeve boyutunda sınandı. Açık ve koyu temalarda erişilebilirlik ve 360 piksel genişlik denetimleri geçti. Gerçek model isteği gönderilmedi. Derlemede yalnızca gerektiğinde yüklenen 3D paketinin boyut uyarısı sürüyor.

Sıradaki adım günlük kullanımda yeni görünümün değerlendirilmesi. Yeni özellik için proje sahibinin yönlendirmesi beklenir.

## Ofis kamerası, görev takibi ve toplu sağlayıcı seçimi

**25 Aralık 2026.** [Kullanım](07_Arayuz_ve_3D_Ofis.md) ve [K-058, K-059, K-060](12_Karar_Kayitlari.md).

- Açılış ve baştan gösterme köşe görünümünü kullanır. Dört köşe ve üç ekran boyutunda dış kaidenin karşılıklı kenarları, iki yanın hizası ve görünür alan sınandı. Ajan seçilince sahnenin ölçüleri korunur.
- Gizleme düğmesi kenar çubuğundadır. Menü geçişi tamamlandıktan sonra WebGL başlar.
- Görev kartlarında arama, ajan ve durum süzgeçleri, canlı izleme ve sonuçlanan işler için silme onayı bulunur. Çalışma ekranı ajanı, adımı, süreyi ve varsa taslağı gösterir. HTML ve CSS yalıtılmış çerçevede görüntülenir. Betikler ve dış kaynaklar kapalıdır.
- Düzenleme yerel önizlemeye yansır. Gönderilen revizyon açık denemeyi durdurur. Geciken yanıtlar yeni sonucu değiştiremez. Kalite kontrolü revizyon talimatını da görür. Kabul edilmiş adımlarda asıl teslim korunur ve yeni görev açılır.
- Ajanlar sayfasından arşiv dışındaki ajanlar tek işlemle Codex veya Claude Code’a geçirilebilir. İzinler ve devam eden denemeler korunur.

Windows’ta tür kontrolü, 147/147 otomatik test ve derleme geçti. Paralel tarayıcı çalıştırmasında bir sekme çöktü, başka bir test süre aşımına uğradı. Brave’de aynı testler sırayla çalıştırıldığında 26/26 geçti (`node --test --test-concurrency=1 "test/ui/*.test.js"`). 1.000 görevli demo projesinde görev ekranı 140 ms’de açıldı. Yalnızca gerektiğinde yüklenen 3D paketi için boyut uyarısı sürüyor. Testler demo ve sahte istemcilerle yapıldı. Gerçek model isteği gönderilmedi.

Sıradaki adım, proje sahibinin başlatacağı ilk gerçek arayüz görevinde kullanılan istemcinin ara çıktı gönderip göndermediğini gözlemlemek. Yalnızca son yanıtı ileten istemcide önizleme teslim sırasında görünür.

## Ofis çevresi

**25 Aralık 2026.** 3D ofisin çevresine ağaçlar, yürüyüş yolları, kiremit çatılı evler, teraslı binalar ve iki sokak eklendi. Akşam renkleri aydınlık tutuldu. Hareket kapalıysa araçlar duruyor. 2D görünüm korunuyor. [K-061](12_Karar_Kayitlari.md)

İlk sade sürümde sabit çevre ve dört araç toplam 9.056 üçgen ve iki çizim çağrısı kullandı. Her iki temada da kamera en alçak açısındayken çevre modelinin ofis içine taşmadığı otomatik olarak sınandı.

Brave ve Radeon RX 580 üzerinde 1920×1080 pencerede, 20 karakterle düşük kalite ölçüldü. Önceki 15 saniyelik ve yeni 60 saniyelik ölçümlerde ortanca 67 FPS, en yavaş %5’lik dilim 66 FPS çıktı. Yeni ölçümde en uzun kare 175 ms sürdü. Düşük ayar için 30 FPS hedefi karşılandı.

## Çevre modelleri ve akşam ışığı

**25 Aralık 2026.** Proje sahibinin gerçekçilik talebiyle önceki sade modellerin yerine ofisle aynı Blender araçlarıyla üretilen binalar, ağaçlar ve araçlar geldi. [K-062](12_Karar_Kayitlari.md) ve [model üretimi](../tools/office3d/README.md#ofis-çevresi).

- Gündüz güneş ışığı ve gölgeler, akşam sokak lambaları, bahçe aydınlatması ve bina girişlerinin ışığı Cycles ile zemine işlendi. Modelin gündüz ve akşam renkleri tek dosyada bulunuyor. Araçlar lamba altından geçerken aydınlanıyor. Far izleri ve araçlar aynı dönüşümü kullanıyor.
- Yeni model ve iki zemin dosyası toplam 2,11 MB. Panel o anki temanın zeminini yükler. Çevre dört araç ve zeminle birlikte 76.994 üçgen içeriyor. Sabit ışıklar tarayıcıda yeniden hesaplanmıyor. İki tema için de en düşük kamera açısında ofisin içi açık kalıyor.
- Koyu tema, Radeon RX 580 üzerinde Brave’de 1920×1080 pencere ve 20 karakterle ölçüldü. Düşük kalitede 60 saniye ve yüksek kalitede 15 saniye boyunca ortanca 67 FPS, en yavaş %5’lik dilim 66 FPS görüldü. En uzun kareler sırasıyla 160 ve 165 ms sürdü. Sonrasında çok geniş görüşlerde çimin uzamasını önlemek için zemin kenarlarının doku eşlemesi düzeltildi.

Son derlemede tür kontrolü, 148/148 otomatik test ve 7/7 ofis tarayıcı testi geçti. Zemin düzeltmesinden sonra koyu temada düşük kaliteyle yapılan 15 saniyelik tekrarda ortanca 67 FPS, en yavaş %5’lik dilim 66 FPS, en uzun kare 170 ms görüldü. Üretim derlemesinde yalnızca gerektiğinde yüklenen 3D paketin boyut uyarısı sürüyor. Sıradaki adım, varsa daha düşük donanımlı bir bilgisayarda aynı performans ölçümünü tekrarlamak.

## Yaşayan ofis, gelişim, ekip, araçlar ve canlı stüdyo

25 Aralık 2026’da proje sahibinin seçtiği beş başlık sırayla uygulandı. K-063, K-064 ve K-065 kararları geçerlidir.

1. **Ofis → Ofis düzeni** üzerinden temaya, sabit bir zamana veya bilgisayarın saatine göre ışık seçilebilir. Yağmur, kar ve sis simülasyondur. Değişken hava on dakikada bir değişir. Yayalar ve bisikletli mevcut sahne döngüsünü kullanır. Katlar aynı mimariyi kullanır. Departmanın katı, çalışanların masaları ve dört noktadaki bahçe mobilyaları değiştirilebilir. Serbest duvar veya masa taşıma yoktur. Düzen her tarayıcı ve mod için ayrıdır. Ajan panelinden takip başlatılabilir. Panolar mevcut projenin teslim sayısını ve çalışan görevleri gösterir.
2. **Ajanlar → ajan profili → Gelişim, mentorluk ve hafıza** bölümünde proje bazlı başarı, kullanıcı revizyonları ve ilk kontrolde kabul oranı görülür. Başarı, tamamlanan adımların tamamlanan ve başarısız olan adımlara oranıdır. Mentor, inceleme istenen işlerde önceliklidir. Onaylı tercihler mevcut hafıza kapsamında uygulanır. Kişisel proje kaydı okuma yetkisi gerektirir. Şirket standardı diğer proje ve ajanlara da iletilebilir. Bu işlem model eğitimi yapmaz.
3. **Toplantılar** bölümünde 2–6 uzmanla sıralı toplantı, beyin fırtınası veya iki kişiyle görüşme yapılır. İlk iki biçimde Genel Müdür özetler. Her konuşmacı ayrı bir görev adımıdır. Gerçek modda her adım abonelik kotasını kullanabilir. Son 20 tur odada, tam çıktılar Görevler’de izlenir. Oylama o tur başlarken kaydedilen kart sırasını kullanır. Kullanıcı kartı karar sütununa taşıyıp göreve çevirebilir. Demo yanıt ve oyları sentetiktir.
4. **Araçlar** bölümünde kayıtlı metin dosyaları sürümlenir, karşılaştırılır ve tekrar taslağa alınır. ZIP geçerli taslağı, Git paketi tüm kayıtlı sürümleri içerir. Proje başına 32 MB ve 250 sürüm sınırı bulunur. Bir sürümde en fazla 60 dosya saklanır. Kullanıcı seçili dosyayı en çok 6500 karakterle yetkili ajana görev olarak gönderebilir. CSV ve sekmeli metinden grafik, XLSX, DOCX, tarayıcı yazdırmasıyla PDF, HTML sunumu ve yerel desenlerden PNG üretimi vardır. Web araması kullanıcının açtığı bağlantıyla yapılır. Kaynak notları elle eklenir. Yerel terminalde liste, oku, say, json ve test komutları vardır. Son ifade metin döndüren JavaScript testleri yalıtılmış QuickJS içinde çalışır.
5. **Görevler → görev → çalışma ekranı** içinde HTML ve CSS önizlemesi, çok dosyalı teslim düzenleme, öğe seçme, sürükleme, renk değiştirme, hedefli revizyon, aygıt genişlikleri ve beş görünüm kontrolü yer alır. Anlık kayıtlar adım açıkken karşılaştırılıp geri alınabilir. Kalıcı kayıt için Araçlara yeni sürüm kaydet seçilir. Önizleme betik ve dış kaynak çalıştırmaz. Önizlemedeki düzenleme ajana ancak kullanıcı revizyonu gönderdiğinde iletilir.

### Doğrulama

- `npm.cmd run typecheck`, `npm.cmd test` (152 test) ve `npm.cmd run build` geçti. Vite, ayrı yüklenen 3D sahne paketinin 500 kB eşiğini geçtiğini bildirdi. Ek paket kurulmadı.
- `node --test --test-concurrency=1 "test/ui/*.test.js"` ile 28 tarayıcı testi geçti. Açık ve koyu tema, dar ekran, profil kaydında notun korunması, pano, görev dönüşümü, görsel revizyon ve sürüm kaydı denetlendi. Geçici demoda sürüklemenin yatayda 30 ve düşeyde 15 piksel CSS kaydırması ürettiği ayrıca doğrulandı.
- Git paketi geçici bir depoda klonlandı. İki sürüm ve `git fsck --strict` doğrulandı. Excel ve Word paket içerikleri sınandı. Microsoft Office uygulamalarında elle açılış ve harici arama denenmedi. Canlı sağlayıcı çalıştırılmadı.
- `node test/ui/fps.js dusuk koyu 60` ile 1920 × 1080 pencerede 20 karakter, 1638 × 796 tuval ve Radeon RX 580 ile ortanca 37 FPS, en uzun kare 160 ms, sıfır tarayıcı hatası ölçüldü. 30 FPS kabul hedefi karşılandı.
- Sonraki adım günlük kullanımda çalışma boyutlarını, kota etkisini ve istenen ek belge biçimlerini değerlendirmektir. Gerçek modda çağrı yapmadan önce mevcut hesap teyidi kuralını koru.

## Genel toplantı, mahalle ve 6–10. başlıklar

26 Aralık 2026’da proje sahibinin verdiği başlıklar doğrultusunda [yönetim ve ofis özellikleri](07_Arayuz_ve_3D_Ofis.md#genel-toplantı) eklendi. K-066–K-069 kararları geçerlidir.

- **Mahalle ve genel toplantı** Dört yöndeki boş parseller mevcut modelin binaları ve ağaçlarıyla genişletildi. Kamera dışında kalan ek örnekler çizilmez. Toplantı düğmesi odanın ekran izdüşümünü izler. 3D görünüm dört oturan ve 26 ayakta katılımcı gösterir. Daha büyük ekiplerde kalan üyeler pencere üzerinden katılır. Hareket azaltılabilir veya atlanabilir. Toplantı geçmişi proje içinde konuşmacı, başlık, soru ve yanıta göre aranabilir.
- **6. CEO paneli** Görev sayıları, departmana göre iş dağılımı, 7/14/30 günlük eğilim, karar bekleyen işler, sağlayıcı kullanım özeti ve indirilebilir yönetim raporu eklendi.
- **7. Sürüm yönetimi** İki stüdyo kaydı karşılaştırılabilir. Tek dosya veya tüm sürüm onayla yeni kayıt olarak alınır. Eşzamanlı bir kayıt daha yeni sürüm oluşturduysa eski istek reddedilir. Kullanıcının harici Git çalışma dizini değişmez.
- **8. İnternet araştırması** Türkçe ve İngilizce Vikipedi ile Crossref için yalnızca kullanıcının sorgusunu alan sabit adresler kullanılır. Yönlendirme kapalı, yanıt sınırı 350 KB, zaman aşımı 20 saniyedir. Araştırma kaydı gizli proje hafızasına alınabilir. Uzman incelemesi için seçili veri ayrıca kullanıcı tarafından gönderilir. Demo ağı kullanmaz.
- **9. Yeni uzmanlar** Ürün Yöneticisi, Veri Analisti, Araştırma Editörü, Mobil Uygulama Uzmanı, Makine Öğrenmesi Mühendisi, Oyun Tasarımcısı, 3D Teknik Sanatçı ve Dönüşüm Uzmanı katalogdan seçilebilir. Mevcut kadro ve sağlayıcı ayarları otomatik değiştirilmez.
- **10. Ofis dünyası** Manzara kısayolları, ekip toplanma sayacı, proje seviyeleri ve dört rozet eklendi. Oyun göstergeleri sağlayıcı çalıştırmaz.

### 26 Aralık doğrulaması

- Windows kurulumunda `npm.cmd ci --ignore-scripts`, tip kontrolü, 155 otomatik test ve üretim derlemesi geçti. Vite ayrı yüklenen 3D paketinin boyut uyarısını sürdürüyor.
- Boş demo projesinde 20/20 katılımcı odaya yürüdü. Konuşma turu, Genel Müdür özeti, arama ve proje ayrımı doğrulandı. Gerçek Claude Code ve Codex çalıştırılmadı.
- Araştırma işlevleri proje verisi olmadan `Jupiter` sorgusuyla doğrulandı. Türkçe ve İngilizce Vikipedi sekizer, Crossref yedi geçerli sonuç verdi. İlk Crossref bağlantısı zaman aşımına uğradı. Süre sınırı artırıldıktan sonra deneme geçti.
- Koyu temada 20 karakter, düşük kalite ve 1920 × 1080 pencerede 60 saniye boyunca 4002 kare çizildi. Radeon RX 580 üzerinde ortanca 67 FPS, en uzun kare 180 ms ve sıfır tarayıcı hatası ölçüldü.

- Tarayıcıda 30 testin tamamı geçti. Toplantı geçmişi, uzman ekleme, araştırma defteri, dosya ve sürüm geri alma ile yeni sayfaların erişilebilirliği de sınandı.

## 26 Aralık 2026 · Model ayarları, mahalle ve toplantı dönüşü

- Ajanlar sayfasında sağlayıcıya veya arşiv dışındaki tüm ekibe toplu model ve efor atanabilir. Ajan profilinden bireysel seçim yapılır. Ajan sürümü ve gerçek deneme kaydı seçimi saklar. Eski sürümler ilk davranışı korur. Model seçenekleri [Codex](https://developers.openai.com/codex/models/) ve [Claude Code](https://code.claude.com/docs/en/model-config) belgeleriyle, komut seçenekleri kurulu istemcilerin yardım çıktısıyla kontrol edildi.
- Blender’da pedal klibi, bina girişleri, araç detayları ve yaprak ışığı yenilendi. Ofisin karakterleriyle aynı iskeleti kullanan üç yaya ve bisikletli, sokak mobilyaları, çiçeklikler ve temas gölgeleri eklendi. Açık ve koyu görünümler tarayıcıda kontrol edildi. Görüş dışındaki karakterler animasyon hesaplamasına girmez.
- Toplantı bitişinde masa yerleşimi tamamlanana kadar diğer oda hedefleri ve molalar bekler. Enter ve Shift + Enter gönderme ve satır açma işlevlerini paylaşır. Dosya ve talimat düzenleme alanları korunur.
- Windows üzerinde bağımlılık kurulumu, tip kontrolü, 156 otomatik test ve üretim derlemesi geçti. Eski şema örnekleri doğrudan kendi tablolarından hazırlanıyor. Model seçimi sahte bağdaştırıcıyla istemci parametrelerine kadar sınandı. Gerçek model çağrısı yapılmadı. Vite ayrı yüklenen 3D paket için boyut uyarısı veriyor.

- Tarayıcıdaki 31 testin tamamı geçti. Toplu ayardan sonra bir ajanın farklı modelle kaydedilmesi ve sayfa yenilendiğinde korunması, sohbet ve toplantı kısayolları, toplantı bitince 20 kişinin de kendi masasına oturması doğrulandı.
- Radeon RX 580, koyu tema, düşük kalite, 20 çalışan ve 1920 × 1080 pencerede 60 saniyede 3.922 kare çizildi. Ortanca 67 FPS, en yavaş yüzde beşte 66 FPS, en uzun tek kare 250 ms ve sıfır tarayıcı hatası ölçüldü. Ölçüm sırasında diğer tarayıcı testleri de çalışıyordu.

Sıradaki adım, gerçek kullanımda seçilen modellerin hesapta kullanılabilirliğini mevcut ücret ve kota teyidinden sonra doğrulamak.

## 26 Aralık 2026 · Arayüz temaları

Proje sahibinin isteğiyle **Ayarlar > Görünüm** bölümüne **Tema** seçimi eklendi. Mevcut Cam ofis varsayılan kaldı. Gazete, Terminal, Afiş, Plan ve Kil yeni tasarımlardır. Eski Windows / Açık / Koyu seçimi **Renk modu** adını aldı ve her temada çalışır. [Tema tablosu](07_Arayuz_ve_3D_Ofis.md#temalar) ve [K-073](12_Karar_Kayitlari.md).

- Tür kontrolü, 156/156 otomatik test, derleme ve Brave’de 33/33 tarayıcı testi geçti. Gerçek model çağrısı yapılmadı.
- Yeni iki test her temayı Ayarlar’dan seçer, sayfa yenilenince korunduğunu ve renk moduna uyduğunu doğrular. Beş yeni temanın beş ekranı açık ve koyu modda otomatik WCAG denetiminden geçti, 360 pikselde taşmadı.
- Yazı kontrastı altı tema, iki mod ve 11 ekranda gerçek piksellerden ölçüldü (yaklaşık 8.100 ölçüm). Sınırın altında görünen değerler incelendi. Plan’daki sayaçlarda ölçüm alanı rozetten taşıyordu, incelenen etiketler sabit düğme veya çubuğun altında kalıyordu.
- Tarayıcı test dosyalarının tamamı aynı anda çalışınca 3D ofis testi bir kez zaman aşımına uğradı, tek başına iki kez geçti. `test:ui` artık en çok üç dosyayı birlikte çalıştırır.
- Dört yazı tipi paketi eklendi. Tümü OFL lisanslı, ücretsiz ve yereldir.

## 26 Aralık 2026 · Uzman ajanlar, promptlar ve MCP araçları

Proje sahibinin isteğiyle beş konu ele alındı. Kararlar [K-074 – K-077](12_Karar_Kayitlari.md).

- **Görüşme odası** artık boş açılır. Hesap teyidi bekleyen bir toplantı turu ekibi odada gösteriyordu.
- **28 rolün** (20 kurulu, 8 katalog) uzmanlık talimatı yazıldı. Geçiş, gerçek veritabanının geçici kopyasında denendi: 20 ajan yeni talimatı aldı, bütünlük denetimi geçti, bekleyen adımlar yeni sürüme taşındı. Kopya silindi.
- **Promptlar** Ajanlar ekranından okunur, rol talimatı değiştirilir ve varsayılana döndürülür.
- **MCP araçları** ajana panelden verilir. Tasarım ekibine ücretsiz görsel üretimi hazır gelir. Higgsfield ücretli abonelik istediği için kilitli görünür. [Maliyet tablosu](08_Maliyet_ve_Kota.md#bağlı-araçların-maliyeti)
- Tür kontrolü, derleme, 174/174 otomatik test ve Brave’de 35/35 tarayıcı testi geçti. `npm audit` sıfır açık buldu.
- Dört hazır sunucunun araç listesi uygulamanın istemcisiyle hesapsız okundu. Görsel sunucusu nötr bir istemle yaklaşık 7 saniyede WebP üretti. Diğerlerinin araçları çağrılmadı.
- Gerçek modele istek gönderilmedi. Claude Code veya Codex’in bağlı aracı gerçek görevde istemesi henüz denenmedi.

## 26 Aralık 2026 · Derin promptlar ve araç bağlantıları

Proje sahibi promptların yeterliliğini ve ajanların araçlarını sordu. Kararlar [K-078 – K-081](12_Karar_Kayitlari.md), araç eşlemesi [ajan belgesinde](03_Ajan_Organizasyonu.md#hangi-ajan-hangi-aracı-kullanır).

- **Promptlar** yetersiz bulundu: ölçüt, örnek, işin boyutu ve araç seçimi yoktu, kalite kontrol tek cümleydi. 28 rol yeniden yazıldı, ortak kurallar, planlama ve kalite kontrol güçlendirildi. Etkisi gerçek modelle ölçülmedi.
- **Blender** bu bilgisayarda çalışıyor. Masa ve lamba sahnesi üç ışıkta kuruldu, PNG, GLB ve .blend dosyaları incelendi. Taslak 17-22 saniye, son görüntü 46 saniye sürdü.
- **Hesapsız araçlar** (web araması, şema, görsel, Context7, Microsoft Learn, DeepWiki) uygun ajanlara hazır gelir. Hepsi genel sorgularla denendi.
- **Hesapla giriş** eklendi. Canva, Notion, Miro ve Linear gerçek giriş sayfasına kadar denendi. Akışın tamamı sahte sunucuyla sınandı.
- **Kapalı kalanlar** Figma, Gamma ve Higgsfield. Nedenleri [maliyet tablosunda](08_Maliyet_ve_Kota.md#bağlı-araçların-maliyeti).
- Veritabanı geçişi gerçek kaydın geçici kopyasında denendi: 20 ajan yeni talimatı aldı, proje sahibinin eklediği ajan korundu, bütünlük denetimi geçti. Kopya silindi.
- Tür kontrolü, derleme, 186/186 otomatik test ve Brave’de 37/37 tarayıcı testi geçti. `npm audit` sıfır açık buldu.
- Gerçek modele istek gönderilmedi.

## 26 Aralık 2026 · Sağlayıcı önerisi

Ajan kartlarında önerilen sağlayıcı ve nedeni görünür. İki toplu geçiş düğmesi **Tümünü geçir** menüsünde birleşti: Önerilen, Codex, Claude Code. Karar [K-082](12_Karar_Kayitlari.md), dayanağı [ajan belgesinde](03_Ajan_Organizasyonu.md#sağlayıcı-önerisi). Öneriler bu ofiste ölçülmedi. 187/187 otomatik test ve 37/37 tarayıcı testi geçti.

## 26 Aralık 2026 · Toplantı sohbeti ve koordinasyon ölçümü

- Ofis toplantısı [sohbet oldu](07_Arayuz_ve_3D_Ofis.md#genel-toplantı). Soruyu konunun sahibi yanıtlar, en çok iki ilgili kişi ekler, muhatap bir kişiye söz verebilir (K-083). Gerçek modelle denenmedi.
- Gerçek kayıtlardan [kullanım ölçüldü](08_Maliyet_ve_Kota.md#ölçülen-kullanım). İşi ajanlara bölmek toplam kullanımı artırır.
- Koordinasyonun işleyişi sahte yanıtlarla ölçüldü. Dört uzmanlı planda son adım öncekilerin tamamını gördü. Sağlayıcı başına bir iş yürüdüğü için aynı anda en çok iki ajan çalışır.

| Plan | İstek | Süre (istek süresi cinsinden) |
| --- | --- | --- |
| Tek uzman | 2 | 2,1 |
| Dört uzman, sırayla | 5 | 5,3 |
| Dört uzman, ikisi yan yana | 5 | 4,3 |
| Dört uzman, üç adımı kontrollü | 8 | 7,4 |

- Bulunan açık: yan yana çalışan iki adım birbirinin görevini görmez. Yalnızca ortak isteği ve bağlı oldukları adımların çıktısını görürler. Düzeltilmedi, proje sahibinin kararını bekliyor.
- Kontroller: 191 birim testi, 37 tarayıcı testi, tür denetimi ve derleme geçti. Bağımlılıklarda bilinen açık yok.
- Gerçek modelle birden çok uzmanın birlikte yaptığı iş hâlâ yok. Kalite farkı ölçülmedi.
- Eski sürümde başlatılıp bekleyen toplantı turu, hesap teyit edilince kaldığı yerden sürer ve kota harcar. İstenmiyorsa teyitten önce iptal edilmelidir.

## 26 Aralık 2026 · Kullanım limitleri

- Codex limitleri eski görünüyordu, çünkü ekran yalnızca düğmeye basılınca okuyordu. Limitler artık kendiliğinden okunur.
- Claude Code limitleri eklendi (K-084). Derlenmiş ekran gerçek hesaplarla, model isteği göndermeden denendi.
- Claude çalışması sırasında gelen limit olayı kayıtlı yüzdeleri siliyordu, düzeltildi.

## 26 Aralık 2026 · Paylaşıma hazırlık

Projeyi indiren kişinin kendi hesabıyla çalışması için eksikler tamamlandı (K-085). Proje sahibinin onayıyla özel GitHub deposuna gönderildi.

- Belgelerden ve koddan kişisel ad, klasör yolu, plan adı, kota yüzdeleri ve kişisel iş adları çıkarıldı. `npm.cmd run share:check` kalan izi arar, otomatik test genel kalıpları her çalıştırmada denetler.
- Eski commit kayıtlarında yazar adı ve e-postası duruyor. Geçmiş değiştirilmedi. Paylaşım, bu geçmişi içermeyen yerel `yayin` dalından ve kişisel olmayan bir yazar adresiyle yapılır. Yerel `main` ve faz dalları gönderilmez. `npm.cmd run share:check -- <dal>` o dalı geçmişiyle denetler.
- `kur.cmd` ortamı denetler, kurar ve derler. Yalnızca paylaşılacak dosyalarla, adında boşluk ve Türkçe harf olan ayrı bir klasörde denendi: kurulum 27 saniye sürdü, demo açıldı.
- Resmî istemci artık VS Code dışında Cursor, resmî Claude Code kurulumu, npm ve PATH’te de aranır. npm paketlerindeki iki dosyanın imzası geçerli bulundu. Bu yollarla gerçek istek denenmedi.
- Panel “kurulu değil” ve “giriş yapılmamış” durumlarını ayırır, adımları gösterir ve ekibi tek hizmete geçirebilir. Giriş yapılmamış durum iki gerçek istemciyle, boş geçici profille ve model isteği göndermeden denendi.
- Proje henüz başka bir bilgisayarda veya başka bir kişinin hesabıyla denenmedi. Lisans seçilmedi.
- Tür kontrolü, derleme, 198 birim testi ve 39 tarayıcı testi geçti.

## 26 Aralık 2026 · Tek tıkla kurulum

İndiren kişinin elle yaptığı adımlar `kur.cmd` içine alındı (K-086). Geriye hesap girişi ve ücret teyidi kaldı.

- Node.js’in, VS Code’un ve istemcilerin bulunmadığı bir ortam canlandırıldı. Kurulum 48 saniye sürdü ve demo, indirilen Node.js ile açıldı.
- Claude Code `2.1.358` ve Codex `0.180.0` resmî npm paketlerinden 44 saniyede kuruldu, imzaları doğrulandı ve uygulama ikisini de tanıdı. Codex’in seçenekleri VS Code eklentisindeki sürümle aynı çıktı.
- `hesap-bagla.cmd` girişi sonradan yapar, `demo.cmd` demoyu açar. Panelin yardım metinleri bunlara yönlendirir.
- Tür kontrolü, derleme, 198 birim testi ve 39 tarayıcı testi geçti. Gerçek modele istek gönderilmedi.
- Denenmeyenler: resmî giriş sayfasının bu betikten açılıp tamamlanması ve başka bir bilgisayarda kurulum.
## 26 Aralık 2026 · Ajan ayarlarının depoya aktarılması

- Kullanılan veritabanının geçici kopyası temiz kurulumla karşılaştırıldı. 20 rolün talimatı, sağlayıcısı, modeli, eforu ve yetkisi aynıydı. Fark, eklenen 3D Teknik Sanatçı ve beş ajandaki Canva araçlarıydı.
- 3D Teknik Sanatçı, Blender aracıyla birlikte yeni gerçek kurulumlara eklendi. Var olan veritabanları ve demo değişmez. Canva araçları hesap bağlanınca aynı beş ajana verilir.
- Veritabanı, görevler ve Canva hesap izni depoya konmadı. Panelde bundan sonra yapılan değişiklikler de kendiliğinden depoya geçmez.
- Birim testlerinin 199’u ve tarayıcı testlerinin 39’u geçti. Gerçek model isteği gönderilmedi.

## Açık engeller

| Engel | Etki ve çözüm koşulu |
| --- | --- |
| Codex kapsam dışı okuma | Codex’e dosya veya komut erişimi açılmaz. Okumayı da sınırlayan bir izin profili veya başka bir yalıtım testten geçmelidir. |
| Klasör izinleri | Uygulama yalnızca `.ai-office` klasörünün izinlerini daraltır. Proje klasörü bulunduğu yerin izinlerini devralır ve başka yerel hesaplara açık olabilir. |
| Claude yalıtımı | Claude Code’un yerel Windows’ta Bash yalıtımı yok ve WSL kurulu değil. Claude araçsız kalır. |
| Otomatik ücret doğrulaması | İki istemci de otomatik yükleme ayarını bildirmiyor. Teyit bir saat geçerlidir. Uygulama hatalı bir teyidi istekten önce fark edemez. Gözetimsiz ve zamanlanmış gerçek çalışma kapalı kalır. |
| Yanıtın doğruluğu | Gerçek denemede İçerik Üreticisi istekte olmayan ürünler ekledi. Ajanlar bağlı araçları dışında internete ve dosyalara bakamaz, bilgileri güncel olmayabilir. Dışarı verilecek metni proje sahibi okumalıdır. |
| Claude olay alanları | Ek kullanım alanlarının bir bölümü resmî belgelerde açıklanmıyor. Yalnızca durdurmak için kullanılıyorlar ve istemci güncellemesiyle değişebilirler. |
| Claude kotası | Yüzdeler istemcinin belgelenmemiş bir sorgusuyla okunuyor, güncelleme bunu bozabilir. Kota yüzünden bekleyen işi yine proje sahibi devam ettirir. |
| Dosya değişikliği uygulama | Kilitler proje köküne göreli yollarla çalışır, ancak ajanlar henüz dosya yazmaz. Geçici Git dalı, çalışma ağacı ve sonucu uygulama adımı, dosya erişimi açılmadan önce eklenmelidir. |
| Artık torun süreçler | Çökmeden sonra istemcinin kendisi süreç kimliği ve başlangıç saatiyle denetlenir. İstemci kapanmış, onun başlattığı bir süreç kalmışsa bu algılanamaz. Araçsız profilde beklenmez, komut erişimi açılmadan önce çözülmelidir. |
| Adım süresi | Bir adım en çok 5 dakika çalışır. Tek sayfalık gerçek bir site 3 dakika 39 saniye sürdü. Daha büyük bir sayfa süre sınırına takılabilir, işin bölünmesi gerekir. |
| Gerçek plan kapsamı | Gerçek modelle yalnızca bir plan üretildi ve tek adımlıydı. Birden çok uzmanlı gerçek plan henüz görülmedi, demoda ve sahte yanıtlarla sınandı. |
| Kalıcı silme | Arşivdeki belgeler ve eski yedekler onayla silinebilir. Sonuçlanan görevler ve teslim raporları da ayrı onayla silinebilir. Önceki yedekler bu silme işleminden etkilenmez. Yedek alınırken uygulama kısa süre bekler, 1.000 görevde 2,9 saniye ölçüldü. |
| Elektrik kesintisi | Yalnızca sürecin zorla kapatılması denendi. Ani güç kaybı veya dolu disk denenmedi. |
| Yedeklerin yeri | Yedekler aynı diskte ve şifresiz tutulur. Disk arızasına karşı `.ai-office` klasörünün başka bir yere kopyalanması gerekir. |
| Arama sınırı | Sözcük başı eşleşir. Ünsüz değişimi olan ekler (`kitap`, `kitabı`) ayrı aranmalıdır. |
| Hafıza önerileri | Kayıtları şimdilik yalnızca kullanıcı ekler. Ajanlar ders veya karar öneremez. Dosyalar yalnızca metin olabilir. |
| Yetki genişletme | Yeni eklenen ajan yetkisiz başlar. Yetki onayla genişletilebilir, ancak ajanlar araçsız çalıştığı için bu dosya veya komut erişimi açmaz. |
| Yerel oturum | Giriş bağlantısı AI Office penceresinde yazar, kısayolla açılışta tarayıcıya komut satırından verilir ve bir kez çalışır. Aynı Windows hesabında çalışan kötü amaçlı bir program terminali veya tarayıcı profilini okuyabilir, oturum buna karşı koruma sağlamaz. |
| Tarayıcı kapsamı | Panel ve 3D ofis testleri yalnızca Brave ile yapıldı, çünkü Edge ve Chrome bu bilgisayarda bulunamadı. Ekran okuyucuyla elle deneme yapılmadı. |
| 3D performans kapsamı | Kare hızı yalnızca bu bilgisayarda, başsız Brave ile ölçüldü. Zayıf veya tümleşik ekran kartında denenmedi. Yavaş kalırsa düşük kalite veya 2D seçilir. |
| Ofis yerleşimi | Işık önceden hesaplandığı için eşyaların yeri panelden değiştirilemez. Ofiste 29 masa var, daha fazla etkin ajan yalnızca listede ve 2D görünümde bulunur. |
| Zamanlamanın sınırı | İşler yalnızca AI Office açıkken çalışır. Uygulama bilgisayarı uyandırmaz ve Windows ile kendiliğinden açılmaz. Bilgisayar gerçekten uyutularak denenmedi, uyku saat atlatılarak benzetildi. |
| Windows bildirimi | Yalnızca panel tarayıcıda açıkken gösterilir. Testte bildirim yerine sahtesi kullanıldı, gerçek Windows bildirimi gözle denenmedi. |
| Gerçek dış gönderim | ntfy ve Telegram’a hiç ileti gönderilmedi. İstek biçimleri resmî belgelere göre yazıldı ve ağa çıkmadan sınandı. İlk gönderimi proje sahibi kendi bağlantısıyla, onay vererek dener. |
| Otomatik telefon bildirimi | Harici ileti işleme özgü onay istediği için yok. Teslim bildirimi yalnızca panelde görünür. |
| Panelde olmayanlar | Projeye kaynak klasörü bağlama, dosya erişimi açılmadığı için yok. |
| İstemci sürümü | İstemciler VS Code ile kendiliğinden güncellenir ve Codex alfa sürümüdür. npm’de Codex `0.180.0`, Claude Code kararlı `2.1.352` görünüyor. Sabit sürüm için ayrı kurulum kararı gerekir. |
| Plan adları | İstemci, resmî sayfalarda açıklanmayan bir plan adı bildirebilir. Kullanıcı planı teyit eder. Sonra değişirse denetim başlatmayı engeller. |
| Ücretsiz MCP sunucuları | Üçüncü tarafların herkese açık hizmetleridir. Günlük sınırları dolabilir, kapanabilir veya değişebilirler. Gönderilen istem sunucu sahibine ulaşır, gizli bilgi yazılmamalıdır. |
| Hesapla bağlanan araçlar | Canva, Notion, Miro ve Linear’da izin verildikten sonraki adım gerçek hesapla denenmedi. İlk girişi proje sahibi yapar. Canva izin sayfası geniş yetki ister. |
| MCP kapsamı | Bilgisayarda program başlatan (stdio) sunucular bağlanamaz. Blender bunun yerine uygulamanın kendi aracıyla çalışır. |
| Görüntüyü değerlendirme | Ajanlar ürettikleri görseli, 3D görüntüyü veya web sayfasını göremez. Ölçüyü ve kodu denetler, görünüşü proje sahibi değerlendirir. |
| Prompt kalitesi | Yeni promptlar yapı olarak sınandı. Gerçek yanıtların iyileştiği, aynı işin eski ve yeni talimatla karşılaştırılmasıyla görülebilir. Bu, proje sahibinin teyidiyle istek harcar. |

## Açık kararlar

| Zaman | Karar |
| --- | --- |
| İstemci güncellemesi sorun çıkarırsa | VS Code içindeki istemcilerle devam etmek veya sürümü sabit resmî istemcileri ayrıca kurmak. |
| Dosya/komut erişimi gerektiğinde | Windows'ta araçsız Claude ile ilerlemek veya proje sahibinin onayıyla WSL2 yalıtımını sınamak. |
| İsteğe bağlı | Proje sahibi ntfy veya Telegram bağlantısı ekleyip eklemeyeceğine karar verecek. Bağlantı olmadan diğer her şey çalışır. |

## Yeni oturuma devir

Önce bu belgeyi ve [karar kayıtlarını](12_Karar_Kayitlari.md) oku. Yol haritasındaki fazlar, tasarım yenileme ve gerçek kullanıma geçiş tamamlandı. Zorunlu bir sonraki iş yok, proje sahibi uygulamayı [günlük kullanabilir](13_Kabul_Raporu.md#günlük-gerçek-kullanım). Yeni özellik için önce kapsam ve onay gerekir. Güncel hesap teyidi olmadan gerçek istek gönderme. Bağdaştırıcılar `src/server/providers`, ajan yönetimi ve depolama `src/server/office`, görev motoru `src/server/tasks`, proje, hafıza, arama, dosya ve yedek `src/server/projects`, kota ve ücret kapısı `src/server/quota`, onay merkezi `src/server/approvals`, zamanlama ve bildirim `src/server/schedule`, dış gönderim `src/server/outbound`, MCP istemcisi ve bağlantıları `src/server/mcp`, Blender aracı `src/server/local`, panel `src/web`, panelin stilleri `src/web/style`, 3D ofis `src/web/office3d`, model üretimi `tools/office3d`, masaüstü kısayolu `tools/shortcut` klasöründedir. Tarayıcı testleri `test/ui` altındadır ve derlemeden sonra çalışır. Hepsini `src/server/workspace.ts` birleştirir. Proje verisine giden bütün API yolları proje kimliği taşır. Faz 03 `faz-03-saglayici-baglantisi` dalında kayıtlıdır. Faz 04 `faz-04-ajan-altyapisi` dalında kayıtlıdır. Faz 05 `faz-05-gorev-dagitimi` dalında kayıtlıdır. Faz 06 `faz-06-hafiza-ve-projeler` dalında kayıtlıdır. Faz 07 `faz-07-kota-ve-maliyet` dalında kayıtlıdır. Faz 08 `faz-08-yonetim-paneli` dalında kayıtlıdır. Faz 09 `faz-09-3d-ofis` dalında kayıtlıdır. Faz 10 `faz-10-entegrasyonlar` dalında kayıtlıdır. Faz 11 `faz-11-kabul` dalında kayıtlıdır. Bütün fazlar 25 Aralık 2026’da proje sahibinin onayıyla yerel `main` dalında birleştirildi. Durumu değişen her karar ve kabul sonucu burada tarihli olarak kaydedilir.
