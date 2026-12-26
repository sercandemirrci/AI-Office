import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Mode } from "./office/database.ts";

const secret = () => randomBytes(32).toString("base64url");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Yerel oturum. Bağlantı ve oturumlar yalnızca bellektedir, uygulama kapanınca geçersiz olur.
export function createSessions(mode: Mode) {
  // Çerez bağlantı noktasına göre ayrılmaz, bu yüzden gerçek ve demo adları farklıdır.
  const cookieName = `ai_office_${mode}`;
  const sessions = new Map<string, string>();
  let ticket: string | null = null;

  return {
    // Önceki kullanılmamış bağlantı geçersiz olur.
    issueTicket(): string {
      ticket = secret();
      return ticket;
    },

    // Bağlantı tek kullanımlıktır. Geçerliyse oturum çerezini döndürür.
    open(value: string): string | null {
      if (ticket === null || !same(ticket, value)) return null;
      ticket = null;
      const id = secret();
      sessions.set(id, secret());
      return `${cookieName}=${id}; Path=/; HttpOnly; SameSite=Strict`;
    },

    // Çerezdeki oturumun CSRF anahtarı, oturum yoksa null.
    csrfOf(cookies: string | undefined): string | null {
      for (const part of (cookies ?? "").split(";")) {
        const [name, value] = part.trim().split("=");
        if (name === cookieName && value) return sessions.get(value) ?? null;
      }
      return null;
    },

    matches: (csrf: string, header: unknown) => typeof header === "string" && same(csrf, header),
  };
}

export type Sessions = ReturnType<typeof createSessions>;
