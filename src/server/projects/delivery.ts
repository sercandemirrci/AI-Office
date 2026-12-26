import { zipSync } from "fflate";
import type { DatabaseSync } from "node:sqlite";
import type { Files } from "./files.ts";
import { binaryType } from "../mcp/client.ts";
import { OfficeError } from "../office/agents.ts";

export function deliveryParts(body: string) {
  const files: { path: string; content: string }[] = [];
  const names = new Set<string>();
  const folders = new Set<string>();
  let path: string | undefined;
  let content: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    if (path === undefined) {
      if (!line.startsWith("~~~dosya ")) continue;
      path = line.slice(9);
      if (path.length > 240 || !path.split("/").every(segment => /^[\p{L}\p{N}_-][\p{L}\p{N}_. -]{0,119}$/u.test(segment)
        && !/[. ]$/.test(segment) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment))) {
        throw new OfficeError(409, "Teslim çıktısında geçersiz dosya yolu var.");
      }
      const key = path.normalize("NFC").toLowerCase();
      if (names.has(key) || folders.has(key)) throw new OfficeError(409, "Teslim dosyasının yolu çakışıyor.");
      const segments = key.split("/");
      for (let i = 1; i < segments.length; i++) {
        const folder = segments.slice(0, i).join("/");
        if (names.has(folder)) throw new OfficeError(409, "Dosya adı klasör olarak kullanılamaz.");
        folders.add(folder);
      }
      names.add(key);
    } else if (line === "~~~") {
      const value = content.join("\n") + (content.length ? "\n" : "");
      if (path.endsWith(".json")) {
        try { JSON.parse(value); } catch { throw new OfficeError(409, "Teslimde geçersiz JSON var: " + path); }
      }
      files.push({ path, content: value });
      content = [];
      path = undefined;
    } else content.push(line);
  }
  if (path !== undefined) throw new OfficeError(409, "Teslim dosyasının kapanış satırı eksik.");
  if (!files.length) {
    const html = body.trim().match(/^(?:```html\s*\n)?((?:<!doctype html[^>]*>\s*)?<html\b[\s\S]*<\/html>)\s*(?:```)?$/i);
    files.push({ path: html ? "index.html" : "sonuc.txt", content: html?.[1] ?? body });
  }
  return files;
}

export function projectZip(files: Files, db: DatabaseSync, projectId: string): Buffer {
  const entries: Record<string, Uint8Array> = Object.create(null);
  const list = files.list(projectId);
  if (list.reduce((size, file) => size + file.size, 0) > 128 * 1024 * 1024)
    throw new OfficeError(413, "Proje ZIP teslimi için 128 MB sınırını aşıyor.");
  const names = new Set<string>();
  for (const file of list) {
    const name = file.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/[. ]+$/g, "") || "dosya";
    const safe = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) ? "_" + name : name;
    const key = safe.toLowerCase();
    const { content } = files.read(projectId, file.id);
    // Üretilen görsel veya model, onu adıyla kullanan sayfanın yanında durur.
    const beside = file.status === "active" && file.taskId && binaryType(content) ? "gorevler/" + file.taskId + "/" + safe : null;
    const path = beside ?? (file.status === "active" && !names.has(key) ? "teslim/" + safe : "arsiv/" + file.id + "/" + safe);
    if (beside) names.add(beside.toLowerCase());
    else if (file.status === "active") names.add(key);
    entries[path] = content;
  }
  const outputs = db.prepare(`SELECT s.id, s.output, s.task_id AS task FROM steps s JOIN tasks t ON t.id = s.task_id
    WHERE t.project_id = ? AND t.kind = 'task' AND s.kind = 'work' AND s.status = 'completed' ORDER BY s.rowid DESC`).iterate(projectId);
  let total = list.reduce((sum, file) => sum + file.size, 0);
  for (const row of outputs) {
    const body = String(row.output ?? "");
    let parts;
    try { parts = deliveryParts(body); }
    catch { parts = [{ path: "sonuc.txt", content: body }]; } // Eski, biçimsiz teslimin özgün metni korunur.
    for (const part of parts) {
      let path = "gorevler/" + row.task + "/" + part.path;
      if (names.has(path.toLowerCase())) path = "surumler/" + row.id + "/" + part.path;
      if (names.has(path.toLowerCase())) throw new OfficeError(409, "Aynı adımda yinelenen teslim dosyası var.");
      names.add(path.toLowerCase());
      const data = Buffer.from(part.content);
      total += data.length;
      if (total > 128 * 1024 * 1024) throw new OfficeError(413, "ZIP teslimi 128 MB sınırını aşıyor.");
      entries[path] = data;
    }
  }
  return Buffer.from(zipSync(entries, { level: 1 }));
}
