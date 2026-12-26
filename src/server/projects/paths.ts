import { lstatSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { OfficeError } from "../office/agents.ts";
import { createChildEnv } from "../providers/policy.ts";
import { runClient } from "../providers/process.ts";

// Veri klasörünün altındaki sembolik bağ ve junction başka bir klasörü gösterebilir. Böyle bir yol okunmaz, yazılmaz ve taşınmaz.
// Her dosya işleminden hemen önce çağrılır.
export function requirePlainPath(root: string, path: string): string {
  const inside = relative(root, path);
  if (isAbsolute(inside) || inside.split(sep)[0] === "..") throw new OfficeError(409, "Yol veri klasörünün dışında.");
  let current = root;
  for (const part of inside.split(sep)) {
    current = join(current, part);
    const found = lstatSync(current, { throwIfNoEntry: false });
    if (!found) break;
    if (found.isSymbolicLink()) throw new OfficeError(409, "Veri klasöründe başka bir yere giden bağlantı var. İşlem yapılmadı.");
  }
  return path;
}

// Klasörü yalnızca bu Windows hesabına, sisteme ve yöneticilere açar. Üst klasörden gelen geniş izinler devralınmaz.
// Klasör bir bağlantıysa hedefi kullanıcının başka bir klasörü olabileceği için değiştirilmez.
export async function restrictToOwner(folder: string): Promise<boolean> {
  const env = createChildEnv(process.env);
  const powershell = join(env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const script = [
    "$ErrorActionPreference = 'Stop'", "$folder = Get-Item -LiteralPath $env:AI_OFFICE_FOLDER -Force",
    "if ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) { exit 1 }",
    "$wanted = New-Object Security.AccessControl.DirectorySecurity", "$wanted.SetAccessRuleProtection($true, $false)",
    "$owners = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value, 'S-1-5-18', 'S-1-5-32-544'",
    "foreach ($id in $owners) { $wanted.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule((New-Object Security.Principal.SecurityIdentifier($id)), 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow'))) }",
    "$rules = { param($acl) if ($acl.AreAccessRulesProtected) { (($acl.GetSecurityDescriptorSddlForm('Access') -creplace '^[^(]*', '') -split '(?=\\()' | Sort-Object) -join '' } }",
    "if ((& $rules ($folder.GetAccessControl('Access'))) -ne (& $rules $wanted)) { $folder.SetAccessControl($wanted) }",
    "if ((& $rules ($folder.GetAccessControl('Access'))) -ne (& $rules $wanted)) { exit 1 }",
  ].join("; ");
  const result = await runClient(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], {
    cwd: env.TEMP ?? ".", env: { ...env, AI_OFFICE_FOLDER: folder }, timeoutMs: 20_000,
  });
  return result.status === "completed";
}
