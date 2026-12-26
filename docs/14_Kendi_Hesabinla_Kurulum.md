# 14 Kendi hesabınla kurulum

AI Office senin bilgisayarında çalışır ve ajanlar senin Claude veya ChatGPT aboneliğini kullanır. Depoda hazır hesap, anahtar veya başkasına ait veri yoktur.

## Gerekenler

- Windows 11 x64 ve internet bağlantısı. Yönetici yetkisi gerekmez.
- Chromium tabanlı bir tarayıcı. Panel Brave ile sınandı, Edge ve Chrome’da denenmedi.
- Claude Code’u kapsayan bir Claude aboneliği veya Codex’i kapsayan bir ChatGPT planı. Biri yeterlidir. Demo için gerekmez.

Node.js, Git veya VS Code’u önceden kurman gerekmez.

## 1. Kur

1. GitHub’da **Code > Download ZIP** seç. ZIP dosyasını kalıcı bir klasöre **çıkar**, ZIP’in içinden çalıştırma.
2. Klasördeki `kur.cmd` dosyasına çift tıkla. Windows uyarı gösterirse **Ek bilgi > Yine de çalıştır** seç.

`kur.cmd` sırayla şunları yapar:

| Adım | Ne olur? |
| --- | --- |
| Node.js | Uygun sürüm yoksa resmî sayfadan indirilir, özeti doğrulanır ve yalnızca bu klasörde kullanılır. |
| Paketler ve panel | İndirilir ve derlenir. |
| Kısayol | Masaüstüne **AI Office** kısayolu eklenir. |
| Hesaplar | Claude Code veya Codex yoksa kurmak için sorar. Giriş yapılmamışsa resmî giriş sayfasını açar. Kullanmayacağın hizmete **H** de. |
| Panel | Tarayıcıda açılır. |

## 2. Hesabını teyit et

1. Claude ayarlarında kullanım kredilerinin, ChatGPT ayarlarında Codex için otomatik kredi yüklemesinin kapalı olduğunu kontrol et.
2. Panelde **Kullanım ve hesap** ekranına gir, **Hesabı teyit et** düğmesine bas, planını kontrol et ve kaç istek gönderilebileceğini seç.
3. **Genel bakış** ekranından ilk görevini ver.

Teyit bir saat geçerlidir. Ek ücret oluşmasını önlediği için otomatik verilmez.

**Yalnızca bir aboneliğin varsa** diğer hizmetin bölümündeki **Yalnızca … kullan** düğmesi bütün ajanları sendeki hizmete geçirir. Hizmet kurulu ama kullanmak istemiyorsan aynı seçim **Ajanlar > Tümünü geçir** menüsündedir.

## Klasördeki dosyalar

| Dosya | Görevi |
| --- | --- |
| `kur.cmd` | Kurar veya günceller. Yeniden çalıştırmak verilerini silmez. |
| `hesap-bagla.cmd` | Hesap girişini sonradan yapar. |
| `demo.cmd` | Hesap istemeyen, kota harcamayan demoyu ayrı veriyle açar. |

Giriş her zaman resmî uygulamada yapılır. AI Office parola istemez, giriş bilgilerini okumaz ve kopyalamaz. VS Code veya Cursor’daki resmî [Claude Code](https://marketplace.visualstudio.com/items?itemName=anthropic.claude-code) ve [ChatGPT](https://marketplace.visualstudio.com/items?itemName=openai.chatgpt) eklentilerinde giriş yaptıysan onlar kullanılır, yeniden kurulum gerekmez. İmzası Anthropic’e veya OpenAI’a ait olmayan dosya çalıştırılmaz.

Blender isteğe bağlıdır ve kurulumda gelmez. 3D model yaptırmak istersen [ayrıca kur](../tools/office3d/README.md#gereken-program).

## Verilerin nerede?

Görevler, projeler ve yedekler proje klasöründeki `.ai-office` klasöründe kalır ve Git’e eklenmez. Bir ajana verdiğin görev ve bağlamı, o ajanın kullandığı hizmete (Anthropic veya OpenAI) gider. Bağlı araçlar kendi isteklerini kendi hizmetlerine gönderir.

`.ai-office` klasörünü kimseyle paylaşma. Projeyi birine vereceksen klasörü kopyalamak yerine depo bağlantısını ver.

## Güncelleme ve taşıma

AI Office’i kapat. Git kullanıyorsan `git pull` çalıştır. ZIP kullanıyorsan yeni sürümü ayrı klasöre çıkar ve eski `.ai-office` klasörünü içine kopyala. Ardından `kur.cmd` dosyasını çalıştır. Görevlerin ve ajan ayarların `.ai-office` ile taşınır.

## Sorun giderme

| Belirti | Çözüm |
| --- | --- |
| Bu bilgisayarda kurulu değil veya hesabına giriş yapılmamış | `hesap-bagla.cmd` dosyasını çalıştır, sonra **Durumu yeniden oku**. |
| Ortamda izin verilmeyen değişken var | API anahtarı veya özel adres tanımlı. Ücretli kullanıma yol açabileceği için o değişken kaldırılmadan çalışmaz. |
| Codex hesabında kredi bulunmadığı doğrulanamadı | Hesapta kredi varsa limit dolunca kendiliğinden harcanabilir. AI Office bu durumda Codex’i çalıştırmaz. |
| Oturum açık değil | AI Office penceresinde Enter tuşuna bas. |

## Koşullar

AI Office bağımsız bir projedir. Anthropic veya OpenAI tarafından yapılmadı, onaylanmadı ve desteklenmez. Kendi hesabının [Anthropic](https://code.claude.com/docs/en/legal-and-compliance) ve [OpenAI](https://openai.com/policies/) koşullarına uymak senin sorumluluğundadır. Hesabını başkasıyla paylaşma ve AI Office’i başkalarına kendi hesabın üzerinden hizmet olarak sunma.
