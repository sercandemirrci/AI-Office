// Paylaşmadan önce depoda kişisel bilgi kalıp kalmadığını denetler. Hiçbir şeyi değiştirmez, ağa çıkmaz.
// Aranan ad ve adresler bu bilgisayardan okunur, depoya yazılmaz.
// Kullanım: node tools/share/check.js [dal]   Dal verilirse o dalın dosyaları ve bütün commit geçmişi denetlenir.
import { execFileSync } from "node:child_process";
import { userInfo } from "node:os";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
const optional = (...args) => { try { return git(...args).trim(); } catch { return ""; } };

export const patterns = {
  "Windows kullanıcı klasörü": "[A-Za-z]:(\\\\+|/)Users(\\\\+|/)[[:alnum:]_.]",
  "E-posta adresi": "[[:alnum:]._%+-]+@(gmail|hotmail|outlook|yahoo|icloud|proton|protonmail|yandex|live|msn)\\.",
  "Erişim anahtarı": "(sk-[A-Za-z0-9_-]{20}|gh[pousr]_[A-Za-z0-9]{30}|github_pat_[A-Za-z0-9_]{30}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY)",
};

// Bu bilgisayardaki ad ve adresler. Kısa veya genel adlar her metinde geçebileceği için aranmaz.
export function localIdentity() {
  const name = optional("config", "user.name");
  const email = optional("config", "user.email");
  const common = /^(user|users|admin|administrator|owner|kullanici|kullanıcı|office|runneradmin)$/i;
  return [...new Set([userInfo().username, name, email, email.split("@")[0]])].filter((item) => item.length >= 4 && !common.test(item));
}

function files(args, ref) {
  // Dal verilmezse izlenen dosyalarla birlikte yeni ve yok sayılmayan dosyalara da bakılır.
  const found = optional("grep", "-a", "-l", ...(ref ? [] : ["--untracked"]), ...args, ...(ref ? [ref] : []));
  return found ? found.split("\n").map((line) => (ref ? line.slice(ref.length + 1) : line)) : [];
}

export function scan({ ref, identity = [] } = {}) {
  const problems = [];
  for (const [title, pattern] of Object.entries(patterns)) for (const file of files(["-E", "-e", pattern], ref)) problems.push(`${title}: ${file}`);
  const paths = (ref ? git("ls-tree", "-r", "--name-only", ref) : git("ls-files", "-co", "--exclude-standard")).split("\n");
  for (const word of identity) {
    for (const file of files(["-i", "-F", "-e", word], ref)) problems.push(`Kişisel ad veya adres: ${file}`);
    for (const file of paths) if (file.toLowerCase().includes(word.toLowerCase())) problems.push(`Dosya adında kişisel ad: ${file}`);
  }
  if (ref) {
    const commits = git("log", "--format=%h%x1f%an %ae %cn %ce %B%x1e", ref).split("\x1e").map((item) => item.trim()).filter(Boolean);
    for (const commit of commits) {
      const [id, text] = commit.split("\x1f");
      if (identity.some((word) => text.toLowerCase().includes(word.toLowerCase()))) problems.push(`Commit yazarı veya iletisi: ${id}`);
    }
  }
  return [...new Set(problems)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ref = process.argv[2];
  if (ref) git("rev-parse", "--verify", `${ref}^{commit}`);
  const problems = scan({ ref, identity: localIdentity() });
  for (const problem of problems) console.log(problem);
  console.log(problems.length === 0 ? "Kişisel bilgi bulunmadı." : `${problems.length} yerde kişisel bilgi var. Paylaşmadan önce düzeltin.`);
  if (problems.length > 0) process.exitCode = 1;
}
