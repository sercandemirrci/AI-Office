# AI Office

AI Office, Windows bilgisayarında çalışan Türkçe bir dijital ofistir. Kullanıcı Genel Müdür'e veya doğrudan bir uzmana görev verir, ilerlemeyi izler ve sonuçları proje arşivinde görür. Dört departmanda 20 uzman rolü tanımlanır. Bir rol yalnızca görev aldığında model kullanır.

## Hızlı başlangıç

Windows 11 x64 ve internet bağlantısı yeterlidir. Node.js, Git veya VS Code’u önceden kurman gerekmez.

1. Bu sayfada **Code > Download ZIP** seç ve ZIP dosyasını kalıcı bir klasöre **çıkar**.
2. `kur.cmd` dosyasına çift tıkla. Windows uyarı gösterirse **Ek bilgi > Yine de çalıştır** seç.
3. Sorulduğunda **kendi** Claude veya ChatGPT hesabınla giriş yap. Biri yeterlidir, kullanmayacağın hizmete **H** de.
4. Panel açılınca **Kullanım ve hesap** ekranında hesabını teyit et ve ilk görevini ver.

`kur.cmd` uygun Node.js yoksa indirir, paketleri kurar, paneli derler ve masaüstüne **AI Office** kısayolu ekler. Claude Code veya Codex yoksa kurmak için sorar ve resmî giriş sayfasını açar. Zaten giriş yaptıysan bu adım kendiliğinden geçilir.

Hesap teyidi bir saat geçerlidir ve ek ücret oluşmasını önlediği için her kullanımda senden istenir. Parola veya anahtar AI Office’e girilmez.

| Dosya | Ne zaman kullanılır? |
| --- | --- |
| `kur.cmd` | İlk kurulumda ve güncellemede |
| Masaüstündeki **AI Office** | Günlük kullanımda |
| `hesap-bagla.cmd` | Hesap girişini sonraya bıraktıysan |
| `demo.cmd` | Hesap bağlamadan ve kota harcamadan denemek için |

Ekip hazır gelir: 20 rol ve 3D Teknik Sanatçı, talimatları, model ayarları ve ücretsiz araçlarıyla. Canva’yı **Ajanlar > MCP bağlantıları** bölümünden kendi hesabınla bağlarsan ilgili beş ajan araçlarını kendiliğinden alır.

**Eski kurulumdan geçiyorsan** görevlerin ve panelde sonradan yaptığın değişiklikler bu depoda değildir. AI Office kapalıyken eski klasördeki `.ai-office` klasörünü yeni klasöre kopyala, sonra `kur.cmd` dosyasını çalıştır. Yeni kurulumda görevlerini görmeden eski klasörü silme.

3D model aracı için Blender [ayrıca kurulur](tools/office3d/README.md#gereken-program). Güncelleme ve sorun giderme için [ayrıntılı kuruluma](docs/14_Kendi_Hesabinla_Kurulum.md) bak.

AI Office bağımsız bir projedir. Anthropic veya OpenAI ile bağlantısı yoktur.

## Bugünkü durum

Windows geliştirme altyapısı, 20 rollü ajan altyapısı, kalıcı görev kuyruğu, proje hafızası, yedekleme, kota ve ücret denetimi, Türkçe yönetim paneli, zamanlama, bildirimler ve kota kullanmayan demo hazır. Panelde 3D ve 2D ofis, görevler, zamanlanmış işler, ajan görüşmesi, projeler, hafıza, arşiv, onaylar ve dış bağlantılar yönetilir. Zamanlanmış işler yalnızca AI Office açıkken çalışır. Gerçek modda zamanı gelen işi kullanıcı başlatır. Gerçek görevler, hesap ayarları teyit edilene kadar bekler. [Ücret denetimi](docs/08_Maliyet_ve_Kota.md#uygulamadaki-denetim) Gerçek mod, Claude Code ve Codex abonelikleriyle araçsız olarak uçtan uca denendi. [Günlük kullanım](docs/13_Kabul_Raporu.md#günlük-gerçek-kullanım) Ajanların promptları ve ücretsiz araçları (Blender, web araması, görsel, şema, Canva ve diğerleri) **Ajanlar** ekranından yönetilir. [Araç eşlemesi](docs/03_Ajan_Organizasyonu.md#hangi-ajan-hangi-aracı-kullanır) Dosya ve komut erişimi, yalıtım testleri geçene kadar kapalıdır. Neyin açık olduğunu **Ayarlar > Ajanlar ne yapabilir?** bölümü gösterir. Demo ve yerel özellikler [kabul testlerinden](docs/13_Kabul_Raporu.md) geçti. `npm.cmd run provider:check` giriş ve kota durumunu model isteği göndermeden gösterir. [Proje durumu](docs/11_Proje_Durumu.md)

Hedef, kullanıcının var olan Claude ve ChatGPT abonelikleriyle **0 TL ek yazılım maliyeti**. Yapay zekâ çıkarımı sağlayıcılarda gerçekleşir. Uygulama, görev kuyruğu ve veri deposu bilgisayarda kalır. Sağlayıcıya yalnızca görev için gereken ve paylaşılmasına izin verilen bağlam gönderilir.

## Windows kurulumu

Çoğu kullanıcı için [hızlı başlangıç](#hızlı-başlangıç) yeterlidir. Bu bölüm elle kurulumu ve geliştirmeyi anlatır, bilgisayarda kurulu bir Node.js ister.

### Elle kurulum

**Node.js 26.15.1** (npm 11.21.3) gerekir. Git yalnızca geliştirme ve klonlama içindir. `npm.cmd` komutu PowerShell’de doğrudan çalışır. [Node.js 26.15.1](https://nodejs.org/en/download/archive/v26.15.1), [Git for Windows](https://git-scm.com/download/win)

Proje klasöründeki PowerShell terminalinde sırayla çalıştırın.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd start
```

Günlük kullanım için bir kez `npm.cmd run shortcut` çalıştırın. Masaüstüne **AI Office** kısayolu ekler. Çift tıklayınca gerçek mod başlar ve panel varsayılan tarayıcıda açılır. Paneli yeniden açmak için kısayola tekrar tıklayın, **Oturum açık değil** yazarsa AI Office penceresinde Enter tuşuna basın. Pencereyi kapatınca uygulama durur. Kısayol Windows açılışına bir şey eklemez. Proje klasörü taşınırsa komutu yeniden çalıştırın.

`npm.cmd start` ile başlattıysanız terminalde yazan tek kullanımlık giriş bağlantısını tarayıcıda açın. **Genel bakış** ekranı görünür. Bağlantı bir kez çalışır, yenisi için terminalde Enter tuşuna basın. `Ctrl+C` ile durdurabilirsiniz. İlk kurulum npm paketlerini indirir. Derlenmiş sayfa ve sağlık denetimi yerelde çalışır.

Demo için `npm.cmd run start:demo` çalıştırın ve terminaldeki bağlantıyı açın. Paneli tanımak için önce demoyu deneyin. Demo ayrı veri kullanır ve sağlayıcılara bağlanmaz. Kayıtlar ve günlük yedekler proje içindeki `.ai-office` klasöründe tutulur ve Git’e eklenmez. Uygulama bu klasörü açılışta yalnızca senin Windows hesabına açar. Disk arızasına karşı bu klasörü uygulama kapalıyken başka bir yere de kopyalayın.

Arayüzde canlı değişiklikleri görmek için ilk terminalde `npm.cmd run dev:server`, ikinci terminalde `npm.cmd run dev` komutunu çalıştırın. Giriş bağlantısı ilk terminalde yazar ve `http://127.0.0.1:5173` adresini açar. `4747` numaralı portu kullanan derlenmiş uygulama açıksa önce onu durdurun.

Panel testleri için derlemeden sonra `npm.cmd run test:ui` çalıştırın. Testler kurulu Edge, Chrome veya Brave’i boş bir profille açar ve yalnızca geçici veri kullanır. `node test/ui/fps.js` 3D ofisin kare hızını bir dakika boyunca ölçer.

3D ofis hazır dosyalarla gelir, ek kurulum istemez. Modelleri değiştirmek ve ajanlara 3D model yaptırmak için Blender gerekir. [3D model araçları](tools/office3d/README.md)

## Dokümanlar

| Belge | İçerik |
| --- | --- |
| [01 Proje kapsamı](docs/01_Proje_Kapsami.md) | Ürün hedefi, kapsam, kullanım senaryoları ve riskler |
| [02 Teknik mimari](docs/02_Teknik_Mimari.md) | Bileşenler, teknoloji seçimi, veri ve olay akışı |
| [03 Ajan organizasyonu](docs/03_Ajan_Organizasyonu.md) | 20 rol, talimat, yetki ve görev geçmişi |
| [04 Akıllı görev yönetimi](docs/04_Akilli_Gorev_Yonetimi.md) | Planlama, kuyruk, dosya kilidi, durdurma ve devam |
| [05 Hafıza sistemi](docs/05_Hafiza_Sistemi.md) | Veri modeli, proje izolasyonu, arama ve yedekleme |
| [06 Güvenlik](docs/06_Guvenlik.md) | Dosya sınırları, komut yetkileri ve kullanıcı onayı |
| [07 Arayüz ve 3D ofis](docs/07_Arayuz_ve_3D_Ofis.md) | Referans incelemesi, Türkçe panel, 2D ve 3D davranış |
| [08 Maliyet ve kota](docs/08_Maliyet_ve_Kota.md) | Resmî bağlantı yöntemleri, ücret koruması ve Faz 03 ölçümleri |
| [09 Geliştirme yol haritası](docs/09_Gelistirme_Yol_Haritasi.md) | Faz sırası, bağımlılıklar ve teslimatlar |
| [10 Test ve kabul kriterleri](docs/10_Test_ve_Kabul_Kriterleri.md) | Her faz için ölçülebilir kabul senaryoları |
| [11 Proje durumu](docs/11_Proje_Durumu.md) | Yerel ortam gözlemleri, açık kararlar ve oturum devri |
| [12 Karar kayıtları](docs/12_Karar_Kayitlari.md) | Mimari seçimler, gerekçeler ve yeniden değerlendirme koşulları |
| [13 Kabul raporu](docs/13_Kabul_Raporu.md) | Kabul sonucu, düzeltilen sorunlar, desteklenen çalışma biçimi ve günlük gerçek kullanım |
| [14 Kendi hesabınla kurulum](docs/14_Kendi_Hesabinla_Kurulum.md) | İndiren kullanıcı için kurulum, hesap bağlama, güncelleme ve sorun giderme |

Projeyi paylaşmadan önce `npm.cmd run share:check` çalıştırın. Bu bilgisayardaki kullanıcı adını, Git kimliğini, kişisel yolları ve anahtarları depoda arar. Dal adı verilirse commit geçmişine de bakar.

Geliştirme oturumları için [AGENTS.md](AGENTS.md) ve [CLAUDE.md](CLAUDE.md) dosyalarına bakın.
