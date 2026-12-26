import type { ModelSettings } from "./models.ts";
import type { OutputKind } from "./outputs.ts";
import type { OwnerConfirmation, Provider } from "./policy.ts";

export interface Quota {
  source: string;
  // unknown: sağlayıcı kota durumunu bildirmedi.
  state: "open" | "exhausted" | "unknown";
  // name, yalnızca tek bir modele veya özelliğe ait sınırda bulunur.
  windows: { usedPercent: number; minutes: number | null; resetsAt: number | null; name?: string }[];
  // Kota doluysa bildirilen açılma zamanı, milisaniye.
  resetsAt: number | null;
}

export interface Connection {
  provider: Provider;
  adapter: "demo" | "claude" | "codex";
  // ready: şimdi çalıştırılabilir. blocked: nedenleri reasons alanındadır.
  state: "ready" | "blocked";
  reasons: string[];
  // Kullanıcının tamamlaması gereken kurulum adımı. missing: istemci kurulu değil. signed_out: hesaba giriş yapılmamış.
  setup?: "missing" | "signed_out";
  version: string | null;
  plan: string | null;
  // Hesabın bu süreç için tuzlanmış özeti. Kaydedilmez ve API'den dönmez.
  account: string | null;
  // null ise kota bilinmiyor.
  quota: Quota | null;
  checkedAt: string;
  capabilities: { files: false; commands: false; cancel: true };
}

export interface AdapterRequest {
  inference?: ModelSettings;
  provider: Provider;
  role: string;
  instruction: string;
  task: string;
  output: OutputKind;
  // Ajanın uygulamadan isteyebileceği bağlı araçların kimlikleri. İstemcinin kendisi araçsız kalır.
  tools?: string[];
  // Aynı adım ve aşama için kaçıncı deneme olduğu.
  attempt: number;
  timeoutMs: number;
  signal?: AbortSignal;
  confirmation?: OwnerConfirmation;
  onEvent?: (event: AdapterEvent) => void;
  // Yalnızca deneme boyunca bellekte tutulan, henüz kabul edilmemiş metin.
  onDraft?: (text: string) => void;
  // Demo, düzenlenmiş örneği görev metnini ayrıştırmadan geri gösterebilir.
  previousDraft?: string;
  // Çökme sonrası uzlaştırma için başlatılan istemcinin süreç kimliği.
  onProcess?: (pid: number) => void;
}

export interface AdapterEvent {
  type: "started" | "message" | "finished";
  text: string;
}

export interface AdapterResult {
  status: "completed" | "failed" | "cancelled" | "timed_out" | "waiting_quota" | "blocked";
  // Başarılı sonuçta request.output şemasına göre doğrulanmış çıktı.
  data: unknown;
  detail: string | null;
  usage: { input: number | null; output: number | null } | null;
  durationMs: number;
  retryable: boolean;
  // Kota beklemesinde sağlayıcının bildirdiği açılma zamanı, milisaniye.
  retryAt?: number | null;
  quota?: Quota | null;
  // Ücretli kullanım veya araç belirtisi. Görülürse çıktı kullanılmaz ve sağlayıcı kilitlenir.
  paidRisk?: string | null;
  // false ise süreç ağacının kapandığı doğrulanamadı.
  closed: boolean;
}

export interface ProviderAdapter {
  readonly name: Connection["adapter"];
  readonly model: string;
  connect(provider: Provider, confirmation?: OwnerConfirmation): Promise<Connection>;
  run(request: AdapterRequest): Promise<AdapterResult>;
}

export const toolless = { files: false, commands: false, cancel: true } as const;
