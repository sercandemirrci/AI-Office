# 08 Maliyet ve kota

## 24 Aralık 2026 itibarıyla resmî bağlantılar

| Sağlayıcı | Belgelerde doğrulanan yol | AI Office için karar |
| --- | --- | --- |
| OpenAI Codex | ChatGPT Plus ile Codex CLI’ye ChatGPT hesabıyla girilebilir. `codex exec` kayıtlı CLI oturumunu kullanabilir, akış ve şemalı çıktı üretir. App Server, ChatGPT yönetimli giriş, kota okuma, görev olayları, onay ve iptal sunar. [ChatGPT planı](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan), [CLI otomasyonu](https://learn.chatgpt.com/docs/non-interactive-mode), [App Server](https://learn.chatgpt.com/docs/app-server) | En küçük doğrulama resmî CLI ve `codex exec` ile. Yerel uygulama bağdaştırıcısı için birincil aday `codex app-server` ve standart giriş/çıkış üzerinden iletişim. Böylece hesap ve kota aynı resmî yüzeyde kontrol edilebilir. |
| Anthropic Claude Code | Claude Pro, resmî Claude Code oturumunu kapsar. Anthropic, Claude planıyla oturum açıldığında `claude -p` ve Agent SDK’nın abonelik kotasından düşmeye devam ettiğini bildiriyor. CLI JSON ve akış çıktısı verir. [Pro erişimi](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan), [Abonelik ve Agent SDK duyurusu](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan), [Etkileşimsiz CLI](https://code.claude.com/docs/en/headless) | Kişisel yerel kullanım için değiştirilmemiş CLI ve `claude -p` adaydır. Kullanıcı Claude Code'un resmî giriş akışında kendi hesabıyla oturum açar. AI Office abonelik oturumunun anahtarını veya OAuth belirtecini işlemez. |

Teknik yapılabilirlik belgelerde destekleniyor. Etkin oturumlar ve araçsız istekler Faz 03’te doğrulandı. Ödeme ayarları her gerçek kullanım öncesinde yeniden teyit edilir. Anthropic, ürünlere Claude Code sunmak ve üçüncü kişilerin hesabı adına kimlik bilgisi aracılığı yapmak için ayrı koşullar koyuyor. Tasarım, kullanıcının kendi makinesinde kendi aboneliğiyle kişisel kullanımını kapsar. Kullanım biçimi hakkında belirsizlik sürerse ilgili otomasyon kapalı kalır ve resmî destekten açıklama alınır. Kaynak kodu paylaşılabilir, her kullanıcı kendi hesabıyla ve kendi kurduğu resmî istemciyle çalışır (K-085). Hesap paylaşma, başkası adına giriş ve ticari sunum kapsam dışıdır. [Anthropic kullanım ve kimlik politikası](https://code.claude.com/docs/en/legal-and-compliance), [Claude hesap girişi](https://support.claude.com/en/articles/13189465-log-in-to-your-claude-account)

## Ek ücret oluşmasını engelleme

| Kontrol | Uygulama |
| --- | --- |
| Codex hesabı | App Server hesap okumasında `chatgpt` ve kullanıcının teyit ettiği plan doğrulanır (K-011). Otomatik kredi yükleme kapalı ve otomatik kullanılabilecek mevcut kredi yok olmalıdır. Hesapta kredi bulunduğunda Codex limit sonrasında krediyi otomatik kullanabilir. Kota okuma yanıtında kişisel kredi veya otomatik yükleme ayarı doğrulanamıyorsa bunlar resmî hesap ekranından kontrol edilir. [OpenAI kredi ve otomatik kullanım](https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business), [App Server hesap ve kota alanları](https://learn.chatgpt.com/docs/app-server) |
| Claude hesabı | `claude auth status` ve resmî hesap ekranında Claude aboneliği ve Pro planı doğrulanır. `apiKeySource` alanı boş olmalıdır, çünkü API anahtarı varken de plan `pro` görünür. Kullanım kredileri ve otomatik yükleme kapalı olmalıdır. Kullanım kredileri açıksa limitten sonra ücretli kullanıma geçilebilir. [Claude CLI giriş durumları](https://code.claude.com/docs/en/cli-reference), [Claude kullanım kredileri](https://support.claude.com/en/articles/12429409-manage-usage-credits-for-paid-claude-plans) |
| Anahtar ve alternatif uç nokta | Çalıştırıcının ortamı varsayılan olarak dar kapsamlıdır. `OPENAI_API_KEY`, `CODEX_API_KEY`, `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, dışarıdan verilen OAuth belirteçleri, bulut sağlayıcı ve özel uç nokta yapılandırmaları abonelik profilinde reddedilir. Etkileşimsiz Claude Code’da ortam anahtarı, abonelik girişinin önüne geçebilir. [Claude kimlik önceliği](https://code.claude.com/docs/en/authentication#authentication-precedence), [Codex otomasyon kimliği](https://learn.chatgpt.com/docs/non-interactive-mode#authenticate-in-automation) |
| Güvenli kapanış | Hesap, harcama durumu veya çalıştırıcı sürümü doğrulanamazsa deneme başlamaz. Değişen hesap veya yeni otomatik yükleme kanıtı, önceki doğrulamayı geçersiz kılar. Manuel hesap ekranı teyidi yalnızca oturum başında ve kısa, kullanıcı gözetimli pilot için kullanılabilir. Gözetimsiz ve zamanlanmış gerçek çalıştırma, ücretli devamın kapalı kalmasını sağlayan bir kontrol doğrulanana kadar kapalıdır. |

Abonelik ücreti mevcut harcamadır. AI Office ek yazılım ve model harcamasını 0 TL hedefler. Hedefin sağlanması sağlayıcı hesabındaki güncel ayarlara bağlıdır. Uygulama kredi veya kota sıfırlama hakkı kullanmaz, plan yükseltmez ve kota dolduğunda işi başka sağlayıcıya otomatik yönlendirmez.

### Bağlı araçların maliyeti

Son inceleme 26 Aralık 2026. Araç kullanılan her tur modele bir istek daha gönderir ve abonelik kotasından düşer. Ek para harcanmaz.

| Sunucu | Durum | Dayanak |
| --- | --- | --- |
| Görsel üretimi (FLUX.1 schnell) | Açık | Hugging Face üzerindeki herkese açık alan, hesapsız denendi. Hesapsız günlük süre iki dakikadır, dolunca hata verir. PRO hesapta aşım otomatik faturalandığı için bu adreslerde anahtar kabul edilmez. [ZeroGPU koşulları](https://huggingface.co/docs/hub/en/spaces-zerogpu) |
| Blender | Açık | Bu bilgisayarda kurulu, ücretsiz ve açık kaynaklı. Ağ kullanmaz. [Lisans](https://www.blender.org/about/license/) |
| Web araması (Parallel) | Açık | Hesapsız arama ve sayfa okuma denendi. Hesapsız kullanım faturalanmaz. Hesapla kullanım ücretli olabildiği için anahtar kabul edilmez. [Koşullar](https://parallel.ai/mcp.md) |
| Şema çizimi (draw.io) | Açık | Hesapsız çizim denendi. [Resmî sunucu](https://github.com/jgraph/drawio-mcp) |
| Context7, Microsoft Learn, DeepWiki | Açık | Hesapsız bağlantı, araç listesi ve sorgu denendi. |
| Canva | Hesapla | Tasarım oluşturma, arama, düzenleme ve dışa aktarma bütün planlarda var. Boyutlandırma, şablon doldurma ve marka kiti Pro ister. Üretim, planın kendi sınırına tabidir. [Araçlar ve planlar](https://www.canva.dev/docs/apps/mcp/access/) |
| Notion | Hesapla | Bütün planlarda çalışır. [Bağlantı belgesi](https://developers.notion.com/guides/mcp/build-mcp-client) |
| Miro | Hesapla | Ücretsiz planda günde 100 çağrı. [Sınırlar](https://developers.miro.com/docs/mcp-usage-and-daily-limits) |
| Linear | Hesapla | Giriş sayfasına kadar denendi. Ücretsiz planın araç sınırı doğrulanmadı. [MCP belgesi](https://linear.app/docs/mcp) |
| GitHub | Anahtarla | Yalnızca okuma adresi kullanılır. [Resmî sunucu](https://github.com/github/github-mcp-server) |
| Figma | Kapalı | Yalnızca kendi listesindeki uygulamaları kabul ediyor, kayıt isteği reddedildi. Ücretsiz planda ayda 20 çağrı var. [Sınırlar](https://developers.figma.com/docs/figma-mcp-server/rate-limits-access/) |
| Gamma | Kapalı | Yerel dönüş adresini reddetti ve üretimler kredi harcıyor. [MCP belgesi](https://developers.gamma.app/docs/gamma-mcp-server) |
| Higgsfield AI | Kapalı | Resmî MCP sunucusu var, ancak etkin ücretli abonelik istiyor. Ücretsiz planda aylık kredi yok ve üretimler kredi harcıyor. [Bağlantı koşulu](https://higgsfield.ai/creator-hub/help-center/integrations/how-do-i-connect-higgsfield-to-ai-agent), [ücretsiz plan](https://higgsfield.ai/creator-hub/help-center/plans/what-does-the-free-plan-include) |

## Kota ve kullanım ölçümü

- Codex için `account/rateLimits/read` ve varsa `account/rateLimits/updated` ile ilgili limit pencereleri, reset zamanı ve gözlem tarihi alınır. Her hesapta aynı alanların döneceği varsayılmaz. Plus hesabında ChatGPT etkinliği de paylaşılan kotayı etkileyebilir. [App Server kota sözleşmesi](https://learn.chatgpt.com/docs/app-server#6-rate-limits-chatgpt), [Paylaşılan kota](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits)
- Claude ve Claude Code plan limitlerini paylaşır. 5 saatlik ve haftalık yüzde, resmî istemcinin `/usage` ekranını besleyen `get_usage` sorgusuyla okunur. Sorgu ileti göndermez, model turu başlatmaz. Bu yol belgelenmiş bir CLI sözleşmesi değildir, istemci güncellenince değişebilir. Okunamazsa çalışma durmaz, panel son bilinen değeri tarihiyle gösterir. AI Office sağlayıcının bildirdiği limit hatasını, varsa reset zamanını ve denemede dönen kullanım verisini işler. Kota verisi yoksa panel **Bilinmiyor** gösterir. [Claude Pro limitleri](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan), [CLI sonuç biçimi](https://code.claude.com/docs/en/headless#get-structured-output)
- Görev başına süre, varsa modelin bildirdiği giriş/çıkış kullanımı ve sonuç türü kaydedilir. Yerel token toplamından abonelikte kalan kota ya da TL faturası hesaplanmaz. Limitte görev kayıtlı hâlde bekler. Reset biliniyorsa o zamandan sonra resmî durum yeniden değerlendirilir. Bilinmiyorsa kullanıcı güncel durumu doğrular. Kota kontrolü için model sorgusu gönderilmez.

### Ölçülen kullanım

26 Aralık 2026’da gerçek mod kayıtlarının kopyası okundu, yeni istek gönderilmedi. Token sayıları Codex’in bildirdiği değerlerdir. Claude’un kaydı önbelleği içermediği için karşılaştırılamaz.

| Ölçüm | Sonuç |
| --- | --- |
| İstek başına girdi | 28 Codex isteğinde ortalama 9.300 token. En kısa soruda bile 8.385. Büyük bölümü istemcinin sabit yüküdür ve her ajan isteğinde yeniden gider. |
| Toplantı yanıtı | Yanıt başına yaklaşık 9.400 token girdi, 80 token çıktı ve 11 saniye. |
| Aynı site isteği, tek ajan | 1 istek, 8.526 girdi, 12.390 çıktı, 256 saniye. Tamamlandı. |
| Aynı site isteği, plan + uzman + kontrol | 7 istek, 68.408 girdi, 33.563 çıktı, 735 saniye. Başarısız. |

İkinci denemede kontrolcü kısaltılmış çıktı gördüğü için sağlam işi üç kez reddetti. Kısaltma sonradan kaldırıldı. İlk turda kabul edilseydi iş 3 istek ve yaklaşık 296 saniye sürerdi.

## Uygulamadaki denetim

Bu kurallar Faz 07’de eklendi. Teyit ve kota durumu panelin **Kullanım ve hesap** ekranından yönetilir.

| Durum | Davranış |
| --- | --- |
| Teyit yok veya süresi doldu | Görev kaydedilir ve bağlantı bekler. Sağlayıcıya istek gitmez. |
| Hesap teyidi | Kullanıcı planı ve ek ücretin kapalı olduğunu bildirir. Teyit bir saat, varsayılan 10 ve en çok 50 istek için geçerlidir. Hesap veya istemci sürümü değişirse ya da uygulama yeniden başlarsa düşer. |
| Codex kotası doldu | Açılma zamanı biliniyorsa resmî durum o zamandan sonra yeniden okunur. Zaman bilinmiyorsa kullanıcı durumu yeniden okutur. İş, durum açık bildirilince sıraya döner. |
| Limitlerin tazeliği | **Kullanım ve hesap** ekranı açılınca ve açık kaldıkça beş dakikada bir okunur. Sıfırlanma zamanı geçen yüzde gösterilmez. |
| Claude kullanım kredisi | İstemci kredilerin açık olduğunu bildirirse teyit kabul edilmez ve istek gönderilmez. |
| Claude kotası doldu | Genel sınır %100 ise istek gönderilmeden beklenir. Bilinen açılma zamanından önce devam edilmez. Sonrasında kullanıcı resmî ekranı kontrol ettiğini bildirerek işi sürdürür. |
| Ücret belirtisi | Çalışan Claude süreci durdurulur, teyit silinir ve sağlayıcı yeni teyide kadar kilitlenir. |
| Zamanlanmış gerçek görev | Teyit olsa da kendiliğinden başlamaz. Kullanıcı görevi açıp başlatırsa teyit ve kota kuralları her görevdeki gibi uygulanır. |
| Dış gönderim | Yalnızca ücretsiz hedeflerin izin listesine, her ileti için ayrı onayla yapılır. |
| Bağlı araçlar (MCP) | Hesapsız sunucular hazır gelir. Hesaplı hizmetleri kullanıcı kendi ücretsiz hesabıyla bağlar. Bilinen ücretli hizmetlerin adresleri reddedilir. Ücret isteyen yanıt (HTTP 402) çağrıyı bitirir. |
| Kendi eklediğin sunucu | Ücretsiz olduğunu kullanıcı teyit eder. Uygulama başka bir hizmetin fiyatını kendisi doğrulayamaz. |

Denetim ek ücret riskini azaltır, hesap ayarlarının yerini tutmaz. Kullanım kredilerinin ve otomatik yüklemenin sağlayıcı hesabında kapalı kalması gerekir.

## Faz 03 doğrulama planı

1. Her sağlayıcıda resmî istemci sürümünü, giriş biçimini, planı ve harcama ön koşulunu kaydet. Hesap değişikliği veya tarayıcıda giriş gerektiğinde kullanıcı resmî istemcide işlemi yapar.
2. Boş test çalışma alanında her sağlayıcı için en fazla bir küçük araçsız gerçek istek kullan. Örnek istek, Türkçe bir metinden tek alanlı JSON üretmektir. Codex için önce `exec` veya App Server istek yolundan biri seçilir. İkinci yol gerekiyorsa gerekçesi ve ek kullanım önceden kaydedilir.
3. Sonuçta çıkış durumu, şema, olaylar, süre, kullanım alanları ve gerekiyorsa oturum kimliğini maskelenmiş olarak kaydet. Resmî kullanım ekranından ek kredi hareketini önce ve sonra kontrol et.
4. Kimlik yok, API anahtarı var, limit, iptal ve kapanış koşullarını sentetik olay ve süreçlerle dene. Gerçek kotayı tüketerek test yapma. Güvensiz durumlarda yalnızca ilgili sağlayıcı engelli kalır ve demo çalışabilir.

Plan 25 Aralık 2026’da uygulandı. [Sonuçlar ve açık engeller](11_Proje_Durumu.md#faz-03-kabul-sonucu)

Faz 03’ün model testi bağlantıyı gösterir. Faz 07’de aynı maliyet koşullarının uygulama tarafından gerçek görevlerde ve zamanlamada uygulanması ayrıca doğrulanır. [Kabul kriterleri](10_Test_ve_Kabul_Kriterleri.md)
