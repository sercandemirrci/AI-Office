# 13 Kabul raporu

**Tarih** 25 Aralık 2026 · **Kapsam** Faz 01–11, Windows yerel sürüm

**Sonuç: demo, yerel özellikler ve hesap teyidiyle gerçek çalışma kabul edildi.** Faz 11’de gerçek mod koşulluydu. Aynı gün kullanıcının izniyle yapılan 8 istekli deneme koşulu kaldırdı. [Deneme sonucu](11_Proje_Durumu.md#gerçek-kullanıma-geçiş-sonucu) Dosya, komut ve internet erişimi kapalıdır.

## Kullanım senaryoları

Senaryolar [proje kapsamından](01_Proje_Kapsami.md#kullanım-senaryoları) alındı.

| Senaryo | Demo | Gerçek mod |
| --- | --- | --- |
| K-01 Genel Müdür’e iş verme | Geçti | Gerçek modelle geçti. Tek bir plan denendi ve tek adımlıydı. |
| K-02 Belirli uzmanla çalışma ve görüşme | Geçti | Uzmana verilen iş iki sağlayıcıda gerçek modelle geçti. Görüşme sahte istemciyle geçti. |
| K-03 İşi Kanban, kayıt ve ofisten izleme | Geçti | Aynı ekranlar ve kayıtlar kullanılır. |
| K-04 Kritik işlemi denetleme ve acil durdurma | Geçti | Sahte istemciyle geçti. Gerçek süreç ağacının kapanışı ayrıca sınandı. |
| K-05 Ertesi gün devam etme | Geçti | Yarıda kesilen gerçek görev yeniden açılışta devam ettirildi ve tamamlandı. |
| K-06 Ek ücret olmadan çalışma | Geçti | İstek sınırı gerçek denemede işi durdurdu, ücret belirtisi görülmedi. Dolu kota ve ücret uyarısı sahte istemcilerle geçti. |
| K-07 Ofisi düzenleme | Geçti | Aynı yönetim ekranları kullanılır. |
| K-08 Zamanlanan iş ve sonucu | Geçti | İş zamanı gelince kaydedilir, kullanıcı başlatır. |

## Faz 11 denetimleri

| Kabul koşulu | Sonuç |
| --- | --- |
| Geçersiz tarayıcı kaynağı | **Geçti.** Kayıtlı bütün API yolları yabancı adres, yabancı kaynak, başka yerel sayfa, oturumsuz istek, diğer modun çerezi ve hatalı CSRF anahtarıyla denendi. Hiçbiri kayıt değiştirmedi. |
| Yanlış proje erişimi | **Geçti.** Başka projenin kaydına giden istekler 404 döndü. |
| Kapsam dışı Windows yolu | **Geçti.** Sürücü, ağ, aygıt, üst klasör, kısa ad ve gizli akış yazımları hem kullanıcıdan hem model planından reddedildi. Panel adresiyle de dosyalara çıkılamadı. |
| Junction | **Bulunan açık düzeltildi, geçti.** Veri klasöründeki bağlantı artık izlenmiyor, hedefindeki dosyalara dokunulmuyor. |
| İzinsiz komut | **Geçti, sahte istemcilerle.** Araç kullanmaya başlayan Claude Code veya Codex ilk olayda durduruldu ve yeni hesap teyidine kadar kilitlendi. |
| Modelden gelen yetki isteği | **Geçti.** Fazla yetki, yazma alanı, bilinmeyen rol ve süre isteyen planlar reddedildi. Yanıttaki talimat metni ajanı, onayı veya gönderimi değiştirmedi. |
| Durdurma ve süreç çökmesi | **Geçti.** Uygulama yük altındayken rastgele anlarda 300’den fazla kez zorla kapatıldı. Kesinleşen hiçbir kayıt kaybolmadı, yarım iş kendiliğinden yinelenmedi, verilmiş durdurma emri korundu. |
| Geri yükleme | **Geçti.** Panelden seçilen yedek yeniden açılışta geldi, kuyruk durdurulmuş açıldı ve önceki veriye dönülebildi. |
| 1.000 görevle hız | **Geçti.** Görev listesi API’si 30’ar ölçümlük turlarda p95 **31–55 ms**. Hedef 500 ms. Görev ekranı yaklaşık 0,1 saniyede açıldı. |
| Engelli yeteneklerin gösterilmesi | **Geçti.** Ayarlar ekranındaki **Ajanlar ne yapabilir?** bölümü açık, onaya bağlı ve kapalı yetenekleri nedenleriyle listeler. |

Son tur: `npm test` 127/127, `npm run test:ui` 18/18, tür kontrolü ve derleme geçti. Aynı tur, bilgisayar Node `26.15.1` sürümüne güncellendikten sonra da geçti.

## Bulunan ve düzeltilen sorunlar

| Sorun | Etkisi | Düzeltme |
| --- | --- | --- |
| Veri klasöründeki junction izleniyordu. | Açılıştaki dosya denetimi, bağlantının gösterdiği klasördeki dosyaları AI Office’in içine taşıyabiliyordu. | Her dosya işleminden önce yol denetleniyor. Yalnızca bağlantının kendisi kenara alınıyor. |
| Veri klasörü geniş izinleri devralıyordu. | Bu bilgisayardaki diğer hesaplar ve Codex’in yalıtım hesapları görevleri okuyup değiştirebilirdi. | Uygulama açılışta `.ai-office` klasörünü yalnızca kullanıcının hesabına, sisteme ve yöneticilere açıyor. |
| Klasöre düşen tek bir yabancı dosya açılışı engelliyordu. | Windows’un oluşturduğu `desktop.ini` gibi bir dosya AI Office’i açılmaz hâle getirebiliyordu. | Yabancı dosya incelemeye taşınıyor. Bozuk yedek bildirimi de yalnızca o yedeği listeden düşürüyor. |
| Uzun kuyruk her yeni işi yavaşlatıyordu. | 1.000 görevi kaydetmek 59 saniye sürdü. | Kuyruk tek sorguyla taranıyor. Aynı kayıt 6,4 saniyeye indi. |
| Görev listesi geçmişle birlikte yavaşlıyordu. | Aynı testte 1.000 görevde p95 171 ms idi. | Eksik veritabanı dizinleri eklendi, p95 31 ms oldu. |
| Codex’in araç olayı yalnızca iş bitince denetleniyordu. | Araç kapatma ayarı bir istemci güncellemesiyle bozulursa komut önce çalışırdı. | Olaylar gelirken denetleniyor, ilk araç olayı süreci durduruyor. |
| Yarım kalan yedek silinmiyordu. | Silinmesi onaylanan bir yedek, çökme olursa listede görünmeden diskte kalabiliyordu. | Kalan parça açılışta kaldırılıyor. |

## Desteklenen çalışma biçimi

| Alan | Destek |
| --- | --- |
| Bilgisayar | Windows 11 x64, tek kullanıcı, tek bilgisayar |
| Çalışma ortamı | Node `26.15.1` ve npm `11.21.3` |
| Tarayıcı | Chromium tabanlı. Yalnızca Brave ile sınandı. |
| Claude Code | VS Code eklentisindeki istemci, Claude aboneliği, araçsız |
| Codex | VS Code eklentisindeki istemci, ChatGPT aboneliği, araçsız |
| Kapalı | Dosya ve komut erişimi, internet araması, görsel üretimi, API anahtarı, ek kredi, gözetimsiz gerçek çalışma |

## Günlük gerçek kullanım

Proje tesliminin tamamı **ZIP indir** düğmesiyle alınır. Eski görev ve projeleri **Görevi sil…** ve **Projeyi sil…** ile, Onaylar ekranında karar vererek silebilirsin.

1. Masaüstündeki **AI Office** kısayoluna çift tıkla. Panel tarayıcıda kendiliğinden açılır.
2. Claude ayarlarında kullanım kredilerinin, ChatGPT ayarlarında Codex otomatik yüklemesinin kapalı olduğuna bak.
3. **Kullanım ve hesap** ekranında kullanacağın hesabı teyit et. Teyit bir saat geçerlidir ve uygulama kapanınca düşer.
4. **Yeni görev** ile işi Genel Müdür’e veya doğrudan bir uzmana ver. Teyit yoksa iş bekler, kaybolmaz.
5. Bitince AI Office penceresini kapat. Pencere açık kaldıkça uygulama çalışır.

Bir uyarı çıkarsa uygulama sağlayıcıyı kendisi durdurur. Neden **Kullanım ve hesap** ekranında yazar.

Sınanmayan noktalar ve kalan engeller [proje durumunda](11_Proje_Durumu.md#açık-engeller) tutulur.
