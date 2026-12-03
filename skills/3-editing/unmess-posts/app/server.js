// Added by By Mel Ross (0.59.0). Unmess Posts: carousels and stories from a finished reel or a script, on this computer.
// Zero dependencies (Node 22+, Chrome for exports, ffmpeg for frames and videos).  node server.js  ->  http://localhost:4310
// Data lives in $UNMESS_POSTS_HOME (default <REELS_HOME or ~/reels>/posts): brands/, exports/, renders/ (working files), bin/.
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), { execFile, spawn } = require("child_process");
const CFG = require("./config.js");
const { pdfFromPngs, renderFrames, renderStills, sleep } = require("./render.js");
const BRAND = require("./brand.js");
const PORT = +(process.env.PORT || 4310), APP = __dirname, PUB = path.join(APP, "public");
const DATA = CFG.dataDir(), BR = path.join(DATA, "brands"), EX = path.join(DATA, "renders"), BIN = path.join(DATA, "bin"), OUT = CFG.exportDir();
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf", ".pdf": "application/pdf", ".mp4": "video/mp4" };
const slug = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "brand";
const safe = s => path.basename(String(s || "")).replace(/[^\w.\- ()]/g, "_");
const MAX_JSON = 30 << 20, MAX_UPLOAD = 2 << 30;
function body(req, max = MAX_JSON) { return new Promise((r, j) => { const c = []; let n = 0; req.on("data", d => { n += d.length; if (n > max) { req.destroy(); j(Object.assign(new Error("That is too big."), { code: 413 })); } else c.push(d); }); req.on("end", () => r(Buffer.concat(c))); req.on("error", j); }); }
function send(res, code, data, type = "application/json") { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" }); res.end(type === "application/json" && typeof data !== "string" ? JSON.stringify(data) : data); }
function bdir(s) { const d = path.join(BR, slug(s)); fs.mkdirSync(path.join(d, "assets"), { recursive: true }); return d; }
function readJSON(f, dflt) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return dflt; } }
function serveFile(res, f) { if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, "not found", "text/plain"); res.writeHead(200, { "Content-Type": MIME[path.extname(f).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" }); fs.createReadStream(f).pipe(res); }
const chromePath = CFG.chromePath, claudePath = CFG.claudePath;
function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
// Runs the person's own signed-in Claude Code CLI in print mode with no tools. Nothing is stored; the prompt goes in on stdin.
const runClaude = CFG.runClaude;
function outDir(name) { const d = path.join(OUT, safe(name || today() + "-carousel")); fs.mkdirSync(d, { recursive: true }); return d; }

function ffmpegEncode(dir, fps, out) { return new Promise((res, rej) => execFile("ffmpeg", ["-y", "-framerate", String(fps), "-i", path.join(dir, "f-%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-movflags", "+faststart", out], e => e ? rej(e) : res())); }
const R = require("./reels.js");
async function openReel(reel, brand, opts = {}) {
  // Words first (from the reel folder, or local Whisper), then 8 stills into brands/<brand>/assets/reel/.
  let w = await R.readReel(reel), note = "";
  if (!w || !w.words.length) { if (opts.transcribe === false) w = null; else { const t = await R.transcribe(reel.mp4); if (t.error) note = t.error; else w = t; } }
  const out = path.join(bdir(brand), "assets", "reel");
  const fr = await R.frames(reel, out, BIN, path.join(APP, "faces.swift"));
  return { reel: { id: reel.id, title: reel.title, date: reel.date, kind: reel.kind, folder: reel.kind === "upload" ? null : reel.dir, mp4: reel.kind === "upload" ? null : reel.mp4, file: reel.kind === "upload" ? reel.title : undefined, delivered: reel.delivered || null, wordsFrom: w ? w.from : null, framesFrom: fr.from || null },
    script: w ? R.toScript(w.words) : "", note, frames: (fr.frames || []).map(f => ({ ...f, file: "reel/" + f.name, url: `/brands/${slug(brand)}/assets/reel/${f.name}` })), error: fr.error };
}
// Only pages on this computer may talk to the server (no DNS rebinding, no other website posting to it).
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i, LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
function trusted(req) { if (!LOCAL.test(req.headers.host || "")) return false; const o = req.headers.origin; if (o && req.method !== "GET" && req.method !== "OPTIONS" && !LOCAL_ORIGIN.test(o)) return false; return true; }
function cors(req, res) { const o = req.headers.origin || ""; if (LOCAL_ORIGIN.test(o)) { res.setHeader("Access-Control-Allow-Origin", o); res.setHeader("Vary", "Origin"); res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS"); res.setHeader("Access-Control-Allow-Headers", "Content-Type"); } }
const json = async req => JSON.parse((await body(req)).toString() || "{}");
const server = http.createServer(async (req, res) => {
  if (!trusted(req)) return send(res, 403, "This page only answers the browser on this computer.", "text/plain");
  const u = new URL(req.url, "http://x"); let p; try { p = decodeURIComponent(u.pathname); } catch { return send(res, 400, "bad path", "text/plain"); }
  try {
    if (p === "/api/health") { cors(req, res); if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); } return send(res, 200, { app: "unmess-posts", ok: true }); }
    if (p === "/api/reels" && req.method === "GET") { const all = u.searchParams.get("all") === "1", l = R.scan(u.searchParams.get("fresh") === "1"); return send(res, 200, { roots: R.ROOTS.map(CFG.tilde), videoDirs: R.VIDEO_DIRS.map(CFG.tilde), whisper: !!R.whisperReady(), reels: l.filter(r => all || !r.hidden).map(r => ({ id: r.id, title: r.title, date: r.date, kind: r.kind, folder: path.basename(r.dir), path: r.kind === "folder" ? r.dir : r.mp4, words: r.words, wordsFrom: r.wordsFrom, hidden: r.hidden, why: r.why, delivered: r.delivered ? path.basename(r.delivered) : null })), hiddenCount: l.filter(r => r.hidden).length }); }
    if (p === "/api/reel-thumb" && req.method === "GET") { const r = R.byId(u.searchParams.get("id")); const f = r && await R.thumb(r); return f ? serveFile(res, f) : send(res, 404, "no thumb", "text/plain"); }
    if (p === "/api/reel-open" && req.method === "POST") { const j = await json(req); const r = j.path ? R.fromPath(j.path) : R.byId(j.id); if (!r || r.error) return send(res, 400, { error: (r && r.error) || "Reel not found." }); return send(res, 200, await openReel(r, u.searchParams.get("brand"), { transcribe: j.transcribe })); }
    if (p === "/api/reel-upload" && req.method === "POST") { const dir = path.join(R.TMP, "uploads"); fs.mkdirSync(dir, { recursive: true }); const name = safe(u.searchParams.get("name") || "reel.mp4"), f = path.join(dir, Date.now() + "-" + name); fs.writeFileSync(f, await body(req, MAX_UPLOAD));
      try { const r = { id: "upload", kind: "upload", dir, title: name.replace(/\.[^.]+$/, ""), date: today(), mp4: f }; return send(res, 200, await openReel(r, u.searchParams.get("brand"), { transcribe: u.searchParams.get("transcribe") !== "0" })); } finally { fs.rmSync(f, { force: true }); } }
    if (p === "/api/reel-text" && req.method === "POST") { const j = await json(req); return send(res, 200, { script: R.textToScript(String(j.text || "")) }); }
    if (p === "/api/brands" && req.method === "GET") { const l = BRAND.list(); const pk = BRAND.pick(); return send(res, 200, l.map(b => Object.assign(b, { start: b.slug === pk.slug, note: b.slug === pk.slug ? pk.note : "" }))); }
    if (p === "/api/brand" && req.method === "GET") { const s = slug(u.searchParams.get("brand")); const b = BRAND.load(s); return send(res, 200, { slug: b.slug, brand: b.brand, library: b.library, recent: b.recent, kit: BRAND.kit(b.brand, b.library), slides: b.slides, source: b.source || null, stories: b.stories || null, single: b.single || null }); }
    if (p === "/api/brand" && req.method === "POST") { const s = slug(u.searchParams.get("brand")); BRAND.saveBrand(s, await json(req)); return send(res, 200, { ok: true }); }
    if (p === "/api/slides" && req.method === "POST") { const s = slug(u.searchParams.get("brand")); const d = bdir(s); const t = (await body(req)).toString(); JSON.parse(t); fs.writeFileSync(path.join(d, "slides.json"), t); return send(res, 200, { ok: true }); }
    if (p === "/api/library" && req.method === "POST") { const s = slug(u.searchParams.get("brand")); const r = BRAND.saveLibrary(s, await json(req)); return send(res, 200, { ok: true, library: r.library.length, recent: r.recent }); }
    if (p === "/api/kit" && req.method === "GET") { const s = slug(u.searchParams.get("brand")); const b = BRAND.brandOf(s); const lib = BRAND.libraryOf(s); return send(res, 200, { kit: BRAND.kit(b, lib), linked: b.from === "reels", reelsFile: b.reelsFile || "", cta: b.cta || "", assets: BRAND.assetsFolder(b).dir }); }
    if (p === "/api/assets-folder" && req.method === "GET") { const s = slug(u.searchParams.get("brand")); const a = BRAND.assetsFolder(BRAND.brandOf(s)); return send(res, 200, { dir: a.dir, files: a.files.map(f => ({ name: path.basename(f), id: Buffer.from(f).toString("base64url") })) }); }
    if (p === "/api/assets-folder-file" && req.method === "GET") { const s = slug(u.searchParams.get("brand")); const a = BRAND.assetsFolder(BRAND.brandOf(s)); const f = Buffer.from(String(u.searchParams.get("id") || ""), "base64url").toString(); return a.files.includes(f) ? serveFile(res, f) : send(res, 404, "not found", "text/plain"); }
    if (p === "/api/assets-folder-import" && req.method === "POST") { const s = slug(u.searchParams.get("brand")); const a = BRAND.assetsFolder(BRAND.brandOf(s)); const j = await json(req); const f = Buffer.from(String(j.id || ""), "base64url").toString(); if (!a.files.includes(f)) return send(res, 404, { error: "Not in the assets folder." }); const kind = ["sticker", "icon", "graphic", "logo", "me", "photo"].includes(j.kind) ? j.kind : "graphic"; const dir = path.join(bdir(s), "assets", kind); fs.mkdirSync(dir, { recursive: true }); const name = safe(path.basename(f)); fs.copyFileSync(f, path.join(dir, name)); return send(res, 200, { file: `${kind}/${name}`, saved: BRAND.defaultSaved(kind) }); }
    if (p === "/api/asset" && req.method === "POST") { const s = slug(u.searchParams.get("brand")), kind = ["sticker", "photo", "icon", "logo", "font", "pic", "shot", "graphic", "me", "cutout"].includes(u.searchParams.get("kind")) ? u.searchParams.get("kind") : "sticker"; const d = bdir(s); const name = safe(u.searchParams.get("name") || "file"); const dir = path.join(d, "assets", kind); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), await body(req, 200 << 20)); return send(res, 200, { file: `${kind}/${name}`, url: `/brands/${s}/assets/${kind}/${name}`, saved: BRAND.defaultSaved(kind) }); }
    if (p === "/api/asset" && req.method === "DELETE") { const s = slug(u.searchParams.get("brand")); const f = path.join(BR, s, "assets", safe(path.dirname(u.searchParams.get("file") || "")), safe(path.basename(u.searchParams.get("file") || ""))); if (fs.existsSync(f)) fs.unlinkSync(f); return send(res, 200, { ok: true }); }
    if (p === "/api/reveal" && req.method === "POST") { const j = await json(req); const f = path.resolve(String(j.path || "")); if (CFG.inside(OUT, f) || CFG.inside(EX, f)) { const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open"; execFile(opener, [f], () => {}); } return send(res, 200, { ok: true }); }
    if (p === "/api/info") return send(res, 200, { app: "unmess-posts", exportLabel: process.env.UNMESS_EXPORT_LABEL || "", exportDir: CFG.tilde(OUT) });
    if (p === "/api/ai" && req.method === "GET") { const bin = claudePath(); if (!bin) return send(res, 200, { claude: false, signedIn: false, note: CFG.CLAUDE_MISSING }); const si = await CFG.claudeSignedIn(bin); return send(res, 200, { claude: true, signedIn: si, note: si === false ? CFG.CLAUDE_SIGNIN : "" }); }
    if (p === "/api/ai" && req.method === "POST") { const j = await json(req); try { const text = await runClaude(String(j.prompt || "")); return send(res, 200, { text }); } catch (e) { return send(res, 200, { error: String(e.message || e), code: e.code || "failed" }); } }
    if (p === "/api/slides-backup" && req.method === "POST") { const s = slug(u.searchParams.get("brand")); const d = bdir(s); const f = path.join(d, "slides.json"); if (fs.existsSync(f)) { const hd = path.join(d, "history"); fs.mkdirSync(hd, { recursive: true }); fs.copyFileSync(f, path.join(hd, `slides-${Date.now()}.json`)); } return send(res, 200, { ok: true }); }
    if (p === "/api/export-html" && req.method === "POST") {
      const j = await json(req); const out = path.join(EX, slug(j.brand || "posts"), "html-" + Date.now()); fs.mkdirSync(out, { recursive: true });
      const name = safe(j.name || "posts.html").replace(/\.html?$/i, "") + ".html"; fs.writeFileSync(path.join(out, name), String(j.html || ""));
      const saved = outDir(j.folderName); fs.copyFileSync(path.join(out, name), path.join(saved, name));
      return send(res, 200, { url: `/renders/${slug(j.brand || "posts")}/${path.basename(out)}/${name}`, saved: path.join(saved, name) });
    }
    if (p === "/api/export" && req.method === "POST") {
      const j = await json(req); const out = path.join(EX, slug(j.brand), String(Date.now())); fs.mkdirSync(out, { recursive: true });
      // kind: carousel (default), "stories" (into <folder>/stories/) or "single" (a single post, into <folder>/single/).
      const story = j.kind === "stories" || j.kind === "single", pre = j.kind === "stories" ? "story" : j.kind === "single" ? "single" : "slide", sub = j.kind === "single" ? "single" : "stories";
      const chrome = chromePath(); if (!chrome) return send(res, 500, { error: "Chrome not found. Install Google Chrome, or set CHROME=/path/to/chrome." });
      const files = [], jobs = j.pages.map((h, k) => { const n = `${pre}-${String(k + 1).padStart(2, "0")}`; fs.writeFileSync(path.join(out, n + ".html"), h); files.push(`/renders/${slug(j.brand)}/${path.basename(out)}/${n}.png`); return { url: `http://localhost:${PORT}/renders/${slug(j.brand)}/${path.basename(out)}/${n}.html`, out: path.join(out, n + ".png") }; });
      await renderStills(jobs, j.w || 1080, j.h || 1350);
      const pngs = files.map((f, k) => path.join(out, `${pre}-${String(k + 1).padStart(2, "0")}.png`)).filter(f => fs.existsSync(f));
      if (pngs.length !== j.pages.length) return send(res, 500, { error: `Only ${pngs.length} of ${j.pages.length} ${story ? "stories" : "slides"} rendered. Try again.` });
      let pdf = null; if (!story && j.pdf !== false) { const pf = path.join(out, "carousel.pdf"); if (await pdfFromPngs(pngs, j.w || 1080, j.h || 1350, pf)) pdf = `/renders/${slug(j.brand)}/${path.basename(out)}/carousel.pdf`; }
      let saved = null; if (j.save) { saved = outDir(j.folderName); const dest = story ? path.join(saved, sub) : saved; fs.mkdirSync(dest, { recursive: true }); fs.readdirSync(dest).filter(f => new RegExp(`^${pre}-\\d+\\.(png|mp4)$`).test(f)).forEach(f => fs.rmSync(path.join(dest, f))); pngs.forEach(f => fs.copyFileSync(f, path.join(dest, path.basename(f)))); if (pdf) fs.copyFileSync(path.join(out, "carousel.pdf"), path.join(saved, "carousel (LinkedIn).pdf"));
        if (j.kind === "single") fs.writeFileSync(path.join(dest, "single.json"), JSON.stringify({ source: j.source || null, single: j.single || null }, null, 2));
        else if (story) fs.writeFileSync(path.join(dest, "stories.json"), JSON.stringify({ source: j.source || null, stories: j.stories || [] }, null, 2));
        else fs.writeFileSync(path.join(saved, "slides.json"), JSON.stringify(j.source || j.stories || j.single ? { source: j.source || null, slides: j.slides || [], stories: j.stories || undefined, single: j.single || undefined } : (j.slides || []), null, 2)); }
      return send(res, 200, { files, pdf, folder: out, saved: saved && story ? path.join(saved, sub) : saved });
    }
    if (p === "/api/video" && req.method === "POST") {
      const j = await json(req); const base = path.join(EX, slug(j.brand), "v" + Date.now()); fs.mkdirSync(base, { recursive: true });
      if (!chromePath()) return send(res, 500, { error: "Chrome not found. Install Google Chrome, or set CHROME=/path/to/chrome." });
      const fps = j.fps || 30, dur = j.dur || 4, w = j.w || 1080, h = j.h || 1350, times = Array.from({ length: Math.round(fps * dur) }, (_, i) => +(i / fps).toFixed(3)), files = [];
      let i = 0;
      for (const html of j.pages) { i++; const n = `${j.kind === "stories" ? "story" : "slide"}-${String(i).padStart(2, "0")}`, fd = path.join(base, n + "-frames"); fs.mkdirSync(fd, { recursive: true }); fs.writeFileSync(path.join(base, n + ".html"), html);
        await renderFrames(`http://localhost:${PORT}/renders/${slug(j.brand)}/${path.basename(base)}/${n}.html`, w, h, times, fd);
        await ffmpegEncode(fd, fps, path.join(base, n + ".mp4")); fs.rmSync(fd, { recursive: true, force: true }); files.push(`/renders/${slug(j.brand)}/${path.basename(base)}/${n}.mp4`); }
      let saved = null; if (j.save) { saved = outDir(j.folderName); if (j.kind === "stories") { saved = path.join(saved, "stories"); fs.mkdirSync(saved, { recursive: true }); } files.forEach(f => { const src = path.join(base, path.basename(f)); if (fs.existsSync(src)) fs.copyFileSync(src, path.join(saved, path.basename(f))); }); }
      return send(res, 200, { files, folder: base, saved });
    }
    if (p === "/api/cutout" && req.method === "POST") {
      const s = slug(u.searchParams.get("brand")), d = bdir(s), name = safe((u.searchParams.get("name") || "photo").replace(/\.[^.]+$/, ""));
      const bin = await CFG.swiftTool(path.join(APP, "cutout.swift"), path.join(BIN, "cutout")); if (bin.error) return send(res, 501, { error: bin.error });
      const tmp = path.join(os.tmpdir(), "unmess-posts-in-" + Date.now() + ".img"); fs.writeFileSync(tmp, await body(req, 200 << 20)); const dir = path.join(d, "assets", "sticker"); fs.mkdirSync(dir, { recursive: true }); const outName = `cutout-${name}-${Date.now() % 100000}.png`, out = path.join(dir, outName);
      const msg = await new Promise(r => execFile(bin.path, [tmp, out], (e, so, se) => r(e ? "fail:" + (se || e.message) : so))); fs.rmSync(tmp, { force: true });
      if (!fs.existsSync(out)) return send(res, 500, { error: "No person or object found in that picture." });
      return send(res, 200, { file: `sticker/${outName}`, url: `/brands/${s}/assets/sticker/${outName}`, info: String(msg).trim() });
    }
    if (p.startsWith("/brands/")) return serveFile(res, CFG.within(BR, p.slice("/brands/".length)));
    if (p.startsWith("/renders/")) return serveFile(res, CFG.within(EX, p.slice("/renders/".length)));
    return serveFile(res, CFG.within(PUB, p === "/" ? "index.html" : p.slice(1)));
  } catch (e) { send(res, e.code === 413 ? 413 : 500, { error: String(e.message || e) }); }
});
if (require.main === module) {
  BRAND.list();
  server.on("error", e => { console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is in use. Unmess Posts may already be open: http://localhost:${PORT}/  (or set PORT)` : String(e)); process.exit(1); });
  server.listen(PORT, "127.0.0.1", () => console.log(`Unmess Posts: http://localhost:${PORT}\nBrands and working files: ${DATA}\nExports go to: ${OUT}`));
}
module.exports = { server, trusted, runClaude };
