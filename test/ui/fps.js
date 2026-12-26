// 3D ofisin kare hızını ölçer. Kullanım: node test/ui/fps.js [yuksek] [koyu] [saniye]
import { launch, openPanel } from "./browser.js";

const quality = process.argv.includes("yuksek") ? "yuksek" : "dusuk";
const dark = process.argv.includes("koyu");
const seconds = Number(process.argv.find((item) => /^\d+$/.test(item)) ?? 60);
const target = 30;

const cleanup = [];
const browser = await launch(["--use-angle=d3d11", "--ignore-gpu-blocklist"]);
try {
  const { page, go, errors, workspace } = await openPanel({ after: (work) => cleanup.push(work) }, browser);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ colorScheme: dark ? "dark" : "light" });
  await page.evaluate((value) => {
    localStorage.setItem("ai-office-ofis", "3d");
    localStorage.setItem("ai-office-kalite", value);
  }, quality);
  // Tarayıcının karesi değil, sahnenin gerçekten çizildiği kareler sayılır.
  await page.addInitScript(() => {
    const draw = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...rest) {
      window.cizildi = true;
      return draw.apply(this, rest);
    };
  });
  await page.reload();
  await go("ofis");
  await page.locator(".tag").first().waitFor({ timeout: 45_000 });
  const period = await page.locator(".scene").getAttribute("data-period");
  if (period !== (dark ? "aksam" : "gunduz")) throw new Error("Beklenen aydınlatma yüklenmedi.");
  console.log("Aydınlatma", period);
  const measuring = page.evaluate((ms) => new Promise((done) => {
    const frames = [];
    const start = performance.now();
    let last = start;
    const step = (now) => {
      if (window.cizildi) {
        frames.push(now - last);
        last = now;
        window.cizildi = false;
      }
      if (now - start < ms) requestAnimationFrame(step);
      else done(frames);
    };
    requestAnimationFrame(step);
  }), seconds * 1000);
  // Ölçüm sırasında karakterler yürür ve çalışır, kamera hareket eder.
  const agents = workspace.office.listAgents();
  const { engine } = workspace;
  const scenarios = ["ret", "kota", "yavas", "basarili", "hata", "ret"];
  const until = Date.now() + (seconds - 1) * 1000;
  const keys = ["ArrowRight", "+", "e", "ArrowLeft", "-", "q"];
  for (let i = 0; Date.now() < until; i += 1) {
    engine.createTask({ request: `Ölçüm ${i}`, ...(i % 4 === 0 ? { scenario: "belirsiz" } : { agentId: agents[i % agents.length].id, scenario: scenarios[i % scenarios.length] }) });
    await page.locator(".scene-view").press(keys[i % keys.length]);
    await page.waitForTimeout(1_000);
  }
  const frames = (await measuring).sort((a, b) => a - b);
  const at = (share) => 1000 / frames[Math.min(frames.length - 1, Math.floor(frames.length * share))];
  const result = await page.evaluate(() => {
    const canvas = document.querySelector(".scene canvas");
    const gl = canvas.getContext("webgl2");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return { karakter: document.querySelectorAll(".tag").length, tuval: `${canvas.width}×${canvas.height}`, ekranKarti: gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) };
  });
  console.log({ ayar: quality, saniye: seconds, kare: frames.length, ortancaFps: Math.round(at(0.5)), yavasYuzde5Fps: Math.round(at(0.95)), enUzunKareMs: Math.round(frames.at(-1)), ...result, hata: errors.length });
  if (at(0.5) < target || errors.length > 0) process.exitCode = 1;
} finally {
  for (const work of cleanup.reverse()) await work();
  await browser.close();
}
