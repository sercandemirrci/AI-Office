# 04 Akıllı görev yönetimi

## İstekten plana

Kullanıcı proje, hedef, varsa öncelik ve teslim koşuluyla görev açar. Doğrudan atamada seçilen rol doğrulanır ve Genel Müdür çağrısı yapılmadan görev kuyruğa girer. Seçilen ajan Genel Müdür’ün kendisiyse görev doğrudan ona yaptırılmaz, planlanıp uzmanlara dağıtılır (K-053). Otomatik atamada Codex Genel Müdür'e kısa görev özeti, izinli rol kataloğu ve sınırlar verilir. Plan tek adımla çözülebilen işi tek adımda bırakır.

Plan, her adım için rol kimliği, amaç, kabul koşulu, zorluk, öncelik, bağımlılıklar, tahmini süre, veri ve araç ihtiyacı ile dosya yazma kapsamını içerir. Uygulama şemayı, aktif rolü, proje erişimini, kaynak sınırlarını ve bağımlılıkların döngüsüzlüğünü modelden bağımsız doğrular. Belirsiz hedef veya çelişkili gereksinim kullanıcıya netleştirme olarak döner. Serbest metin ya da hatalı plan çalıştırılmaz.

## Kuyruk ve kaynaklar

| Durum | Anlamı |
| --- | --- |
| Taslak / Planlanıyor | İstek kaydedildi veya Genel Müdür planı bekleniyor. |
| Sırada / Bağımlılık bekliyor | Ön koşullar, sağlayıcı, dosya kilidi veya çalışma sırası bekleniyor. |
| Kullanıcı / Onay / Kota / Bağlantı bekliyor | Açık engel ve varsa yeniden değerlendirme zamanı kaydedildi. |
| Başlatılıyor / Çalışıyor / Denetleniyor | Deneme kimliği ve çalışma izni ayrıldı, işlem başladı veya çıktı bağımsız kontrol ediliyor. |
| Durduruluyor / Kesildi | İşlem ağacı kapatılıyor veya önceki çalışma uzlaştırılmayı bekliyor. |
| Tamamlandı / Başarısız / İptal | Son durum ve sonuç raporu kayda geçti. |

Hazır işler öncelik ve yaşıyla sıralanır. Kuyruk yaşı düşük öncelikli işlerin sürekli ertelenmesini önler. Bir sağlayıcı için aynı anda en fazla bir aktif deneme vardır. Bu sınıra Genel Müdür, uzman, kalite kontrol ve bireysel görüşmeler dahildir. Bağımsız Codex ve Claude işleri, dosya kapsamları çakışmazsa paralel başlar.

Başlatma işlemi kuyruk kaydında deneme kimliğini, sağlayıcı slotunu ve dosya kilitlerini atomik ayırır. Kilitler proje kimliği ile çözümlenmiş Windows yolunu kullanır. Dizin kapsamı alt yollarla çakışır. Yazma alanı belirsizse proje için tek yazıcı uygulanır. Git işlerinde geçici dal ve çalışma ağacı ayrılır. Sonuç, kilit ve taban sürümü yeniden doğrulanarak uygulanır. Git dışındaki projelerde görev kopyası ve doğrulanmış dosya farkı kullanılır. [Dosya sınırları](06_Guvenlik.md)

## Devir ve kalite kontrolü

Bir adım yalnızca kabul edilmiş öncül çıktısını kullanır. Devir, tüm sohbeti taşımak yerine çıktı sürümü, kısa özet, dosya kimlikleri ve kalan koşulları taşır. Yüksek etkili işte bağımsız ajan veya uygun otomatik test kontrol yapar. Kontrol başarısızsa gerekçe üreticiye gider. Düzeltme ortak görev bütçesinden sayılır. Başarısız ve iptal edilen adımlar, bağımlı işleri engelli duruma alır.

Faz 05 deneyleri için önerilen başlangıç sınırları görev başına 6 plan adımı, adım başına ilk başlatma dahil 2 deneme, deneme başına 5 dakika ve üst görev için toplam 20 dakika aktif süredir. Planlama ve inceleme çağrıları da bütçeye girer. Aynı adımın otomatik düzeltmesi en fazla bir kez yapılır. Limitler pilot ölçümleriyle kesinleştirilir. Yetki, giriş, şema ve kota hatalarında kör yeniden deneme yapılmaz. Geçici altyapı hatasında bütçe içi gecikmeli tekrar uygulanır.

## Durdurma ve devam

1. Uygulama durdurma isteğini kalıcı kaydeder, yeni slot ayırmayı durdurur ve aktif denemeleri geçersiz kılar. Geç gelen olaylar görev sonucunu değiştiremez.
2. Çalıştırıcı resmî iptal mekanizmasını dener. Süre dolarsa yalnızca AI Office’in başlattığı süreç ağacını hedefler. İşlem kapanana veya yokluğu doğrulanana kadar kilit ve slot korunur.
3. Yeniden açılışta motor çalışma kimliği ve süreç kimliğini doğrular. Başlatma anındaki kesintinin sonucu belirsizse iş `Kesildi` olarak görünür. Harici etkisi belirsiz işlem otomatik yeniden çalıştırılmaz.
4. Devam ederken son doğrulanmış çıktı, plan sürümü ve yetkiler yeniden kontrol edilir. Sağlayıcı oturumu aynı proje ve izin kapsamındaysa kullanılabilir. Oturum kayıpsa kayıtlı denetim noktasından yeni deneme planlanır.
5. Kullanıcı acil durdurmayı kaldırana kadar bekleyen, zamanlanmış ve yeni işler başlamaz.

Her üst görev istek özeti, çalışan roller, adım durumları, süre, doğrulama, dosyalar, bilinen kullanım ve açık maddelerle tek teslim raporu üretir. Belirsiz kota ve kesintiler raporda görünür. Harici teslimler [onay politikasına](06_Guvenlik.md) uyar.

## Zamanlama ve bildirim

Zamanlanan görev, projesi ve saat dilimiyle kaydedilir. Başlangıç saat dilimi Windows ayarından alınır ve panelden değiştirilebilir. Her planlanan çalışma zamanına benzersiz kayıt atanır. Uygulama kapalıysa veya bilgisayar uyuyorsa, yeniden açılışta kaçırılan işler gösterilir. Varsayılan telafi kuralı son kaçırılan çalışmayı en fazla bir kez sıraya eklemektir. Kullanıcı telafiyi kapatabilir. Sıraya alınan iş aynı izin, kota, zaman aşımı ve acil durdurma denetimlerinden geçer.

| Durum | Davranış |
| --- | --- |
| Tekrar | Bir kez, her gün, hafta içi, seçilen günler veya ayın bir günü. Ayda o gün yoksa son gün kullanılır. |
| Yaz saati | Atlanan saat ileri kayar. İki kez yaşanan saatte iş bir kez çalışır. |
| Beş dakikaya kadar gecikme | Zamanında çalışmış sayılır. |
| Kaçırılan çalışma | Her biri kayda geçer. Telafi açıksa yalnızca sonuncusu sıraya girer. |
| Önceki çalışma sonuçlanmadı | Yeni iş eklenmez, çalışma **Atlandı** olarak kaydedilir. Bekleyen işler birikip kotayı tüketmez. |
| Ajan kapalı | Görev açılmaz ve nedeni bildirilir. |
| Duraklatılan zamanlama veya arşivdeki proje | Geçen zamanlar kaçırılmış sayılmaz. |
| Gerçek mod | Görev kaydedilir ve bildirilir. Kullanıcı görevi açıp başlatana kadar model isteği gönderilmez. |

AI Office kapalıyken hiçbir iş başlamaz. Uygulama bilgisayarı uykudan uyandırmaz ve Windows ile birlikte kendiliğinden açılmaz.

Teslim, hata, soru, kesinti, kota, ek ücret belirtisi, onay ve kaçırılan çalışma panelde bildirim oluşturur. Kota beklemesi görev başına değil, sağlayıcı başına bir kez bildirilir. Kullanıcı isterse panel önde değilken Windows bildirimi de gösterilir. Bu bildirim kilit ekranında görünebileceği için görev metnini içermez. Dış bildirim kanalı kullanıcı seçerse ve işlem için gerekli onay varsa kullanılır. Aynı olay yeniden işlendiğinde ikinci bir bildirim oluşturulmaz.
