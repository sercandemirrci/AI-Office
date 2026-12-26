# 14 Kendi hesabınla kurulum

AI Office senin bilgisayarında çalışır ve ajanlar senin Claude veya ChatGPT aboneliğini kullanır. Depoda hazır hesap, anahtar veya başkasına ait veri yoktur.

## Gerekenler

| Gereken | Not |
| --- | --- |
| Windows 11 x64 | Başka işletim sistemi desteklenmez. |
| Node.js 26.15.1 | [Resmî sayfadan](https://nodejs.org/en/download/archive/v26.15.1) Windows x64 kurulumu (.msi). Başka sürüm kabul edilmez. |
| Chromium tabanlı tarayıcı | Panel Brave ile sınandı. Edge ve Chrome’da denenmedi. |
| Claude Code veya Codex | Biri yeterlidir. Claude Code’u kapsayan bir Claude aboneliği ya da Codex’i kapsayan bir ChatGPT planı gerekir. Demo için gerekmez. |

## 1. Kur

1. Projeyi indir. GitHub’da **Code > Download ZIP** seç ve ZIP dosyasını kalıcı bir klasöre çıkar. Git kullanıyorsan depoyu klonla.
2. Klasördeki `kur.cmd` dosyasına çift tıkla. Paketleri indirir, paneli derler ve istersen masaüstüne kısayol ekler. Bir şey eksikse ne yapacağını söyler.

Windows, internetten inen dosya için uyarı gösterebilir. Dosyanın içeriğini Not Defteri ile inceleyebilir veya [elle kurulumu](../README.md#elle-kurulum) kullanabilirsin.

## 2. Önce demoyu dene

Proje klasöründe PowerShell açıp `npm.cmd run start:demo` çalıştır ve yazan bağlantıyı aç. Demo hesap istemez, kota harcamaz ve ayrı veri kullanır.

## 3. Hesabını bağla

Giriş her zaman resmî uygulamada yapılır. AI Office parola istemez, giriş bilgilerini okumaz ve kopyalamaz.

| Hizmet | Kurulum | Giriş |
| --- | --- | --- |
| Claude Code | VS Code’da Anthropic’in [Claude Code eklentisi](https://marketplace.visualstudio.com/items?itemName=anthropic.claude-code) | Eklentide kendi Claude aboneliğinle |
| Codex | VS Code’da OpenAI’ın [ChatGPT eklentisi](https://marketplace.visualstudio.com/items?itemName=openai.chatgpt) | Eklentide **Sign in with ChatGPT** ile |

Eklentiler Cursor’da da bulunur. Resmî komut satırı kurulumları da aranır: Claude Code’un kendi kurulumu, npm’in genel klasörü ve PATH. Gerçek kullanım yalnızca VS Code eklentileriyle denendi. İmzası Anthropic’e veya OpenAI’a ait olmayan dosya çalıştırılmaz.

Sonra AI Office’i masaüstü kısayoluyla veya `npm.cmd start` ile aç.

1. **Kullanım ve hesap** ekranına gir. Eksik kurulum veya giriş varsa ekran adımları gösterir.
2. Claude ayarlarında kullanım kredilerinin, ChatGPT ayarlarında Codex için otomatik kredi yüklemesinin kapalı olduğunu kontrol et.
3. **Hesabı teyit et** düğmesine bas, planını kontrol et ve kaç istek gönderilebileceğini seç. Teyit bir saat geçerlidir.
4. **Genel bakış** ekranından ilk görevini ver.

**Yalnızca bir aboneliğin varsa** diğer hizmetin bölümündeki **Yalnızca … kullan** düğmesi bütün ajanları sendeki hizmete geçirir. Hizmet kurulu ama kullanmak istemiyorsan aynı seçim **Ajanlar > Tümünü geçir** menüsündedir.

## Verilerin nerede?

Görevler, projeler ve yedekler proje klasöründeki `.ai-office` klasöründe kalır ve Git’e eklenmez. Bir ajana verdiğin görev ve bağlamı, o ajanın kullandığı hizmete (Anthropic veya OpenAI) gider. Bağlı araçlar kendi isteklerini kendi hizmetlerine gönderir.

`.ai-office` klasörünü kimseyle paylaşma. Projeyi birine vereceksen klasörü kopyalamak yerine depo bağlantısını ver.

## Güncelleme

AI Office’i kapat. Git kullanıyorsan `git pull`, ZIP kullanıyorsan yeni sürümü ayrı klasöre çıkarıp eski `.ai-office` klasörünü içine kopyala. Ardından `kur.cmd` dosyasını yeniden çalıştır.

## Sorun giderme

| Belirti | Çözüm |
| --- | --- |
| Bu bilgisayarda kurulu değil | Eklentiyi kur, sonra **Durumu yeniden oku**. |
| Hesabına giriş yapılmamış | VS Code’da eklentiyi açıp giriş yap, sonra **Durumu yeniden oku**. |
| Ortamda izin verilmeyen değişken var | API anahtarı veya özel adres tanımlı. Ücretli kullanıma yol açabileceği için o değişken kaldırılmadan çalışmaz. |
| Codex hesabında kredi bulunmadığı doğrulanamadı | Hesapta kredi varsa limit dolunca kendiliğinden harcanabilir. AI Office bu durumda Codex’i çalıştırmaz. |
| Oturum açık değil | AI Office penceresinde Enter tuşuna bas. |

## Koşullar

AI Office bağımsız bir projedir. Anthropic veya OpenAI tarafından yapılmadı, onaylanmadı ve desteklenmez. Kendi hesabının [Anthropic](https://code.claude.com/docs/en/legal-and-compliance) ve [OpenAI](https://openai.com/policies/) koşullarına uymak senin sorumluluğundadır. Hesabını başkasıyla paylaşma ve AI Office’i başkalarına kendi hesabın üzerinden hizmet olarak sunma.
