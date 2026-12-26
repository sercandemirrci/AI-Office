// Varsayılan çalışma yalnızca giriş, plan ve kota okur. Gerçek istek için --pilot ve hesap teyidi gerekir.
import { parseArgs } from "node:util";
import { createCliAdapter } from "./cli.ts";
import type { Provider } from "./policy.ts";

const { values } = parseArgs({
  options: {
    pilot: { type: "string" },
    plan: { type: "string" },
    "ek-kredi-kapali": { type: "boolean", default: false },
  },
});
const providers: Provider[] = ["claude", "codex"];

if (values.pilot === undefined) {
  console.log(JSON.stringify(await Promise.all(providers.map((item) => createCliAdapter(item).connect(item))), null, 2));
} else {
  const provider = providers.find((item) => item === values.pilot);
  if (!provider) throw new Error("--pilot claude veya codex olmalı.");
  const result = await createCliAdapter(provider).run({
    provider,
    role: "Bağlantı denemesi",
    instruction: "Metni en fazla on kelimeyle Türkçe özetle.",
    task: "Ofisteki toplantı yağmur nedeniyle salıdan perşembeye ertelendi.",
    output: "report",
    attempt: 1,
    timeoutMs: 120_000,
    confirmation: values.plan
      ? { provider, plan: values.plan, paidUsageOff: values["ek-kredi-kapali"], confirmedAt: Date.now() }
      : undefined,
  });
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== "completed") process.exitCode = 1;
}
