// Added by By Mel Ross (0.60.0). Unmess Posts brands and the picture library.
// - The base is the Unmess Reels brand: <REELS_HOME>/brand.json + brand.md (written by the reel editor's setup
//   interview): name, main/pop/light colors, head/body fonts (and their files), call to action, word list, assets folder.
// - Posts-only extras (logo, handle, look, voice and words to avoid, stickers per slide, setup answers, color or font
//   overrides) live in a "posts" section of that same brand.json, which the reel editor ignores. Nothing else in the
//   file is changed, and a copy is kept once as brand.json.before-posts.
// - With no Unmess Reels brand, the made-up sample brand (Harbor & Co) is used, and the page says so.
// - Library: only pictures someone chose to save go in library.json. Everything else is "recently used" (a list of
//   file names, about 20, no copies) and can be saved later.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const CFG = require("./config.js");
const APP = __dirname, BR = path.join(CFG.dataDir(), "brands"), SAMPLE = "harbor-co";
const slug = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "brand";
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const home = p => String(p || "").replace(/^~(?=$|\/)/, CFG.HOME);
const POSTS_KEYS = ["logo", "handle", "look", "voice", "stickersPerSlide", "size", "storyMarks", "animation", "setup", "colors", "fonts", "photos", "assetsDir"];

// ---------- the Unmess Reels brand ----------
const reelsFile = () => path.join(CFG.reelsHome(), "brand.json");
function readReels() {
  const f = reelsFile(); if (!fs.existsSync(f)) return null;
  const json = readJSON(f, null); if (!json || typeof json !== "object") return null;
  let md = ""; try { md = fs.readFileSync(path.join(path.dirname(f), "brand.md"), "utf8"); } catch {}
  return { file: f, json, md };
}
function mdSection(md, name) { const m = new RegExp("^##\\s+" + name + "[^\\n]*\\n([\\s\\S]*?)(?=^##\\s|$(?![\\s\\S]))", "mi").exec(md || ""); return m ? m[1].trim() : ""; }
function hex(c) { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || "").trim()); return m ? "#" + m[1].toUpperCase() : null; }
function mix(a, b, t) { const p = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)); const A = p(a), B = p(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("").toUpperCase(); }
// Unmess Reels brand -> the Posts fields it decides. main = text and lines, pop = accent, light = page.
function mapReels(rb, md) {
  const c = rb.colors || {}, ink = hex(c.main) || "#222A22", acc = hex(c.pop) || "#C8664A", paper = hex(c.light) || "#F7F3EA";
  const f = rb.fonts || {}, fam = x => (x && (x.family || (typeof x === "string" ? x : ""))) || "";
  const cta = (typeof rb.cta === "string" && rb.cta) || (rb.cta && rb.cta.text) || mdSection(md, "Call to action").split("\n")[0].replace(/,?\s*(always )?at the end.*$/i, "").replace(/^["“]|["”]$/g, "").trim();
  const g = mdSection(md, "Graphics"), dir = (/(~\/[^\s,;)"'`]+|\/(?:Users|home)\/[^\s,;)"'`]+)/.exec(g) || [])[1] || "";
  const never = mdSection(md, "Rules").split("\n").map(x => x.replace(/^[-*]\s*/, "").trim()).filter(x => /^(no|never)\b/i.test(x));
  return {
    name: rb.name || "My brand",
    colors: { paper, surface: mix(paper, ink, 0.08), ink, accent: acc, accent2: mix(acc, paper, 0.55), soft: mix(acc, paper, 0.75) },
    fonts: { heading: fam(f.head) || "Instrument Serif", body: fam(f.body) || "Libre Franklin", headFile: home(f.head && f.head.file), bodyFile: home(f.body && f.body.file) },
    cta, vocabulary: (rb.vocabulary && rb.vocabulary.corrections) || {}, assetsDir: dir ? home(dir) : "", rules: never
  };
}
const linkOn = () => process.env.UNMESS_LINK_REELS !== "0";
// The Posts folder that follows the Unmess Reels brand: brands/<name>/ with brand.json {"from": "reels"}.
function linkedSlug() {
  const r = readReels(); if (!r || !linkOn()) return null;
  let s = slug(r.json.name || "my-brand"); const own = readJSON(path.join(BR, s, "brand.json"), null);
  if (own && own.from !== "reels") s = s + "-reels";
  return s;
}
function ensureLinked() {
  const s = linkedSlug(); if (!s) return null;
  const d = path.join(BR, s); fs.mkdirSync(path.join(d, "assets"), { recursive: true });
  const f = path.join(d, "brand.json"); if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify({ from: "reels", name: readReels().json.name || s }, null, 2));
  return s;
}
// Copies a brand font file into the brand folder so pages can load it (the original stays where it is).
function fontInto(dir, src) {
  if (!src || !fs.existsSync(src)) return "";
  const dest = path.join(dir, "assets", "fonts", path.basename(src));
  try { if (!fs.existsSync(dest) || fs.statSync(dest).mtimeMs < fs.statSync(src).mtimeMs) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(src, dest); } return "fonts/" + path.basename(src); } catch { return ""; }
}
const DEFAULT = n => ({ name: n, handle: "", colors: { paper: "#F7F3EA", surface: "#ECE6D6", ink: "#222A22", accent: "#C8664A", accent2: "#9DB58A", soft: "#F2D4C4" }, fonts: { heading: "Instrument Serif", body: "Libre Franklin", headingStyle: "italic-mix" }, logo: "", voice: { tone: "Warm, plain, confident.", rules: "Short sentences. Say what to do and what you get. No hype words.", avoid: "" }, look: "paper" });
// The full brand for a linked folder: defaults < Reels base < "posts" section.
function composeLinked(dir) {
  const r = readReels(); if (!r) return null;
  const base = mapReels(r.json, r.md), px = r.json.posts || {}, b = DEFAULT(base.name);
  b.name = base.name; b.colors = Object.assign({}, base.colors, px.colors || {});
  b.fonts = Object.assign(b.fonts, { heading: base.fonts.heading, body: base.fonts.body }, px.fonts || {});
  if (!px.fonts || !px.fonts.headingFile) { const hf = fontInto(dir, base.fonts.headFile); if (hf) b.fonts.headingFile = hf; }
  if (!px.fonts || !px.fonts.bodyFile) { const bf = fontInto(dir, base.fonts.bodyFile); if (bf) b.fonts.bodyFile = bf; }
  if (b.fonts.headingFile && b.fonts.bodyFile && b.fonts.headingFile === b.fonts.bodyFile) delete b.fonts.bodyFile;
  POSTS_KEYS.filter(k => !["colors", "fonts"].includes(k) && px[k] !== undefined).forEach(k => { b[k] = px[k]; });
  b.voice = Object.assign({ tone: "", rules: "", avoid: "" }, px.voice || {});
  if (!px.voice && base.rules.length) b.voice.rules = base.rules.join("\n");
  b.cta = base.cta; b.vocabulary = base.vocabulary; b.assetsDir = px.assetsDir || base.assetsDir; b.from = "reels";
  b.reelsFile = CFG.tilde(r.file);
  return b;
}
// Saving a linked brand writes only the "posts" section of the Unmess Reels brand.json (what differs from the base).
function saveLinked(b) {
  const r = readReels(); if (!r) return false;
  const base = mapReels(r.json, r.md), px = Object.assign({}, r.json.posts || {});
  POSTS_KEYS.filter(k => !["colors", "fonts"].includes(k)).forEach(k => { if (b[k] !== undefined) px[k] = b[k]; });
  const dc = {}; Object.entries(b.colors || {}).forEach(([k, v]) => { if (hex(v) && hex(v) !== base.colors[k]) dc[k] = hex(v); }); if (Object.keys(dc).length) px.colors = dc; else delete px.colors;
  const df = {}; const bf = b.fonts || {};
  if (bf.heading && bf.heading !== base.fonts.heading) df.heading = bf.heading; if (bf.body && bf.body !== base.fonts.body) df.body = bf.body;
  if (bf.headingStyle && bf.headingStyle !== "italic-mix") df.headingStyle = bf.headingStyle;
  ["headingFile", "bodyFile"].forEach(k => { if (bf[k] && !/^fonts\//.test(bf[k])) df[k] = bf[k]; });
  if (Object.keys(df).length) px.fonts = df; else delete px.fonts;
  delete px.from; delete px.reelsFile; delete px.cta;
  // Only the "posts" section ever changes: every other key keeps its value and its place. A save that leaves "posts" as it
  // was (or would add an empty one) writes nothing, so the file is not touched at all.
  if (JSON.stringify(px) === JSON.stringify(r.json.posts || {})) return true;
  const keep = r.file.replace(/\.json$/, ".json.before-posts"); if (!fs.existsSync(keep)) fs.copyFileSync(r.file, keep);
  const next = Object.assign({}, r.json, { posts: px });
  const tmp = r.file + ".tmp-" + process.pid; fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n"); fs.renameSync(tmp, r.file);
  return true;
}

// ---------- brands ----------
function seed() {
  if (fs.existsSync(BR) && fs.readdirSync(BR).some(n => fs.existsSync(path.join(BR, n, "brand.json")))) return;
  fs.mkdirSync(BR, { recursive: true }); fs.cpSync(path.join(APP, "sample-brands", SAMPLE), path.join(BR, SAMPLE), { recursive: true });
}
function list() {
  seed(); const ln = ensureLinked();
  const l = fs.readdirSync(BR).filter(n => fs.existsSync(path.join(BR, n, "brand.json"))).map(n => { const j = readJSON(path.join(BR, n, "brand.json"), {}); return { slug: n, name: n === ln ? (composeLinked(path.join(BR, n)) || j).name : j.name || n, linked: n === ln }; });
  return l.sort((a, b) => (b.linked - a.linked) || (a.slug === SAMPLE) - (b.slug === SAMPLE) || a.name.localeCompare(b.name));
}
// The brand to start with: the one that follows Unmess Reels, else any of the person's own, else the sample.
function pick(want) {
  const l = list();
  if (want) { const s = slug(want); if (l.some(b => b.slug === s)) return { slug: s, note: "" }; throw new Error(`No brand called "${want}". Brands: ${l.map(b => b.slug).join(", ")}.`); }
  const ln = l.find(b => b.linked); if (ln) return { slug: ln.slug, note: "" };
  const own = l.find(b => b.slug !== SAMPLE);
  if (own) return { slug: own.slug, note: "" };
  return { slug: SAMPLE, note: `No Unmess Reels brand found (${CFG.tilde(reelsFile())}), so the sample brand Harbor & Co is used. Set up your brand with the reel editor, or on the Brand tab.` };
}
function bdir(s) { const d = path.join(BR, slug(s)); fs.mkdirSync(path.join(d, "assets"), { recursive: true }); return d; }
function brandOf(s) {
  const d = bdir(s), f = path.join(d, "brand.json"), own = readJSON(f, null);
  if (own && own.from === "reels") { const b = composeLinked(d); if (b) return b; }
  if (!own) { const b = DEFAULT(s); fs.writeFileSync(f, JSON.stringify(b, null, 2)); return b; }
  return own;
}
function saveBrand(s, b) {
  const d = bdir(s), f = path.join(d, "brand.json"), own = readJSON(f, null);
  if (own && own.from === "reels" && saveLinked(b)) { fs.writeFileSync(f, JSON.stringify({ from: "reels", name: b.name }, null, 2)); return; }
  const c = Object.assign({}, b); delete c.reelsFile; fs.writeFileSync(f, JSON.stringify(c, null, 2));
}
function load(want) {
  const p = pick(want), d = bdir(p.slug), sj = readJSON(path.join(d, "slides.json"), null);
  return { slug: p.slug, dir: d, note: p.note, brand: brandOf(p.slug), library: libraryOf(p.slug), recent: recentOf(p.slug), ...(sj && !Array.isArray(sj) ? { slides: sj.slides || null, source: sj.source || null, stories: sj.stories || null, single: sj.single || null } : { slides: sj }) };
}

// ---------- library ----------
// Saved by default: icons, stickers, logos, brand graphics and cutouts. Not saved by default: screenshots, reel stills
// and one-off photos. An item with "saved": false never reaches library.json.
const SAVE_BY_DEFAULT = { icon: true, sticker: true, logo: true, graphic: true, cutout: true, photo: false, pic: false, shot: false, reel: false, me: true };
const defaultSaved = (kind, file) => /^reel\//.test(file || "") ? false : SAVE_BY_DEFAULT[kind] !== undefined ? SAVE_BY_DEFAULT[kind] : false;
const hashOf = f => { try { return crypto.createHash("sha1").update(fs.readFileSync(f)).digest("hex").slice(0, 16); } catch { return ""; } };
function libraryOf(s) { return readJSON(path.join(bdir(s), "library.json"), []).filter(a => a && a.file && a.saved !== false); }
function recentOf(s) { return readJSON(path.join(bdir(s), "recent.json"), []); }
// Writes the library: saved items only, one entry per picture (same bytes = same picture), tags and "used in" kept.
// Unsaved items go to recent.json (newest first, 20 at most, file names only).
function saveLibrary(s, items) {
  const d = bdir(s), keep = [], seen = new Map(), recent = recentOf(s);
  (Array.isArray(items) ? items : []).forEach(a => {
    if (!a || !a.file || /(^|\/)\.\.(\/|$)/.test(a.file)) return;
    if (a.saved === false) { recent.unshift({ file: a.file, kind: a.kind || "photo", name: a.name || path.basename(a.file), at: a.at || new Date().toISOString() }); return; }
    const h = a.hash || hashOf(path.join(d, "assets", a.file));
    if (h && seen.has(h)) { const o = seen.get(h); o.tags = [...new Set([...(o.tags || []), ...(a.tags || [])])]; o.usedIn = [...(o.usedIn || []), ...(a.usedIn || [])].slice(-20); o.fav = o.fav || a.fav; return; }
    const it = Object.assign({}, a, { hash: h || undefined, saved: true }); delete it._src; seen.set(h || a.file, it); keep.push(it);
  });
  const libFiles = new Set(keep.map(a => a.file)), r2 = [], rs = new Set();
  recent.forEach(r => { if (!libFiles.has(r.file) && !rs.has(r.file) && fs.existsSync(path.join(d, "assets", r.file))) { rs.add(r.file); r2.push(r); } });
  fs.writeFileSync(path.join(d, "library.json"), JSON.stringify(keep, null, 2));
  fs.writeFileSync(path.join(d, "recent.json"), JSON.stringify(r2.slice(0, 20), null, 2));
  return { library: keep, recent: r2.slice(0, 20) };
}
// Library items whose name or tags match a visual hint ("calendar", "phone screenshot").
function matchLibrary(lib, hint) {
  const w = String(hint || "").toLowerCase().split(/[^a-z0-9]+/).filter(x => x.length > 2); if (!w.length) return null;
  let best = null, score = 0;
  (lib || []).forEach(a => { if (a.kind === "logo") return; const words = [a.name, ...(a.tags || [])].join(" ").toLowerCase().split(/[^a-z0-9]+/); const s = w.filter(x => words.includes(x)).length * 2 + (a.fav ? 0.5 : 0); if (s > score) { score = s; best = a; } });
  return score >= 2 ? best : null;
}
// Slides, the single post and stories that would be stronger with a picture: Claude's "visual" hint on a frame
// with no picture. Each gets a library match (if any) and the best built-in icon (if any). Nothing is invented.
function needs(d, lib) {
  const CI = globalThis.CI, out = [];
  const add = (where, s) => { if (!s || s.image || s.icon || !s.visual || !String(s.visual).trim()) return; const m = matchLibrary(lib, s.visual); out.push({ where, visual: String(s.visual).trim(), target: s, match: m ? m.name : "", matchFile: m ? m.file : "", icon: CI ? CI.match(s.visual) : "" }); };
  (d.slides || []).forEach((s, i) => { if (s.type === "point" || s.type === "cta") add(`Slide ${i + 1}`, s); else if (s.visual && !s.image) out.push({ where: `Slide ${i + 1}`, visual: String(s.visual).trim(), target: null, match: "", icon: "" }); });
  if (d.single) add("Single post", d.single);
  return out;
}
// --save-assets: the built-in icons a run used are saved to the library as SVG files in the brand's accent color.
function saveUsed(br, d) {
  const CI = globalThis.CI; if (!CI) return 0;
  const icons = new Set([...(d.slides || []), d.single].filter(Boolean).map(s => s.icon).filter(Boolean)); let n = 0;
  const lib = libraryOf(br.slug);
  icons.forEach(name => {
    const file = `icon/${name}.svg`, f = path.join(br.dir, "assets", file); fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, CI.svg(name, (br.brand.colors || {}).accent || "#222222"));
    const used = { post: (d.slides && d.slides[0] && d.slides[0].headline) || "CLI", at: new Date().toISOString() };
    const have = lib.find(a => a.file === file); if (have) { have.usedIn = [...(have.usedIn || []), used].slice(-20); have.lastUsed = used.at; return; }
    lib.push({ file, kind: "icon", name, tags: CI.tags(name).split(" ").slice(0, 6), saved: true, savedAt: used.at, lastUsed: used.at, usedIn: [used] }); n++;
  });
  saveLibrary(br.slug, lib); return n;
}
// Pictures in the Unmess Reels assets folder (named in brand.md "## Graphics"), to pick from on the Library tab.
function assetsFolder(b) {
  const dir = b && b.assetsDir; if (!dir || !fs.existsSync(dir)) return { dir: dir ? CFG.tilde(dir) : "", files: [] };
  const files = []; const walk = (p, depth) => { for (const e of fs.readdirSync(p, { withFileTypes: true })) { if (e.name.startsWith(".")) continue; const f = path.join(p, e.name); if (e.isDirectory() && depth < 2) walk(f, depth + 1); else if (/\.(png|jpe?g|webp|svg|gif)$/i.test(e.name)) files.push(f); if (files.length >= 200) return; } };
  try { walk(dir, 0); } catch {}
  return { dir: CFG.tilde(dir), files };
}
// What the brand kit still needs, for the Brand tab checklist and the first-run setup.
function kit(b, lib) {
  const has = k => (lib || []).some(a => a.kind === k || (k === "sticker" && (a.kind === "icon" || a.kind === "graphic")));
  const setup = (b && b.setup) || {}, skipped = new Set(setup.skipped || []);
  const items = [
    { id: "logo", label: "Logo", done: !!(b && b.logo) },
    { id: "handle", label: "Handle or website", done: !!(b && b.handle && !/yourwebsite|example$/i.test(b.handle)) },
    { id: "photos", label: "A few photos of you", done: has("me") },
    { id: "stickers", label: "Icons, stickers or graphics", done: has("sticker") },
    { id: "look", label: "Look (paper, clean or bold)", done: !!(setup.look || (b && b.look && setup.done && setup.done.includes("look"))) },
    { id: "avoid", label: "Words to avoid", done: !!(b && b.voice && String(b.voice.avoid || "").trim()) }
  ];
  items.forEach(i => { i.skipped = !i.done && skipped.has(i.id); });
  return items;
}
module.exports = { BR, SAMPLE, slug, readReels, mapReels, mdSection, list, pick, load, brandOf, saveBrand, bdir, libraryOf, recentOf, saveLibrary, matchLibrary, needs, saveUsed, assetsFolder, kit, defaultSaved, DEFAULT, linkedSlug };
