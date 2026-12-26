import type { Provider } from "../providers/policy.ts";

export interface Recommendation {
  provider: Provider;
  // Karşılaştırmalar çelişiyor veya fark küçük. Model ve efor seçimi daha belirleyicidir.
  close: boolean;
  reason: string;
}

const claude = (reason: string, close = false): Recommendation => ({ provider: "claude", close, reason });
const codex = (reason: string, close = false): Recommendation => ({ provider: "codex", close, reason });

// İki sağlayıcının benzer güçteki modelleri için genel eğilimdir, bu ofiste ölçülmedi. Dayanak: docs/03_Ajan_Organizasyonu.md
// Panel de kullandığı için bu dosya Node modülü içe aktarmaz. Kurulum rolleri kimliğiyle, katalog uzmanları adıyla yazılır.
export const recommendations: Record<string, Recommendation> = {
  "genel-mudur": codex("Plan sabit bir şemaya uyar, tanımı net iş", true),
  "proje-yoneticisi": claude("Dağınık hedefi plana çevirme ve açık anlatım"),
  "is-analisti": claude("Belirsiz isteği netleştirme ve gereksinim yazımı"),
  "maliyet-analisti": codex("Hesap ve tablo ağırlıklı, tanımı net iş", true),
  "yazilim-mimari": claude("Seçenek tartma ve gerekçeli teknik karar"),
  "frontend-developer": codex("Tanımı net arayüzü hızlı kodlama", true),
  "backend-developer": codex("Sözleşmesi belli servisi hızlı ve az tokenla yazma"),
  "database-engineer": codex("Kuralları belli şema, SQL ve göç yazımı"),
  "qa-engineer": codex("Koşulları test durumuna ve koda çevirme", true),
  "security-engineer": claude("Bağlamı geniş okuma ve riski açıklama", true),
  "devops-engineer": codex("Adımları belli betik ve otomasyon", true),
  "code-reviewer": claude("Çoğu Codex’le yazılan koda ikinci bir göz"),
  "ui-ux-designer": claude("Akış, arayüz metni ve tasarım gerekçesi", true),
  "grafik-tasarimci": codex("Ölçülü SVG ve 3D sahne tarifi", true),
  "marka-yoneticisi": claude("Doğal dil, ton ve marka sesi"),
  "rakip-analisti": codex("Kaynakları aynı ölçütlerle tabloya dökme", true),
  "seo-uzmani": codex("Teknik kontrol ve yapılandırılmış veri", true),
  "sosyal-medya-uzmani": claude("Kanala göre doğal ve kısa metin"),
  "satis-uzmani": claude("İkna edici, doğal teklif ve e-posta dili"),
  "icerik-ureticisi": claude("Akıcı ve doğal uzun metin"),
  "Ürün Yöneticisi": claude("Problemi netleştirme ve önceliklendirme"),
  "Veri Analisti": codex("Hesap, SQL ve yeniden üretilebilir kod"),
  "Araştırma Editörü": claude("Çelişen kaynakları özenle özetleme", true),
  "Mobil Uygulama Uzmanı": codex("Tanımı net uygulama kodu", true),
  "Makine Öğrenmesi Mühendisi": codex("Deney kodu ve değerlendirme adımları", true),
  "Oyun Tasarımcısı": claude("Yaratıcı fikir ve anlatım"),
  "3D Teknik Sanatçı": codex("Ölçü ve koordinat hesabı", true),
  "Dönüşüm Uzmanı": claude("Kullanıcı davranışını yorumlama ve metin", true),
};

const lower = (value: string) => value.toLocaleLowerCase("tr");
const byName = new Map(Object.entries(recommendations).map(([key, item]) => [lower(key), item]));

// Kullanıcının kendi eklediği rol için öneri yoktur.
export const recommendationOf = (agent: { id: string; name: string }): Recommendation | null =>
  (Object.hasOwn(recommendations, agent.id) ? recommendations[agent.id]! : byName.get(lower(agent.name))) ?? null;
