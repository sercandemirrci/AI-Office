export type OutputKind = "report" | "plan" | "review";

export interface PlanStep {
  id: string;
  rol: string;
  amac: string;
  kabul: string;
  zorluk: "kolay" | "orta" | "zor";
  oncelik: 1 | 2 | 3;
  bagimliliklar: string[];
  sure_dk: number;
  yetkiler: string[];
  // null, yazma alanının belirsiz olduğunu gösterir.
  yazma_alani: string[] | null;
  inceleme: boolean;
}

// Modelin uygulamadan istediği bağlı araç çağrısı. girdi, JSON nesnesinin metnidir.
export interface ToolRequest {
  arac: string;
  girdi: string;
}

export interface OutputMap {
  report: { ozet: string; arac?: string | null; baglanti?: ToolRequest | null };
  plan: { soru: string | null; adimlar: PlanStep[] };
  review: { karar: "kabul" | "ret"; gerekce: string };
}

interface Schema {
  type?: string | string[];
  enum?: unknown[];
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: false;
  items?: Schema;
}

const text: Schema = { type: "string" };
const list: Schema = { type: "array", items: text };
const object = (properties: Record<string, Schema>): Schema => ({
  type: "object", properties, required: Object.keys(properties), additionalProperties: false,
});

export const outputSchemas: Record<OutputKind, Schema> = {
  report: object({ ozet: text, arac: { type: ["string", "null"] } }),
  plan: object({
    soru: { type: ["string", "null"] },
    adimlar: {
      type: "array",
      items: object({
        id: text, rol: text, amac: text, kabul: text,
        zorluk: { type: "string", enum: ["kolay", "orta", "zor"] },
        oncelik: { type: "integer", enum: [1, 2, 3] },
        bagimliliklar: list,
        sure_dk: { type: "integer" },
        yetkiler: list,
        yazma_alani: { type: ["array", "null"], items: text },
        inceleme: { type: "boolean" },
      }),
    },
  }),
  review: object({ karar: { type: "string", enum: ["kabul", "ret"] }, gerekce: text }),
};

const toolReport: Schema = object({
  ozet: text, arac: { type: ["string", "null"] },
  baglanti: { ...object({ arac: text, girdi: text }), type: ["object", "null"] },
});

export const schemaFor = (kind: OutputKind, tools = false) => (kind === "report" && tools ? toolReport : outputSchemas[kind]);

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return Number.isInteger(value) ? "integer" : typeof value;
}

function matches(schema: Schema, value: unknown): boolean {
  const type = typeOf(value);
  if (schema.type && ![schema.type].flat().includes(type)) return false;
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (type === "array" && schema.items) return (value as unknown[]).every((item) => matches(schema.items!, item));
  if (type === "object" && schema.properties) {
    const entries = value as Record<string, unknown>;
    return (
      schema.required!.every((name) => Object.hasOwn(entries, name)) &&
      Object.keys(entries).every((name) => Object.hasOwn(schema.properties!, name) && matches(schema.properties![name]!, entries[name]))
    );
  }
  return true;
}

// Model çıktısı güvenilmeyen girdidir. Şemaya uymayan değer undefined döner.
export function readOutput<K extends OutputKind>(kind: K, value: unknown): OutputMap[K] | undefined {
  // İsteğe bağlı alanları olmayan raporlar da geçerlidir.
  const given = kind === "report" && typeOf(value) === "object" ? { arac: null, baglanti: null, ...(value as object) } : value;
  if (!matches(schemaFor(kind, true), given)) return undefined;
  if (kind === "report" && !(value as OutputMap["report"]).ozet.trim()) return undefined;
  return value as OutputMap[K];
}
