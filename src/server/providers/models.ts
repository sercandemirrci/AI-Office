import type { Provider } from "./policy.ts";

export interface ModelSettings {
  model: string;
  effort: string;
}

export const levels = {
  auto: "Otomatik",
  low: "Düşük",
  medium: "Orta",
  high: "Yüksek",
  xhigh: "Çok yüksek",
  max: "Maksimum",
};
export const models: Record<Provider, Record<string, string>> = {
  claude: { haiku: "Claude Haiku", sonnet: "Claude Sonnet", opus: "Claude Opus" },
  codex: {
    auto: "İstemci varsayılanı",
    "gpt-6.3-astra": "GPT-6.3 Astra",
    "gpt-6.2-sol": "GPT-6.2 Sol",
    "gpt-6.1-terra": "GPT-6.1 Terra",
    "gpt-6-luna": "GPT-6 Luna",
  },
};

export function defaults(provider: Provider): ModelSettings {
  return provider === "claude" ? { model: "haiku", effort: "auto" } : { model: "auto", effort: "low" };
}

export function efforts(provider: Provider): string[] {
  const common = ["auto", "low", "medium", "high"];
  if (provider === "codex") return [...common, "xhigh"];
  return [...common, "xhigh", "max"];
}

export function validSettings(provider: Provider, settings: ModelSettings) {
  return Object.hasOwn(models[provider], settings.model) && efforts(provider).includes(settings.effort);
}

export function describeSettings(provider: Provider, settings = defaults(provider)) {
  return models[provider][settings.model] + " · " + levels[settings.effort as keyof typeof levels];
}
