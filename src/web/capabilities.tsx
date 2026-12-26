import { toolless } from "../server/providers/adapter.ts";

type Access = "Açık" | "Onayınla" | "Kapalı";

// Ajanların neyi yapabildiği tek yerde anlatılır. Dosya ve komut satırları, bağdaştırıcının gerçek sınırından okunur.
const items: { title: string; access: Access; text: string }[] = [
  { title: "Yerel JavaScript aracı", access: "Açık", text: "Tüm ajanlar JSON biçimlendirebilir ve metni ölçebilir. Test yetkili ajanlar görev metni üzerinde hesaplama ve JavaScript testi yapabilir. Sonuç kalite kontrolüne ve teslime aktarılır." },
  { title: "Yazılı işler", access: "Açık", text: "Plan, taslak, analiz, inceleme ve metin olarak kod. Gerçek modda önce hesabını teyit edersin." },
  { title: "Kalıcı silme ve yetki genişletme", access: "Onayınla", text: "Her işlem Onaylar ekranında ayrı ayrı kararını bekler." },
  { title: "Dışarı ileti gönderme", access: "Onayınla", text: "Yalnızca biten görevden, metnin tamamını görüp onayladığında bir kez gider." },
  { title: "Zamanı gelen gerçek işi başlatma", access: "Onayınla", text: "Sen yokken ek ücret ayarı doğrulanamadığı için iş kaydedilir ve başlatmanı bekler." },
  {
    title: "Bilgisayarındaki dosyaları okuma ve değiştirme", access: toolless.files ? "Açık" : "Kapalı",
    text: "Codex’in Windows yalıtımı klasör dışındaki dosyaları okumayı engellemiyor, Claude Code’un Windows’ta yalıtımı yok. Ajan yalnızca AI Office’e yazdığın metni görür.",
  },
  {
    title: "Windows komutları ve kurulu programlar", access: toolless.commands ? "Açık" : "Kapalı",
    text: "Windows komutları ve bilgisayarda kurulu programlar için doğrulanmış işletim sistemi yalıtımı gerekir.",
  },
  { title: "Blender ile 3D model kurma", access: "Açık", text: "Ajan yalnızca sahnenin ölçülerini ve malzemelerini yazar. Uygulama tarifi denetler ve bu bilgisayardaki Blender’ı kendi sabit betiğiyle, ağsız çalıştırır. Yalnızca 3D araç verilen ajanlar kullanır." },
  { title: "Web araması, görsel, şema ve hesabındaki araçlar", access: "Onayınla", text: "Yalnızca ajana verilen ücretsiz MCP araçları kullanılır. Uygulama her çağrıda gönderilecek metni gösterip sorar. Okuma araçları için istersen sormadan kullanımı seçersin. Canva gibi hesaplarında değişiklik yapan araçlar her seferinde sorar." },
  { title: "İnternette serbest gezinme", access: "Kapalı", text: "Ajan bağlı araçların dışında internete çıkamaz. Güncel bilgiyi web araması aracıyla bulur veya göreve sen eklersin." },
  { title: "Ücretli kullanım", access: "Kapalı", text: "API anahtarı, ek kredi ve otomatik satın alma hiçbir ayarla açılmaz." },
];

export function Capabilities() {
  return (
    <section>
      <h2>Ajanlar ne yapabilir?</h2>
      <ul className="rows">
        {items.map((item) => (
          <li key={item.title}>
            <div><p><strong>{item.title}</strong></p><p className="hint">{item.text}</p></div>
            <span className="access" data-access={item.access}>{item.access}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
