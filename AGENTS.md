# AI Office geliştirme yönergeleri

- Proje sahibiyle kısa, anlaşılır Türkçe iletişim kur. Arayüz, kullanıcı raporları ve proje dokümanları Türkçe yazılır.
- Başlangıçta [proje durumunu](docs/11_Proje_Durumu.md) ve [karar kayıtlarını](docs/12_Karar_Kayitlari.md) oku. Yalnızca onaylı fazın işlerini yürüt. Yeni kapsam için proje sahibinin açık onayı gerekir. Depoya kişisel bilgi ekleme, paylaşmadan önce `npm.cmd run share:check` çalıştır.
- Windows yerel çalışmayı, bağımsız proje yapısını ve gerçek/demo veri izolasyonunu koru. Var olan kullanıcı değişikliklerini muhafaza et.
- Resmî Claude Code ve Codex araçlarıyla doğrulanmış abonelik oturumu kullan. Ücretli API anahtarlarını, ek kredi kullanımını, otomatik satın almayı ve kota atlatmayı devreye alma. Kimlik bilgilerini dosyaya, teste, loga veya görev girdisine ekleme.
- Model çıktısını güvenilmeyen girdi olarak doğrula. Dosya ve araç yetkilerini uygulama ve işletim sistemi sınırlarında uygula. Kalıcı silme, ücretli işlemler, canlıya yayın, harici mesaj gönderimi ve kritik değişiklikler için işleme özgü kullanıcı onayı gerekir. Ücretli sağlayıcı çalıştırma 0 TL profili kapsamında kapalıdır.
- Her faz sonunda [kabul kriterlerini](docs/10_Test_ve_Kabul_Kriterleri.md) çalıştır veya uygulanamayanları gerekçesiyle kaydet. Karar değişirse karar kaydını güncelle. Durum belgesine bulguları, test sonuçlarını ve sıradaki adımı yaz.
- Windows PowerShell’de `npm.cmd ci --ignore-scripts` ile kur, ardından `npm.cmd run typecheck`, `npm.cmd test` ve `npm.cmd run build` çalıştır. Derleme ve kullanıcı doğrulama adımları [Windows kurulumunda](README.md#windows-kurulumu).
