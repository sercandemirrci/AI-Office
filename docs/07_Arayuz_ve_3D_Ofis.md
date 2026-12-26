# 07 Arayüz ve 3D ofis

## Referans incelemesi

24 Aralık 2026’da fatihd.mov kılavuzu ve yayımlanmış Markdown kurulum yönergesi incelendi. Kılavuz çalışanı bir Claude Code çalışma klasörüyle eşliyor. Küçük bir Node sunucusu görevi etkileşimsiz Claude Code’a iletiyor, JSON olaylarını SSE ile panele taşıyor ve görev geçmişini dosyaya yazıyor. Genel Müdür otomatik atama yapıyor. Doğrudan atama, kota tüketmeyen demo ve isteğe bağlı 3D de tarif ediliyor. Kurulum belgesi, kullanıcının makinesinde kod üretilmesini anlatıyor. İnceleme yayımlanan tasarımı kapsıyor. [Kılavuz](https://fatihd.mov/ajan-ofisi.html), [Kurulum yönergesi](https://fatihd.mov/assets/downloads/ajan-ofisi/ajan-ofisi-kur.md)

AI Office yerel panel, doğrudan görev verme ve tek yönlü olay akışı ilkelerini kullanır. Her rol proje klasöründen bağımsız bir kayıttır. Görev motoru iki sağlayıcıyı, bağımlılıkları, dosya kapsamlarını ve kalıcı onayı işler. Basit JSON geçmişi yerine SQLite üzerinde yeniden açılabilir görevler ve ayrı demo deposu kullanılır. Otomatik dosya değişiklikleri için doğrulanmış proje sınırı aranır. Görsel yerleşim, karakterler ve materyaller AI Office için özgün tasarlanır.

## Türkçe yönetim paneli

| Ekran | İçerik ve işlem |
| --- | --- |
| Genel bakış | Aktif işler, bekleyen kota ve onaylar, son teslimler, Genel Müdür'e hızlı görev |
| Ofis | 2D/3D geçişi, oda ve ajan seçimi, rol, anlık durum ve görev ayrıntısı |
| Ajanlar ve departmanlar | Rol, sağlayıcı, beceri, çalışma kuralı, araç, yetki ve geçmiş yönetimi. Kartta sağlayıcı önerisi. **Tümünü geçir** menüsüyle arşiv dışındaki ajanları önerilene, Codex’e veya Claude Code’a geçirme |
| Projeler ve hafıza | Proje ayarları, kaynak klasörü, kararlar, ilgili görevler ve arama |
| Görevler ve Kanban | Yeni görev, doğrudan atama, öncelik, arama, durum ve ajan süzgeçleri, canlı izleme, revizyon ve karttan silme onayı |
| Görev ayrıntısı | Canlı kayıt, bağımlılıklar, çıktı dosyaları, kullanım özeti, teslim raporu ve sonucu onayla dışarı gönderme |
| Ajan görüşmesi | Seçilen ajana bireysel mesaj ve aynı proje içindeki görüşme geçmişi |
| Kullanım ve kota | Sağlayıcı bazında kaynak, ölçüm saati, bekleme nedeni, yerel kullanım ve tahmini reset |
| Onaylar ve arşiv | Onay ön izlemesi, karar geçmişi, proje ve göreve göre rapor ve dosya arşivi |
| Zamanlama | Tekrarlanan işler, sıradaki zaman, duraklatma, son ve kaçırılan çalışmalar |
| Bildirimler | Teslim, hata, soru, kota, onay ve zamanlama bildirimleri, isteğe bağlı Windows bildirimi |
| Ayarlar | Sağlayıcı bağlantısı, veri izinleri, dış bağlantılar, çalışma sınırları, görünüm ve yedekler |

**Tüm işlemleri durdur** düğmesi her ana ekrandan erişilebilir. Durdurma sonrasında kalan süreçlerin kapanış durumu görünür. Gerçek veya demo modu başlıkta sürekli gösterilir.

Kenar çubuğunu AI Office logosunun yanındaki simgeyle gizleyebilirsin. Yeniden açma düğmesi üst çubukta görünür. Masaüstünde bu tercih tarayıcıda saklanır. Dar ekranda menü soldan açılır ve bir sayfa seçince kapanır.

Ofiste masayı, karakteri, etiketi veya **Ajan seç** listesini kullan. Ajan penceresini gizlersen küçük düğmeden geri açabilirsin. Çarpı, Esc veya pencere dışına tıklama ayrıntıyı kapatır. Hareket efektleri kapalıyken geçiş anında olur.

Sağ alttaki **Hızlı görüşme** son seçtiğin ajanla açılır. Ajanı buradan da değiştirebilir ve genişletme simgesiyle **Görüşme** sayfasına geçebilirsin. İki görünüm aynı proje geçmişini ve kota denetimini kullanır. Pencereyi açmak model isteği göndermez.

## Görsel dil

Panel, gece ışıkları yanan cam bir ofis gibi kurulur. Stil dosyaları `src/web/style` klasöründedir.

- **Zemindeki ışıklar.** Yazılım, Yönetim, Tasarım ve Pazarlama’nın birer rengi vardır. Işıkların yeri ofis planıyla aynıdır. Bir departmanda iş sürerken ışığı parlar, ofis boşken durur. Aynı renk odada, ajan portresinde ve departman kutusunda da kullanılır.
- **Cam yüzeyler.** Paneller zemini geçirir. Bulanıklaştırma yalnızca başlık, menü, pencere ve ajan panelinde vardır, kartlarda ekran kartını yormamak için kullanılmaz.
- **Portreler.** Her ajanın yüzü 3D karakterinden üretilir ve bütün ekranlarda aynıdır. Süs sayılır, ad ve durum hep yanında yazar.
- **Hareket.** Yeni içerik yerine yerleşir, durumu değişen kart Kanban’da yeni sütununa kayar, süren işin çizgisi akar. Biten ve bekleyen iş durur.
- **Yazı tipi.** Mona Sans yerel dosyadan yüklenir, panel dışarıya istek göndermez.
- **Okunabilirlik.** Durum rengin yanında her zaman metinle verilir. Yazı kontrastı, bütün ışıklar en parlak hâldeyken de WCAG AA sınırını geçmelidir.

### Temalar

**Ayarlar > Görünüm > Tema** altında altı tasarım bulunur. Seçim hemen uygulanır ve tarayıcıda hatırlanır. **Renk modu** (Windows ayarı, Açık, Koyu) ayrı seçilir ve her temada çalışır. Yukarıdaki görsel dil varsayılan **Cam ofis** temasını anlatır. Diğer temalar yüzeyi, yazı tipini ve yerleşimi değiştirir. Ekranların içeriği ve işlevleri aynı kalır.

| Tema | Tasarım | Açık / koyu |
| --- | --- | --- |
| Cam ofis | Saydam paneller, zeminde departman ışıkları | Gündüz / gece camı |
| Gazete | Serifli yazı, çizgiyle ayrılan bölümler, geniş ekranda üstte yatay menü | Somon kâğıt / koyu mürekkep |
| Terminal | Tek genişlikli yazı, kesik çizgili çerçeveler, sık satırlar | Yeşil çizgili yazıcı kâğıdı / kehribar ekran |
| Afiş | Kalın çizgi, sert gölge, büyük başlıklar | Sarı ve mercan / mor ve pembe |
| Plan | Izgara zemin, köşe işaretleri, geniş ekranda altta komut çubuğu | Beyaz çizim kâğıdı / mavi ozalit |
| Kil | Yuvarlak, kabarık ve yumuşak yüzeyler | Açık adaçayı / koyu yeşil |

Yazı tipleri yerel dosyadan veya Windows’tan gelir. Dar ekranda bütün temalar aynı çekmece menüyü kullanır. 3D ofisin ışığı temaya göre değil renk moduna göre değişir.

**Ayarlar > Görünüm** bölümünde ayrıca **Hareket ve saydamlık** seçilir. Hareket ve saydamlık Windows’ta kapalı olsa da panelde açık başlar. **Windows ayarı** seçilirse panel sisteme uyar. **Kapalı** seçilirse animasyonlar durur, karakterler yürümeden yer değiştirir ve Cam ofis temasının panelleri düz renk olur.

## 3D ofis tasarımı

- Ofisin çevresinde ağaçlı yollar, yeşil alanlar, teraslı binalar ve kiremit çatılı evler bulunur. Koyu temada sokak ve bahçe lambaları yolları aydınlatır. Bazı pencereler yanar. Araçlar sokak lambalarının altından geçerken aydınlanır ve farları asfalta yansır. **Hareket ve saydamlık** kapalıyken araçlar durur.
- Ortografik kamera dikdörtgen ofisi köşeden gösterir. Dört hazır açıda dış kaidenin sağ ve sol uçları aynı hizadadır. Döndürme düğmeleri komşu köşeye geçer. Ajan penceresi sahnenin üzerinde açılır, kamera ve sahnenin boyutu korunur. Q ve E tuşlarıyla veya sağ fare tuşuyla ara açılar seçilebilir. **Baştan göster** tüm binayı yeniden ortalar.
- İnsan formunda, stilize ve iskelet animasyonlu karakterler. Her karakterin ad/rol/durum etiketi vardır. Ortak animasyon seti yürüme, oturma, çalışma ve beklemeyi kapsar. Karaktere tıklama görev ayrıntı panelini açar. Klavyeyle aynı detaya ajan listesinden erişilir.
- Kamera fare ve klavye ile yakınlaşabilir, uzaklaşabilir, kayabilir ve dönebilir. Kullanıcı başlangıç görünümüne dönebilir. Panelde hareket kapalıyken otomatik yürüyüş veya kamera hareketi yerine durum etiketi kullanılır.
- Karakter, görev durumu değiştiğinde tanımlı yürüme noktalarından masasına veya toplantı alanına gider. Çalışırken çalışma animasyonu, sırada veya kotada bekleme animasyonu gösterilir. Teslim ve hata kısa etiketle görünür. İş hareketleri gerçek görev kaydından türetilir ve görev tetiklemez. Boştaki ajanların kısa molaları yalnızca görünüştür.

Sahne paketleri yerelden yüklenir. Ortak mobilyalarda tekrar kullanılan geometri, dokularda boyut bütçesi, düşük kalite ayarı ve görünmeyen sahnede duraklayan çizim döngüsü kullanılır. 3D paketi yalnızca ofis açılınca yüklenir. WebGL açılamazsa veya kullanıcı tercih ederse 2D görünüm aynı durum ve eylemleri sunar. Pilot performans hedefleri [test planında](10_Test_ve_Kabul_Kriterleri.md) ölçülür.

### Görev durumu ve karakter

| Görev kaydı | Yer | Hareket |
| --- | --- | --- |
| Çalışıyor | Kendi masası, ekranı yanar | Klavyede çalışır |
| Kontrolde | Kontrol odası | Belgeyi inceler |
| Seni bekliyor, Hesap teyidi bekliyor | Kendi masası | El kaldırır |
| Toplantı turunda konuşma sürüyor | Görüşme odası | Masada veya çevresinde yer alır |
| Sırada, Önceki adımı bekliyor, Kota bekliyor, Kesildi, Engellendi | Kendi masası | Bekler |
| Boşta | Kendi masası, arada mola yeri | Oturur, okur, gerinir veya kısa bir mola verir |
| Teslim etti, Hata aldı | Kendi masası | Bir kez kısa hareket. Etiket en çok 10 dakika kalır |

Görüşme odası başlangıçta boştur. Yalnızca sen toplantı başlattığında veya bir toplantı turu gerçekten yürürken dolar. Hesap teyidi, onay veya kota bekleyen tur ekibi odaya toplamaz. Kontrol odası doluysa karakter masasında kalır, durumu etiketinde görünür. Karakter kayıttan geride kalabilir, etiket her zaman kayıttaki durumu gösterir. Kapalı ajanın masası boştur. Yeni eklenen veya departmanı değişen ajan boş masalardan birini alır. Boş masa kalmazsa ajan yalnızca listede ve 2D görünümde bulunur.

### Boştaki ajanların molası

Ajan kahve alır, bir arkadaşıyla sohbet eder, kendi odasının panosuna bakar veya kanepede dinlenir. Kurallar `src/web/office3d/breaks.ts` dosyasındadır.

- Aynı anda en çok üç kişi masasından uzaktadır. İki kalkış arasında 7–16 saniye geçer ve dönen ajan en az 80 saniye yeniden kalkmaz.
- Etiket molada da **Boşta** yazar. Mola görev kaydını, kotayı veya bildirimleri etkilemez.
- İş gelen ajan molasını hemen bırakır ve biraz hızlı yürüyerek yerine geçer.

### Kullanım

| İşlem | Fare | Klavye |
| --- | --- | --- |
| Kaydırma | Sürükleme | Ok tuşları |
| Yakınlaştırma | Tekerlek | `+` ve `-` |
| Döndürme | Sağ tuşla veya Shift ile sürükleme | `Q` ve `E` |
| İlk görünüm | **Baştan göster** | `Home` |

Ofis, ekran kartı hızlandırması varsa 3D, yoksa 2D açılır. Görünüm ve kalite seçimi tarayıcıda hatırlanır. Koyu temada ofis akşam ışığıyla görünür. Modellerin nasıl üretildiği [araç belgesindedir](../tools/office3d/README.md).

## Genel toplantı

**Ofis** ekranındaki Görüşme Odası üzerinde **Toplantı başlat** düğmesi bulunur. 2D görünümde aynı işlem sayfanın üstündedir. Etkin çalışanlar hangi katta olursa olsun davet edilir. İlk dört kişi masaya oturur, diğerleri çevresinde ayakta durur. Katılım göstergesi yürüyüşün ilerleyişini gösterir. **Yürüyüşü atla** ile doğrudan odaya geçilebilir.

Ekip toplanırken henüz sağlayıcı çağrısı yapılmaz. Toplantı sohbet olarak yürür: **Ofise seslen** alanına soru yazılır, yanıtlar konuşanın yüzü ve adıyla baloncuk olarak gelir.

| Kim konuşur | Nasıl seçilir |
| --- | --- |
| Muhatap | Konu, sorudaki kelimelerden bulunur. Bir kişinin veya birimin adı geçiyorsa ona gider. **Kime** listesinden elle de seçilir. Konusu belli olmayan ilk soruyu Genel Müdür, devam sorusunu son muhatap yanıtlar. |
| İlgili kişiler | Alanı soruyla kesişen en çok iki kişi muhatabı dinler. Yeni bilgi, risk veya itirazı varsa ekler, yoksa söz almaz. |
| Söz verilen kişi | Muhatap yanıtında bir ekip arkadaşını `@Rol adı` ile çağırırsa o da konuşur. Soru başına bir kez olur. |

Soru yazılırken kimin yanıtlayacağı ve en çok kaç istek harcanacağı kutunun altında görünür. Seçim model isteği harcamaz. Sıradan bir soru en çok dört istektir. Söz almayan kişi için de istek harcanır. **Herkes** diye sorulursa her departmandan bir kişi konuşur. Konuşanlar aynı sorudaki önceki yanıtları ve sohbetin son dört sorusunu görür. **Soruyu durdur** bekleyen yanıtları iptal eder.

Pencereyi küçültmek veya odadan ayrılmak sürmekte olan işi durdurmaz. **Tur ayrıntıları** görev sayfasını açar. **Toplantılar → Toplantı geçmişi** üzerinden gündeme, konuşmacıya veya yanıt metnine göre arama yapabilirsin. Bu alan her sayfada on tur gösterir. Uzun yanıtların tamamı için **Tam tutanak** bağlantısını aç. İlgili görevin kalıcı silinmesi o turun tutanağını da kaldırır.

## Yönetim ve çalışma araçları

- **CEO paneli** seçili projedeki görev dağılımını ve teslim eğilimini gösterir. Gün aralığı grafiğe uygulanır. Onay sayısı ofis genelindedir. Kullanımda yalnızca raporlanmış token değerleri sayılır.
- **Sürümler** stüdyonun iki kaydını karşılaştırır. Tek dosyayı veya tüm çalışma setini geri almak için onay verildiğinde yeni sürüm açılır. Kaydedilmemiş taslak ayrı kalır. Git paketi ve ZIP çıktısı için sürüm yönetimini kullan.
- **Araştırma** üzerinden [Vikipedi](https://www.mediawiki.org/wiki/API:REST_API/Reference) ve [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) sorguları çalıştırılır. Gerçek modda düğmeye basınca sorgu metni seçilen servise gider. Özet ve bağlantıları incele, notlarını yaz. En çok sekiz kaynağı Markdown olarak indirebilir veya gizli proje kaydı olarak saklayabilirsin. Uzman değerlendirmesini başlatırsan seçili kaynaklar ve notlar göreve dahil olur. Demo araması örnek sonuç verir.
- **Ajanlar → Uzman kataloğu** bölümünden rol seçip bilgileri düzenleyerek yeni bir ajan oluşturabilirsin. Araç yetkileri ayrıca onaylanır.
- **Manzaralar** ile ofisin dört köşesine geçebilirsin. **Baştan göster** ilk kamera açısına döner. Ofis seviyesi ve rozetler proje kayıtlarından hesaplanır. Her 100 puanda bir seviye artar. Tamamlanan görev 10, tamamlanan toplantı turu ayrıca 5 ve kayıtlı sürüm 3 puan verir.

## Model, efor ve görüşme ayarları

- **Ajanlar → Model ve efor** ekranında sağlayıcıyı, modeli ve eforu seç. Varsayılan kapsam yalnız o sağlayıcının ajanlarıdır. **Tüm ekip** seçimi arşiv dışındaki ajanların sağlayıcısını ve kişisel model ayarlarını birlikte değiştirir. Uygulamadan önce etkilenecek kişi sayısı gösterilir. Ayarlar ajanla birlikte tüm projelerde geçerlidir.
- Tek bir kişi için **Ajanlar → Ajan adı → Bilgiler** alanını aç ve **Değişiklikleri kaydet** düğmesini kullan. Yeni bir ajan eklerken de seçim yapabilirsin. Ajan kartında ve görüşmede seçimi, sürüm geçmişinde eski ayarları görürsün.
- Mevcut ajanların [Claude Code](https://code.claude.com/docs/en/model-config) ayarı Haiku ve otomatik efor, [Codex](https://developers.openai.com/codex/models/) ayarı istemci varsayılanı ve düşük efor olarak korunur. Sağlayıcı değiştiğinde o sağlayıcının başlangıç ayarları gelir. Model listesi hesap erişimini doğrulamaz. Yüksek efor daha fazla süre ve kota kullanabilir. Başlamış denemeler korunur. Demo gerçek modele istek göndermez.
- **Enter** mesajı gönderir, **Shift + Enter** alt satıra geçer. Hızlı görüşme, Görüşme, ekip sorusu, ofis toplantısı, Genel Müdür'e görev ve yanıt, canlı revizyon alanları bu kısayolu kullanır. Kod, belge ve talimat düzenleyicilerinde Enter yeni satır ekler.
- **Toplantıyı bitir** düğmesi ekibi kendi masalarına gönderir. Bütün ekip yerleşince kısa molalar yeniden başlar. Hareket azaltılmışsa dönüş anında olur. Sürmekte olan turdan **Odadan ayrıl** ile çıkarsan konuşma arka planda devam eder.

## Prompt ve MCP ekranları

- **Ajanlar → Promptu gör** ajanın talimatını bölüm bölüm açar. Düzenleme ajan sayfasındadır.
- **Ajanlar → MCP bağlantıları** ofisin sunucularını gösterir. **Sına** bağlantıyı ve araç listesini yeniler, **Kaldır** aracı bütün ajanlardan alır. Hazır listede her aracı hangi ajanların kullanacağı yazar. **Hesabımla bağla** hizmetin giriş sayfasını yeni sekmede açar. Süresi dolan girişte **Yeniden giriş yap** görünür. **Anahtar gir** GitHub gibi anahtar isteyen hizmetler içindir. Gerçek modda **Kendi sunucunu ekle** kullanılabilir.
- Araç izni bekleyen görevde **Onaylar ekranında karar ver** bağlantısı görünür. Üretilen görsel görevde, görüşmede ve arşivde açılır. HTML içinde adıyla geçiyorsa canlı önizlemede ve ZIP teslimindeki sayfada da görünür. GLB, .blend ve .drawio dosyaları görevden, görüşmeden ve arşivden indirilir. Canva gibi hizmetlerde oluşan kaydın bağlantısı **Araç çağrıları** bölümünde açılır.

## Görev izleme ve revizyon

- **Görevler** ekranında başlık veya ajan adına göre ara. Görevi açarak çalışan ajanı, adımı ve süreyi izle. Birden çok adım varsa izlenecek adımı seçebilirsin. Sonuçlanan kartlardaki çöp kutusu, **Onaylar** ekranında o göreve özel silme isteği açar.
- **Canlı izle** ile sağlayıcının gönderdiği taslakları görebilirsin. Bazı istemciler yalnızca son çıktıyı iletir. Arayüzün görünmesi için ajandan HTML ve CSS iste. Demo modunda Frontend Developer’a doğrudan “Bir tanıtım sayfası oluştur” görevi verebilirsin.
- **Kaynağı düzenle** ile yerel değişiklikler önizlemeye yansır. **Telefon görünümü** çerçeveyi daraltır. Betikler, dış kaynaklar ve bağlantılar kapalıdır. Diğer biçimler metin olarak görünür.
- **Durdur ve revize et** çalışan denemeyi durdurur ve yeni talimatla aynı adımı sıraya alır. **Revizyon görevi aç** asıl teslimi koruyarak yeni görev oluşturur. Düzenlediğin metin yalnızca revizyonu gönderdiğinde ajana gider. Gerçek modda yeni deneme abonelik kotası kullanabilir.
