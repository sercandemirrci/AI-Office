# 06 Güvenlik

## Yerel erişim ve veri aktarımı

- Sunucu yalnızca `127.0.0.1` adresini dinler. Üretim paneli ve API aynı kaynaktan sunulur. İzinli `Host` ve `Origin` denetlenir. CORS varsayılan olarak kapalıdır. Başlangıçta üretilen tek kullanımlık yerel oturum bağlantısı, tarayıcıda `HttpOnly` ve `SameSite=Strict` oturumuna çevrilir. Durum değiştiren isteklerde CSRF koruması uygulanır. Bu bilgisayarın başka bir portundaki sayfa da yabancı sayılır, tarayıcının bildirdiği kaynak panelin kendisi değilse API isteği reddedilir. Oturum kimlikleri gerçek ve demo modlarında farklıdır.
- Uygulama sırrı, sağlayıcı kimlik bilgisi ve görev verisini loglara dökmez. CLI’nin yönettiği giriş yerel kimlik deposunda kalır. AI Office yalnızca doğrulanmış giriş türü, plan durumu ve güvenli tanılama özeti kaydeder. [Codex kimlik bilgisi deposu](https://learn.chatgpt.com/docs/auth#credential-storage), [Claude Code kimlik doğrulaması](https://code.claude.com/docs/en/authentication)
- Model girdisine yalnızca gerekli, izinli ve maskelenmiş veriler girer. Kullanıcı projenin sağlayıcıya gönderilmesini kapatabilir. Böyle bir proje yerel kayıt ve demo özelliklerinden yararlanabilir. Gerçek kullanım öncesi sağlayıcının veri denetimi ve saklama ayarları hesapta incelenir. [Codex veri kullanımı](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan), [Claude Code uyumluluk ve veri belgeleri](https://code.claude.com/docs/en/legal-and-compliance)
- Görev, hafıza ve CLI olaylarından gelen metin tarayıcıda güvenli biçimde gösterilir. Ham HTML çalıştırılmaz. Dosya indirme, arama ve olay akışı isteklerinde proje yetkisi yeniden doğrulanır.

## Dosya ve komut yalıtımı

İlk çalıştırma araçsızdır. AI Office yalnızca belirli resmî çalıştırılabilir dosyaları, sabit argüman listesi ve temiz ortamla başlatır. Kullanıcı metni giriş akışından aktarılır. Model çıktısının komut metni olarak değerlendirilmesi engellenir. Otomatik aracın girdileri şema, yol ve işlem bazında doğrulanır. İki istemcinin olayları gelirken denetlenir. Araçsız profilde ilk araç olayı süreci durdurur ve sağlayıcıyı yeni hesap teyidine kadar kilitler. Eklentiler, MCP bağlantıları, hook’lar, diğer hesap ve özel uç nokta ayarları ilk profilde kapalı veya denetlenen yapılandırmaya alınır.

- İzinli kök ve gerçek hedef yol doğrulanır. Windows büyük/küçük harf farkları, alternatif yol yazımları, UNC yolları, aygıt adları ve alternatif veri akışları dikkate alınır. Sembolik bağ ve junction geçişleri kapatılır veya hedef ve işletim sistemi izinleriyle denetlenir. Yol işlem anında yeniden kontrol edilir. Uygulamanın kendi veri klasöründe bağlantılar hiç izlenmez.
- `.ai-office` klasörü açılışta yalnızca kullanıcının Windows hesabına, sisteme ve yöneticilere açılır. Üst klasörün geniş izinleri devralınmaz. İzin daraltılamazsa terminalde uyarı görünür. Klasörün kendisi başka yere giden bir bağlantıysa hedefin izinleri değiştirilmez.
- Yazma alanı görev kopyası ve çıktı dizinidir. Diğer projelerin yolu, ev dizini, kimlik bilgisi dosyaları, yedekler ve sistem konumları araç süreçlerine verilmez. Uygulamanın dosya yetkisi ile model aracının yetkisi ayrılır.
- Codex için Windows’ta etkin yalıtım türü çalışma anında doğrulanır. Gerçek dosya ve komut erişimi yalnızca kapsam dışı okuma, yazma ve ağ testlerini geçen profilde açılır. Claude Code’un Bash yalıtımı yerel Windows’ta mevcut değildir. Windows üzerinde WSL2 veya doğrulanmış bir işletim sistemi yalıtımı daha sonra değerlendirilir. WSL2 kullanılırsa bağlı Windows diskleri ve WSL birlikte çalışabilirlik ayarları da test edilir. Yalıtım kanıtlanana kadar Claude’un otomatik işleri araçsız kalır, izinli dosya ayıklamasını uygulama yapar. [Codex Windows yalıtımı](https://learn.chatgpt.com/docs/windows/windows-sandbox), [Claude Code Windows kurulumu](https://code.claude.com/docs/en/setup#set-up-on-windows)
- Süreç ağacı ve zaman sınırı uygulamaya aittir. Kapatma sırasında çalışma çıkışı doğrulanır. Zaman sınırını aşan veya kapanışı belirsiz süreç yeni görev başlatılmasını engeller.

## Kullanıcı onayı

Kalıcı silme, canlıya yayın, harici mesaj, veri aktarımı ve kritik değişiklikte uygulama önce taslağı gösterir. Kritik değişiklikler güvenlik politikası, kimlik erişimi, ana dala uygulama ve geri döndürülmesi güç veri işlemlerini kapsar. Ücretli işlemler onay gerektirir ve 0 TL çalışma profilinde yürütme yolu kapalıdır. [Maliyet politikası](08_Maliyet_ve_Kota.md)

Onay kaydı proje, görev, deneme, işlem türü, hedef, değişiklik sürümü ve son geçerlilik zamanına bağlanır. İşlem öncesinde hedef ve sürüm doğrulanır. İçerik değiştiğinde, kullanıcı reddettiğinde, uygulama durdurulduğunda veya süre dolduğunda onay geçersizleşir. Aynı onay tek bir mantıksal işlem için kullanılabilir. Dış sistemde sonucun belirsiz kaldığı durumda tekrar gönderim uzlaştırmadan sonra değerlendirilebilir.

### Dış gönderim

- Hedef yalnızca izin listesinden seçilir: `ntfy.sh`, Telegram Bot API veya bu bilgisayardaki `127.0.0.1` adresi. İlk ikisinin olağan gönderimi ücretsizdir. Başka adres ücretli olabileceği için kabul edilmez ve yönlendirme izlenmez. [ntfy](https://docs.ntfy.sh/publish/), [Telegram](https://core.telegram.org/bots/faq)
- Hiçbir ileti kendiliğinden gönderilmez. Onay ekranı hedefi, metnin tamamını ve geri alınıp alınamayacağını gösterir. Metin, bağlantı veya proje izni değişirse onay düşer.
- Gönderim kaydı istekten önce yazılır. Yanıt gelmezse veya uygulama kapanırsa sonuç **belirsiz** kalır, istek yinelenmez. Kullanıcı ulaşıp ulaşmadığını işaretleyene kadar aynı görev aynı hedefe yeniden gönderilemez.
- Sağlayıcı paylaşımı kapalı projeden ve acil durdurma sürerken gönderim yapılmaz. Demo yalnızca bu bilgisayardaki adresi kullanabilir.
- Konu adı ve bot anahtarı Windows hesabına bağlı şifrelemeyle (DPAPI) saklanır. Panel, kayıtlar ve yedekler açık değeri içermez. Yedek başka bir hesapta açılırsa bağlantı yeniden eklenir.

### Bağlı araçlar (MCP)

- MCP istemcisi AI Office’in kendisidir. Claude Code ve Codex araçsız başlatılır, araç olayı görülürse yine durdurulur. Model yalnızca araç adı ve girdi önerir.
- Uygulama aracın o ajana verildiğini, girdinin araç şemasına uyduğunu ve adımdaki altı çağrı sınırını denetler. Varsayılan seçimde her çağrı **Onaylar** ekranına gider. Onay, sunucuyu ve gönderilecek girdinin tamamını gösterir. Reddedilen çağrı gönderilmez, ajan işi araçsız bitirir.
- **Sormadan kullan** yalnızca hazır listedeki araçlarda veya yalnızca okuduğunu bildiren araçlarda seçilebilir. Bu bildirim sunucunun beyanıdır. Sormadan kullanımda modelin yazdığı girdi görülmeden dışarı gider.
- Kabul edilen adresler `https://` ve bu bilgisayardaki `http://127.0.0.1` adresidir. Yerel ağ, yönlendirme, adrese yazılmış anahtar ve program başlatan (stdio) sunucular desteklenmez. Yanıt 24 MB, görsel 8 MB, çağrı iki dakika ile sınırlıdır.
- Erişim anahtarı DPAPI ile şifrelenir ve hiçbir yanıtta gösterilmez. Araç açıklaması ve sonucu ajana veri olarak verilir. Görsel, GLB ve .blend dosyasının türü ilk baytlarından doğrulanır, SVG kabul edilmez.
- **Hesapla giriş** OAuth 2.1 ve PKCE kullanır. Parola yalnızca hizmetin kendi sayfasında yazılır. Dönüş adresi `http://127.0.0.1:<port>/baglanti/donus` yalnızca bekleyen girişin tek kullanımlık ve on dakikalık `state` değerini kabul eder. Giriş sunucusunun kimliği doğrulanır. Belirteçler DPAPI ile şifrelenir, süresi dolunca yenilenir, bağlantı kaldırılınca silinir ve hizmet destekliyorsa iptal edilir.
- Hesapta kayıt oluşturan veya değiştiren araç **Sormadan kullan** olarak ayarlanamaz, her çağrıda onay ister. İzin sayfasındaki yetkileri hizmet belirler, Canva kendi tam listesini ister.
- Sonuçtaki adres yalnızca hazır listedeki hizmetin kendi alan adındaysa tıklanabilir.

### Blender

- Ajan kod yazmaz. Yalnızca parça, ölçü, malzeme, ışık ve kamera içeren bir tarif verir. Uygulama bilinmeyen alanı ve sınır dışı değeri reddeder. Tarifi depodaki sabit betik kurar.
- `blender.exe` yalnızca **Blender Foundation** imzası geçerliyse çalışır. Fabrika ayarı, kapalı otomatik betik ve çevrimdışı seçenekleriyle, temiz ortamda ve geçici klasörde açılır. Aynı anda tek sahne kurulur, 150 saniyede bitmezse durdurulur, klasör silinir.
- İşletim sistemi yalıtımı yoktur. Güvenlik, Blender’a serbest metin veya kod ulaşmamasına dayanır.
- Paylaşımı kapalı projede ve acil durdurmada araç çağrılmaz. Demo ağa çıkmaz.

Geri alma, Git farkı ve doğrulanmış geri yükleme kopyasıyla sağlanır. Harici gönderim veya yayın için geri dönüş imkânı ön izlemede belirtilir. Onay kararı ve işlem sonucu hassas içerik içermeyen denetim olaylarına yazılır. [Yedekleme tasarımı](05_Hafiza_Sistemi.md)
