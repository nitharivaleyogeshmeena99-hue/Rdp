// Headless frame renderer: Three.js renderAt(t) -> PNG frames -> ffmpeg MP4.
// Usage:
//   node scripts/render.mjs --project smoke001 --seconds 1 --fps 30 --w 640 --h 360 [--vo vo.mp3] [--out out.mp4]
// Frames are resumable: existing PNGs are reused.
import { chromium } from "playwright-core";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith("--")) {
    const nxt = process.argv[i + 1];
    if (nxt !== undefined && !nxt.startsWith("--")) args[a.slice(2)] = process.argv[++i];
    else args[a.slice(2)] = "true";
  }
}
const project = args.project || "smoke001";
const seconds = parseFloat(args.seconds || "1");
const fps = parseInt(args.fps || "30", 10);
const W = parseInt(args.w || "1280", 10);
const H = parseInt(args.h || "720", 10);
const outName = args.out || "out.mp4";
const projDir = path.join(ROOT, "projects", project);
const framesDir = path.join(projDir, "out", "frames");
fs.mkdirSync(framesDir, { recursive: true });

const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".ttf": "font/ttf", ".css": "text/css" };
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = path.join(ROOT, urlPath === "/" ? "engine/index.html" : urlPath);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on("console", (m) => { if (m.type() === "error") console.error("[page]", m.text()); });
page.on("pageerror", (e) => console.error("[pageerror]", e.message));
await page.goto(`http://127.0.0.1:${port}/engine/index.html?project=${project}&w=${W}&h=${H}&fps=${fps}${args.fast ? "&fast=1" : ""}`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
console.log(`engine ready ${W}x${H}@${fps}`);

const total = Math.round(seconds * fps);
const fromF = parseInt(args.from || "0", 10);
const toF = parseInt(args.to || String(total), 10);
for (let f = fromF; f < Math.min(toF, total); f++) {
  const file = path.join(framesDir, `f_${String(f).padStart(5, "0")}.png`);
  if (fs.existsSync(file) && fs.statSync(file).size > 1000) continue; // resume
  await page.evaluate((t) => window.renderAt(t), f / fps);
  if (args.jpeg) await page.screenshot({ path: file, type: "jpeg", quality: 95 });
  else await page.screenshot({ path: file });
  if (f % 30 === 0) console.log(`frame ${f}/${total}`);
}
await browser.close();
server.close();

if (args.noencode) { console.log(`CHUNK DONE frames ${fromF}..${Math.min(toF, total) - 1}`); process.exit(0); }
const outPath = path.join(projDir, "out", outName);
const ffArgs = ["-y", "-framerate", String(fps), "-i", path.join(framesDir, "f_%05d.png")];
if (args.vo) ffArgs.push("-i", path.resolve(args.vo));
ffArgs.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", args.crf || "18", "-preset", "medium");
if (args.vo) ffArgs.push("-c:a", "aac", "-b:a", "160k", "-shortest");
ffArgs.push(outPath);
execFileSync("ffmpeg", ffArgs, { stdio: "inherit" });
console.log(`DONE ${outPath}`);
