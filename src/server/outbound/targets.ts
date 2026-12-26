import { OfficeError } from "../office/agents.ts";

export const channelKinds = ["ntfy", "telegram", "yerel"] as const;
export type ChannelKind = (typeof channelKinds)[number];

export interface TargetInput {
  // ntfy: konu adı veya adresi. telegram: bot anahtarı. yerel: bu bilgisayardaki adres.
  address: string;
  // Yalnızca telegram: sohbet numarası.
  recipient?: string;
}

export interface OutgoingRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
}

interface Kind {
  // Panelde görünen, gizli bölüm içermeyen hedef.
  host: string;
  // Gönderilen metnin nereye gittiği ve geri alınıp alınamayacağı.
  undo: string;
  check(input: TargetInput): TargetInput;
  request(input: TargetInput, text: string): OutgoingRequest;
}

const json = { "Content-Type": "application/json; charset=utf-8" };
const refuse = (message: string): never => {
  throw new OfficeError(400, message);
};

// Yalnızca burada yazan ücretsiz hedeflere gönderilir. Başka bir adres, ücretli bir hizmet olabileceği için kabul edilmez.
export const kinds: Record<ChannelKind, Kind> = {
  // Hesapsız ve ücretsiz. 4.096 bayttan uzun ileti dosyaya dönüşür. https://docs.ntfy.sh/publish/
  ntfy: {
    host: "ntfy.sh",
    undo: "Geri alınamaz. Metin ntfy.sh sunucusuna gider ve konu adını bilen herkes okuyabilir.",
    check({ address }) {
      const topic = address.trim().replace(/^(https:\/\/)?ntfy\.sh\//, "");
      if (!/^[-\w]{1,64}$/.test(topic)) refuse("Konu adı yalnızca İngilizce harf, rakam, tire ve alt çizgi içerebilir.");
      if (topic.length < 16) refuse("Konu adını bilen herkes iletileri okuyabilir. En az 16 karakterlik, tahmin edilemeyen bir ad kullan.");
      return { address: topic };
    },
    request: ({ address }, text) => ({ url: `https://ntfy.sh/${address}`, headers: { "Content-Type": "text/plain; charset=utf-8" }, body: text }),
  },
  // Olağan gönderim ücretsizdir. Ücretli toplu gönderim seçeneği hiç iletilmez. https://core.telegram.org/bots/faq
  telegram: {
    host: "api.telegram.org",
    undo: "Mesaj Telegram’da silinebilir, ancak o ana kadar okunmuş olabilir. Metin Telegram sunucularına gider.",
    check({ address, recipient = "" }) {
      if (!/^\d{5,15}:[-\w]{30,60}$/.test(address.trim())) refuse("Bot anahtarı tanınmadı. BotFather’ın verdiği anahtarın tamamını yapıştır.");
      if (!/^-?\d{1,15}$/.test(recipient.trim())) refuse("Sohbet numarası yalnızca rakamlardan oluşur. Herkese açık kanal adı kullanılamaz.");
      return { address: address.trim(), recipient: recipient.trim() };
    },
    request: ({ address, recipient }, text) => ({
      url: `https://api.telegram.org/bot${address}/sendMessage`, headers: json, body: JSON.stringify({ chat_id: Number(recipient), text }),
    }),
  },
  yerel: {
    host: "127.0.0.1",
    undo: "Metin bu bilgisayardaki adrese gider. Alan programın onu nereye aktardığını AI Office bilemez.",
    check({ address }) {
      const url = URL.canParse(address.trim()) ? new URL(address.trim()) : refuse("Adres geçerli değil.");
      if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.username || url.password || url.hash) {
        refuse("Yerel adres http://127.0.0.1 ile başlamalı.");
      }
      return { address: url.href };
    },
    request: ({ address }, text) => ({ url: address, headers: json, body: JSON.stringify({ text }) }),
  },
};

export const maxTextBytes = 4_000;
export const sendTimeoutMs = 15_000;

export interface SendResult {
  // unknown: istek gitti, ancak sonucu öğrenilemedi. Kendiliğinden yinelenmez.
  status: "sent" | "failed" | "unknown";
  detail: string;
}

// Bağlantı kurulmadan oluşan hatalar. Bunlarda metnin gitmediği kesindir.
const notConnected = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT"]);
const badCertificate = /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_TLS|ERR_SSL/;

// Tek istek gönderir. Yönlendirme izlenmez, çünkü metin izin verilmeyen bir adrese gidebilir.
export async function deliver({ url, headers, body }: OutgoingRequest, signal: AbortSignal, timeoutMs = sendTimeoutMs): Promise<SendResult> {
  try {
    const response = await fetch(url, { method: "POST", headers, body, redirect: "manual", signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) });
    await response.body?.cancel().catch(() => {});
    if (response.ok) return { status: "sent", detail: "Hedef iletiyi kabul etti." };
    if (response.status >= 500) return { status: "unknown", detail: `Hedef hata bildirdi (HTTP ${response.status}). Metin ulaşmış olabilir.` };
    if (response.status >= 300 && response.status < 400) return { status: "failed", detail: "Hedef başka bir adrese yönlendirdi. Metin oraya gönderilmedi." };
    return { status: "failed", detail: `Hedef iletiyi kabul etmedi (HTTP ${response.status}).` };
  } catch (error) {
    const code = String((error as { cause?: { code?: unknown } }).cause?.code ?? "");
    if (notConnected.has(code) || badCertificate.test(code)) return { status: "failed", detail: "Hedefe bağlanılamadı. Metin gönderilmedi." };
    return { status: "unknown", detail: "Hedeften yanıt alınamadı. Metin ulaşmış olabilir." };
  }
}
