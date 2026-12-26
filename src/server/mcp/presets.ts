import { blenderTool, blenderUrl, sceneTool } from "../local/scene.ts";

// Panelde hazır gelen araçlar. Yalnızca 26 Aralık 2026'da ücretsiz çalıştığı görülenler bağlanabilir.

export interface ToolInfo {
  name: string;
  description: string;
  schema: Record<string, unknown>;
  // Sunucunun kendi beyanıdır. Hazır listede ise bu dosyada elle doğrulanmıştır.
  readOnly: boolean;
}

// acik: hesapsız. hesap: kullanıcı kendi ücretsiz hesabıyla tarayıcıda giriş yapar. anahtar: kullanıcının verdiği erişim anahtarı. yerel: bu bilgisayardaki program.
export type PresetKind = "acik" | "hesap" | "anahtar" | "yerel";

export interface Preset {
  id: string;
  kind: PresetKind;
  name: string;
  text: string;
  // Hem planlayana hem aracı kullanan ajana verilen seçim ölçütü.
  when: string;
  url: string;
  // Dolu ise bağlantı kurulamaz.
  closed?: string;
  // acik ve yerel türünde yalnızca buradaki araçlar gösterilir. Hesaplı türde liste sunucudan gelir, buradaki açıklamalar önceliklidir.
  tools: ToolInfo[];
  // Bağlanınca bu araçlar bu rollere verilir. Katalog rolleri adıyla yazılır.
  agents: string[];
  suggested?: string[];
  scopes?: string[];
  // Sonuçtaki bu adreslerin bağlantısı panelde açılabilir.
  pages?: string[];
  keyHint?: string;
}

const text = (description: string) => ({ type: "string", description });
const texts = (description: string) => ({ type: "array", items: { type: "string" }, description });
const tool = (name: string, description: string, properties: object, required: string[], readOnly = true): ToolInfo => ({
  name, description, schema: { type: "object", properties, required }, readOnly,
});

export const imagePreset = "gorsel";
export const imageTool = "flux1_schnell_infer";
export const diagramTool = "create_diagram";

export const presets: Preset[] = [
  {
    id: "blender", kind: "yerel", name: "Blender", url: blenderUrl,
    text: "Bu bilgisayardaki Blender ile 3D model kurar ve görüntüsünü alır. PNG, GLB ve .blend dosyası verir. Ağa çıkmaz, hesap istemez.",
    when: "3D model, ürün veya mekân görselleştirme, izometrik sahne, oyun nesnesi ya da web için GLB istendiğinde. Düz afiş, logo veya fotoğraf için kullanma.",
    tools: [blenderTool], agents: ["grafik-tasarimci", "3D Teknik Sanatçı", "Oyun Tasarımcısı"],
  },
  {
    id: imagePreset, kind: "acik", name: "Görsel üretimi (FLUX.1 schnell)", url: "https://evalstate-flux1-schnell.hf.space/gradio_api/mcp/",
    text: "Metinden görsel üretir. Hugging Face üzerinde herkese açık, hesapsız ve ücretsizdir. Günlük süre sınırı vardır, dolunca hata verir ve ücret almaz.",
    when: "Fotoğraf, illüstrasyon veya arka plan görseli gerektiğinde. Yazı, logo, ikon ve şema için kullanma, onları SVG olarak çiz.",
    tools: [tool(imageTool, "Metinden görsel üretir (FLUX.1 schnell). İstem İngilizce ve en çok 60-70 sözcük olmalıdır.", {
      prompt: text("Üretilecek görselin İngilizce tarifi, en çok 60-70 sözcük"),
      width: { type: "number", description: "Genişlik, 256-1024", default: 1024 }, height: { type: "number", description: "Yükseklik, 256-1024", default: 1024 },
    }, ["prompt"])],
    agents: ["ui-ux-designer", "grafik-tasarimci", "marka-yoneticisi", "sosyal-medya-uzmani", "icerik-ureticisi"],
  },
  {
    id: "web-arama", kind: "acik", name: "Web araması (Parallel)", url: "https://mcp.parallel.ai/mcp",
    text: "Webde arama yapar ve sayfaları okur. Hesapsız kullanım ücretsizdir, sınır dolunca bekletir ve ücret almaz.",
    when: "Güncel olgu, fiyat, rakip, mevzuat, tarih veya kaynak gerektiğinde. Genel bilgi, yaratıcı yazım ve kullanıcının verdiği bilgi için arama yapma.",
    tools: [
      tool("web_search", "Webde arama yapar, sayfa adresi ve ilgili alıntılarla döner.", { objective: text("Aranan bilgi, tek ve açık bir cümle"), search_queries: texts("2-3 kısa sorgu, her biri 3-6 sözcük. Alan adı için site:ornek.com") }, ["objective", "search_queries"]),
      tool("web_fetch", "Bilinen sayfaların içeriğini okur. Arama alıntısı yetmediğinde kullan.", { urls: texts("En çok 5 sayfa adresi"), objective: text("Sayfada aranan bilgi, en çok 200 karakter") }, ["urls"]),
    ],
    agents: ["rakip-analisti", "seo-uzmani", "icerik-ureticisi", "sosyal-medya-uzmani", "satis-uzmani", "marka-yoneticisi", "is-analisti", "maliyet-analisti", "security-engineer",
      "Araştırma Editörü", "Ürün Yöneticisi", "Dönüşüm Uzmanı"],
  },
  {
    id: "drawio", kind: "acik", name: "Şema çizimi (draw.io)", url: "https://mcp.draw.io/mcp",
    text: "Akış, mimari, veri modeli ve süreç şemalarını düzenlenebilir draw.io dosyası olarak çizer. draw.io hesapsız sunar.",
    when: "Akış, mimari, veri modeli, sıra veya süreç şeması teslimin parçası olduğunda. Üç kutudan az ilişki için metin yeter.",
    tools: [tool(diagramTool, "Mermaid metninden düzenlenebilir şema üretir. Sonuç projeye .drawio dosyası olarak kaydedilir. Yazım hatası varsa satırıyla bildirir.", {
      mermaid: text("Geçerli Mermaid tanımı: flowchart, sequenceDiagram, erDiagram, classDiagram, stateDiagram veya gantt"),
    }, ["mermaid"])],
    agents: ["yazilim-mimari", "is-analisti", "proje-yoneticisi", "database-engineer", "ui-ux-designer", "devops-engineer", "Ürün Yöneticisi"],
  },
  {
    id: "context7", kind: "acik", name: "Context7", url: "https://mcp.context7.com/mcp",
    text: "Yazılım kütüphanelerinin güncel belgelerini ve kod örneklerini getirir. Hesapsız kullanım sınırlıdır.",
    when: "Kod belirli bir kütüphanenin sürüme bağlı arayüzünü kullanacaksa ve doğru kullanımdan emin değilsen. Dilin temel özellikleri için kullanma.",
    tools: [
      tool("resolve-library-id", "Kütüphane adından Context7 kimliğini bulur. query-docs aracından önce kullanılır.", { query: text("Yanıtlanacak soru"), libraryName: text("Kütüphanenin adı") }, ["query", "libraryName"]),
      tool("query-docs", "Kütüphanenin belgelerini sorgular.", { libraryId: text("Context7 kimliği, örnek /vercel/next.js"), query: text("Aranan konu") }, ["libraryId", "query"]),
    ],
    agents: ["frontend-developer", "backend-developer", "database-engineer", "qa-engineer", "devops-engineer", "yazilim-mimari", "code-reviewer", "Mobil Uygulama Uzmanı", "Makine Öğrenmesi Mühendisi"],
  },
  {
    id: "microsoft-learn", kind: "acik", name: "Microsoft Learn", url: "https://learn.microsoft.com/api/mcp",
    text: "Resmî Microsoft belgelerinde ve kod örneklerinde arama yapar. Microsoft ücretsiz ve hesapsız sunar.",
    when: "Windows, PowerShell, .NET, SQL Server, Office veya başka bir Microsoft ürünü söz konusu olduğunda.",
    tools: [
      tool("microsoft_docs_search", "Resmî Microsoft belgelerinde arama yapar.", { query: text("Arama metni") }, ["query"]),
      tool("microsoft_docs_fetch", "Bir Microsoft Learn sayfasını metin olarak getirir.", { url: text("learn.microsoft.com adresi") }, ["url"]),
      tool("microsoft_code_sample_search", "Resmî Microsoft kod örneklerinde arama yapar.", { query: text("Arama metni") }, ["query"]),
    ],
    agents: ["devops-engineer", "backend-developer"],
  },
  {
    id: "deepwiki", kind: "acik", name: "DeepWiki", url: "https://mcp.deepwiki.com/mcp",
    text: "Herkese açık GitHub projelerinin yapısını ve belgelerini okur. Hesap istemez.",
    when: "Herkese açık bir GitHub projesinin nasıl çalıştığı, yapısı veya tasarım kararı sorulduğunda.",
    tools: [
      tool("read_wiki_structure", "Bir GitHub projesinin belge başlıklarını listeler.", { repoName: text("sahip/proje biçiminde ad") }, ["repoName"]),
      tool("ask_wiki_question", "Herkese açık bir GitHub projesi hakkında soru yanıtlar.", { repoName: text("sahip/proje biçiminde ad"), question: text("Soru") }, ["repoName", "question"]),
    ],
    agents: ["yazilim-mimari", "code-reviewer", "security-engineer"],
  },
  {
    id: "canva", kind: "hesap", name: "Canva", url: "https://mcp.canva.com/mcp", pages: ["canva.com", "canva.link"],
    text: "Kendi Canva hesabında tasarım oluşturur, arar, okur ve dışa aktarır. Ücretsiz hesap yeter. Marka kiti, yeniden boyutlandırma ve şablon doldurma Canva Pro ister.",
    when: "Kullanıcının sonradan Canva’da düzenleyeceği sunum, sosyal medya gönderisi, afiş veya broşür istendiğinde. Kod, logo veya tek başına görsel için kullanma.",
    scopes: ["profile:read", "design:meta:read", "design:content:read", "design:content:write", "folder:read", "asset:read", "asset:write"],
    tools: [
      tool("create-design", "Canva hesabında yeni ve düzenlenebilir bir tasarım oluşturur. brief alanına konu, amaç, tasarımda geçecek metnin tamamı, ton ve renkleri yaz. Tasarım hazır olunca bağlantısı döner.", {
        brief: text("Ne oluşturulacak: konu, amaç, geçecek metin, ton ve renk"), format: text("Biçim adı, örnek Instagram Post, Presentation, Flyer (Portrait A4)"), user_intent: text("Amacın kısa özeti"),
      }, ["brief"], false),
      tool("search-designs", "Hesaptaki tasarımları ada ve içeriğe göre arar.", { query: text("Arama metni") }, []),
      tool("read-design", "Bir tasarımın metnini, sayfalarını ve bilgilerini okur.", { design_id: text("Tasarım kimliği veya Canva bağlantısı") }, ["design_id"]),
      tool("export-design", "Tasarımı PDF, PNG, JPG veya PPTX olarak dışa aktarır ve indirme bağlantısı verir.", {
        design_id: text("Tasarım kimliği"), format: { type: "object", description: "Örnek: {\"type\":\"pdf\"}", properties: { type: text("pdf, png, jpg, pptx") }, required: ["type"] },
      }, ["design_id", "format"], false),
    ],
    agents: ["icerik-ureticisi", "sosyal-medya-uzmani", "grafik-tasarimci", "marka-yoneticisi", "satis-uzmani"],
    suggested: ["create-design", "generate-design", "create-design-from-candidate", "search-designs", "read-design", "get-design", "export-design"],
  },
  {
    id: "notion", kind: "hesap", name: "Notion", url: "https://mcp.notion.com/mcp", pages: ["notion.so", "notion.com", "notion.site"],
    text: "Kendi Notion çalışma alanında sayfa arar, okur ve oluşturur. Notion MCP ücretsiz planda da çalışır.",
    when: "Kullanıcı Notion’daki bir nota, plana veya belgeye başvurduğunda ya da sonucun Notion’a yazılmasını istediğinde.",
    tools: [
      tool("notion-search", "Çalışma alanında sayfa arar.", { query: text("Arama metni") }, ["query"]),
      tool("notion-fetch", "Bir Notion sayfasını okur.", { id: text("Sayfa adresi veya kimliği") }, ["id"]),
      tool("notion-create-pages", "Çalışma alanında yeni sayfa oluşturur.", { pages: { type: "array", items: { type: "object" }, description: "Oluşturulacak sayfalar" } }, ["pages"], false),
    ],
    agents: ["proje-yoneticisi", "is-analisti", "icerik-ureticisi", "Ürün Yöneticisi", "Araştırma Editörü"],
    suggested: ["notion-search", "notion-fetch", "notion-create-pages"],
  },
  {
    id: "miro", kind: "hesap", name: "Miro", url: "https://mcp.miro.com/", pages: ["miro.com"],
    text: "Kendi Miro panolarını okur ve panoya şema ekler. Ücretsiz planda günde 100 çağrı hakkı vardır.",
    when: "Kullanıcı bir Miro panosuna başvurduğunda veya çalışmanın Miro panosunda durmasını istediğinde. Bağımsız şema için draw.io yeter.",
    scopes: ["boards:read", "boards:write"],
    tools: [tool("context_get", "Bir panonun içeriğini okur.", { miro_url: text("Pano bağlantısı") }, ["miro_url"])],
    agents: ["ui-ux-designer", "is-analisti", "Ürün Yöneticisi", "Oyun Tasarımcısı"],
    suggested: ["context_get", "context_explore", "board_list_items", "diagram_create", "diagram_get_dsl", "doc_create"],
  },
  {
    id: "linear", kind: "hesap", name: "Linear", url: "https://mcp.linear.app/mcp", pages: ["linear.app"],
    text: "Kendi Linear çalışma alanındaki iş kayıtlarını okur ve oluşturur.",
    when: "Kullanıcı Linear’daki bir işe, projeye veya döngüye başvurduğunda ya da iş kaydı açılmasını istediğinde.",
    tools: [
      tool("list_issues", "İş kayıtlarını listeler.", { query: text("Arama metni") }, []),
      tool("get_issue", "Bir iş kaydını okur.", { id: text("Kayıt kimliği") }, ["id"]),
    ],
    agents: ["proje-yoneticisi", "qa-engineer"],
    suggested: ["list_issues", "get_issue", "list_projects", "list_teams", "create_issue", "save_issue"],
  },
  {
    id: "github", kind: "anahtar", name: "GitHub (salt okunur)", url: "https://api.githubcopilot.com/mcp/readonly", pages: ["github.com"],
    text: "Kendi GitHub depolarındaki dosya, sorun ve birleştirme isteklerini okur. Yazma araçları kapalı adrese bağlanır.",
    when: "Kullanıcının GitHub deposundaki koda, soruna veya birleştirme isteğine bakmak gerektiğinde.",
    keyHint: "GitHub > Settings > Developer settings > Fine-grained tokens bölümünden, yalnızca okuma izinli bir anahtar oluştur.",
    tools: [
      tool("get_file_contents", "Depodaki bir dosyayı veya klasörü okur.", { owner: text("Depo sahibi"), repo: text("Depo adı"), path: text("Dosya yolu") }, ["owner", "repo"]),
      tool("list_issues", "Depodaki sorunları listeler.", { owner: text("Depo sahibi"), repo: text("Depo adı") }, ["owner", "repo"]),
    ],
    agents: ["code-reviewer", "security-engineer", "devops-engineer", "backend-developer"],
    suggested: ["get_file_contents", "search_code", "list_issues", "issue_read", "list_pull_requests", "pull_request_read"],
  },
  {
    id: "figma", kind: "hesap", name: "Figma", url: "https://mcp.figma.com/mcp", tools: [], agents: [], when: "",
    text: "Figma dosyalarını okuma. Resmî MCP sunucusu vardır.",
    closed: "Bağlanamıyor. Figma yalnızca kendi listesindeki uygulamaları kabul ediyor ve bu uygulamanın kaydını reddetti (26 Aralık 2026).",
  },
  {
    id: "higgsfield", kind: "hesap", name: "Higgsfield AI", url: "https://mcp.higgsfield.ai/mcp", tools: [], agents: [], when: "",
    text: "Görsel ve video üretimi. Resmî MCP sunucusu vardır.",
    closed: "0 TL kuralı nedeniyle kapalı. Resmî MCP bağlantısı etkin bir ücretli Higgsfield aboneliği ister, ücretsiz planda kredi yoktur ve üretimler kredi harcar.",
  },
];

export { blenderUrl, sceneTool };
export const presetOf = (id: string) => presets.find((item) => item.id === id);
export const isLocal = (url: string) => url.startsWith("yerel://");

// Yeni kurulumda ve güncellemede hazır gelenler. Hiçbiri hesap veya anahtar istemez.
export const readyPresets = presets.filter((item) => !item.closed && (item.kind === "acik" || item.kind === "yerel"));

// Bir araç, önerilen ajana bu kiple verilir. Yerel program dışarı veri göndermediği için sormadan çalışır.
export const suggestedMode = (preset: Preset): "sor" | "otomatik" => (preset.kind === "yerel" ? "otomatik" : "sor");

// Çağrı başına veya abonelikle ücret alan sunucular elle de eklenemez.
const paid: [RegExp, string][] = [
  [/(^|\.)higgsfield\.ai$/, presetOf("higgsfield")!.closed!],
  [/(^|\.)(fal\.ai|fal\.run|replicate\.com|openai\.com|anthropic\.com|runwayml\.com|stability\.ai|semrush\.com|ahrefs\.com|gamma\.app)$/, "0 TL kuralı nedeniyle kapalı. Bu hizmet abonelik, kredi veya kullanım başına ücret ister."],
];
export const paidReason = (host: string) => paid.find(([pattern]) => pattern.test(host.toLowerCase()))?.[1] ?? null;

// Hesap anahtarıyla bağlanınca aşım faturalanabilir. Bu adresler yalnızca hesapsız kullanılır.
export const anonymousOnly = (host: string) => /(^|\.)(huggingface\.co|hf\.space|parallel\.ai|exa\.ai|tavily\.com|jina\.ai)$/.test(host.toLowerCase());
