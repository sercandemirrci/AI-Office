import type { Mode } from "../server/office/database.ts";
import type { Permission } from "../server/office/permissions.ts";
import type { Limits } from "../server/tasks/engine.ts";

export interface Session {
  mode: Mode;
  csrf: string;
  limits: Limits & { maxRuns: number; maxTextBytes: number };
  permissions: Permission[];
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let csrf = "";

export async function api<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = {};
  if (method !== "GET") headers["X-CSRF-Token"] = csrf;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let response: Response;
  try {
    response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, "Yerel servise ulaşılamadı. AI Office terminalde çalışıyor mu?");
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(response.status, payload.error ?? "İşlem tamamlanamadı.");
  }
  return (await response.json()) as T;
}

export async function openSession(): Promise<Session> {
  const session = await api<Session>("GET", "/api/session");
  csrf = session.csrf;
  return session;
}

export const projectPath = (projectId: string, path = "") => `/api/projects/${encodeURIComponent(projectId)}${path}`;
