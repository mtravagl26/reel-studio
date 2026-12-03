// Added by By Mel Ross (0.59.0). Unmess Posts: "Start from a reel". Finds finished reels on this computer, reads their
// words, pulls still frames. READ ONLY on reel folders: nothing in a reel folder is ever written, moved or deleted.
const fs = require("fs"), path = require("path"), os = require("os"), { execFile } = require("child_process");
const CFG = require("./config.js"), HOME = CFG.HOME;
const list = v => String(v || "").split(path.delimiter).filter(Boolean).map(p => path.resolve(p.replace(/^~(?=$|\/)/, HOME)));
// Where the reel editor keeps one folder per reel: REELS_HOME (default ~/reels), plus any folders in UNMESS_REELS_DIRS.
const ROOTS = [...list(process.env.UNMESS_REELS_DIRS), CFG.reelsHome()].filter((v, i, a) => a.indexOf(v) === i);
// Optional folders of finished MP4s with no reel folder (for example where you keep delivered reels): UNMESS_VIDEO_DIRS.
const VIDEO_DIRS = list(process.env.UNMESS_VIDEO_DIRS);
const BRAND_FILES = ROOTS.map(r => path.join(r, "brand.json"));
const TMP = path.join(os.tmpdir(), "unmess-posts-reels"); fs.mkdirSync(TMP, { recursive: true });
const FILLERS = ["um", "uh", "umm", "uhm", "erm", "hmm", "mm", "mhm", "ah", "er"];
// whisper.cpp models: WHISPER_MODEL, else the ones the reel editor's transcription (HyperFrames) already downloaded.
const WHISPER_MODELS = [process.env.WHISPER_MODEL, path.join(HOME, ".cache/hyperframes/whisper/models/ggml-small.en.bin"), path.join(HOME, ".cache/hyperframes/whisper/models/ggml-base.en.bin")].filter(Boolean);

const run = (cmd, args, opt = {}) => new Promise(r => execFile(cmd, args, { maxBuffer: 64 << 20, ...opt }, (e, so, se) => r({ ok: !e, out: String(so || ""), err: String(se || (e && e.message) || "") })));
const readJSON = f => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const exists = f => { try { return fs.existsSync(f); } catch { return false; } };
const mtime = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const slug = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const which = b => CFG.onPath(b) || ["/opt/homebrew/bin/", "/usr/local/bin/", "/usr/bin/"].map(d => d + b).find(exists);

// Only paths inside the home folder, resolved (no symlink games), are ever read.
function underHome(p) { try { const r = fs.realpathSync(path.resolve(String(p || ""))); return (r === HOME || r.startsWith(HOME + path.sep)) ? r : null; } catch { return null; } }

// A reel folder = a folder holding final.mp4 (the finished render). Words come from, in order:
// master_transcript.json (words on the cut timeline), qa_transcript/transcript.json (Whisper on the finished reel),
// transcript.json or review_reel.json words kept by edl.json "keep" spans.
function words(dir) {
  const norm = a => (Array.isArray(a) ? a : (a && a.words) || []).map(w => ({ text: String(w.text || w.word || "").trim(), start: +(w.start ?? w.s ?? 0), end: +(w.end ?? w.e ?? 0) })).filter(w => w.text);
  let w = norm(readJSON(path.join(dir, "master_transcript.json"))); if (w.length > 5) return { words: w, from: "master_transcript.json" };
  w = norm(readJSON(path.join(dir, "qa_transcript/transcript.json"))); if (w.length > 5) return { words: w, from: "qa_transcript/transcript.json" };
  const edl = readJSON(path.join(dir, "edl.json")), keep = edl && Array.isArray(edl.keep) ? edl.keep : null;
  for (const f of ["transcript.json", "review_reel.json"]) {
    w = norm(readJSON(path.join(dir, f))); if (w.length <= 5) continue;
    if (keep) { let off = 0; const out = []; keep.forEach(([a, b]) => { w.filter(x => x.start >= a - 0.02 && x.start < b).forEach(x => out.push({ ...x, start: x.start - a + off, end: x.end - a + off })); off += b - a; }); if (out.length > 5) return { words: out, from: f + " + edl.json" }; }
    return { words: w, from: f };
  }
  return null;
}
// The reel editor's permanent word list (brand.json "vocabulary": {"corrections": {...}}) fixes names in the words.
function vocab() { const c = {}; BRAND_FILES.forEach(f => { const v = (readJSON(f) || {}).vocabulary; if (v && v.corrections) Object.assign(c, v.corrections); }); return c; }
function prettySlug(name) { return name.replace(/^\d{4}-\d{2}-\d{2}-?/, "").replace(/-/g, " ").replace(/\bv(\d)\b/, "v$1").replace(/^./, c => c.toUpperCase()) || name; }
function reelTitle(dir) {
  const rr = readJSON(path.join(dir, "review_reel.json")); if (rr && rr.title) return String(rr.title);
  const rj = readJSON(path.join(dir, "reel.json")); if (rj && rj.title) return String(rj.title);
  return prettySlug(path.basename(dir));
}
// Hidden behind "Show tests and older versions"; UNMESS_HIDE adds more (a regular expression).
const HIDE = new RegExp("(test|sample|-work$|^\\.)" + (process.env.UNMESS_HIDE ? "|" + process.env.UNMESS_HIDE : ""), "i");

let CACHE = { t: 0, list: [] };
const DUR = readJSON(path.join(TMP, "durations.json")) || {};
function durSync(f) { let st; try { st = fs.statSync(f); } catch { return 0; } const k = f + "|" + st.size + "|" + st.mtimeMs; if (DUR[k] != null) return DUR[k];
  try { const o = require("child_process").execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", f], { timeout: 15000 }).toString(); DUR[k] = parseFloat(o) || 0; } catch { DUR[k] = 0; }
  try { fs.writeFileSync(path.join(TMP, "durations.json"), JSON.stringify(DUR)); } catch { } return DUR[k]; }
function scan(force) {
  if (!force && Date.now() - CACHE.t < 15000) return CACHE.list;
  const list = [];
  for (const root of ROOTS) {
    if (!exists(root)) continue;
    let names = []; try { names = fs.readdirSync(root); } catch { continue; }
    for (const n of names) {
      const dir = path.join(root, n), fin = path.join(dir, "final.mp4");
      if (!exists(fin)) continue;
      const ver = x => +((x.match(/-v(\d+)$/) || [0, 1])[1]), baseOf = x => x.replace(/-v\d+$/, "");
      const w = words(dir), newer = names.some(o => o !== n && baseOf(o) === baseOf(n) && ver(o) > ver(n) && exists(path.join(root, o, "final.mp4")));
      const date = (n.match(/^\d{4}-\d{2}-\d{2}/) || [new Date(mtime(fin)).toISOString().slice(0, 10)])[0];
      list.push({ id: Buffer.from(dir).toString("base64url"), kind: "folder", dir, title: reelTitle(dir), date, time: mtime(fin), mp4: fin, frameSource: exists(path.join(dir, "master.mp4")) ? "master.mp4" : "final.mp4", hasCover: exists(path.join(dir, "cover.jpg")), words: w ? w.words.length : 0, wordsFrom: w ? w.from : null, hidden: HIDE.test(n) || newer, why: HIDE.test(n) ? "test or sample" : newer ? "older version" : "" });
    }
  }
  // Finished MP4s in UNMESS_VIDEO_DIRS with no reel folder (top level + one folder down).
  // A delivered copy of a reel folder's final.mp4 / final_speed.mp4 (same length to 0.15 s) is not listed twice.
  const known = new Set(list.map(r => r.title.toLowerCase())), lens = [];
  list.forEach(r => ["final.mp4", "final_speed.mp4"].forEach(f => { const d = durSync(path.join(r.dir, f)); if (d) lens.push([d, r]); }));
  const walk = (d, depth) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) { const p = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < 1 && !new RegExp("^(raw|archive|covers|b-roll|logos" + (process.env.UNMESS_VIDEO_SKIP ? "|" + process.env.UNMESS_VIDEO_SKIP : "") + ")", "i").test(e.name)) walk(p, depth + 1); continue; }
      if (!/\.mp4$/i.test(e.name) || /\((phone|old version)\)|^\./i.test(e.name)) continue;
      const t = e.name.replace(/\.mp4$/i, ""); if (known.has(t.toLowerCase())) continue;
      const dd = durSync(p), twin = dd && lens.find(([d]) => Math.abs(d - dd) < 0.15); if (twin) { twin[1].delivered = p; continue; }
      list.push({ id: Buffer.from(p).toString("base64url"), kind: "video", dir: d, title: t, date: new Date(mtime(p)).toISOString().slice(0, 10), time: mtime(p), mp4: p, frameSource: path.basename(p), hasCover: exists(path.join(d, t + " cover.jpg")), words: 0, wordsFrom: null, hidden: /new project|untitled/i.test(t), why: /new project|untitled/i.test(t) ? "no title" : "" }); } };
  VIDEO_DIRS.forEach(d => walk(d, 0));
  list.sort((a, b) => b.time - a.time);
  CACHE = { t: Date.now(), list }; return list;
}
// Resolve a ?reel= path (a reel folder, a file inside one, or any MP4 under the home folder).
function fromPath(p) {
  const r = underHome(p); if (!r) return { error: "Only reels inside your home folder can be opened." };
  const st = fs.statSync(r); let dir = st.isDirectory() ? r : path.dirname(r);
  if (st.isDirectory() && !exists(path.join(dir, "final.mp4"))) return { error: "That folder has no final.mp4 (a finished reel) in it." };
  if (!st.isDirectory() && !/\.(mp4|mov|m4v)$/i.test(r)) return { error: "That isn't a video file." };
  const hit = scan(true).find(x => x.mp4 === r || (st.isDirectory() && x.dir === r) || (path.basename(r) === "final.mp4" && x.dir === dir));
  if (hit) return hit;
  return { id: Buffer.from(r).toString("base64url"), kind: "file", dir, title: path.basename(r).replace(/\.[^.]+$/, ""), date: new Date(st.mtimeMs).toISOString().slice(0, 10), time: st.mtimeMs, mp4: r, frameSource: path.basename(r), hasCover: false, words: 0 };
}
function byId(id) { const p = Buffer.from(String(id || ""), "base64url").toString(); const hit = scan().find(x => x.id === id) || scan(true).find(x => x.id === id); if (hit) return hit; const f = fromPath(p); return f.error ? null : f; }

// ---------- cleaning spoken words into a script ----------
function applyVocab(t) { const c = vocab(); Object.keys(c).sort((a, b) => b.length - a.length).forEach(k => { if (k.length < 3) return; t = t.replace(new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), c[k]); }); return t; }
function cleanText(t) {
  let s = " " + String(t).replace(/\s+/g, " ") + " ";
  const F = FILLERS.join("|");
  s = s.replace(new RegExp(`([,.!?]?)\\s+(?:${F})[,.]?(?=\\s)`, "gi"), (m, p) => p ? p : "");          // um, uh ...
  s = s.replace(/,\s*you know,/gi, ",").replace(/([.!?]\s+)you know,\s*/gi, "$1").replace(/^\s*you know,\s*/i, " ").replace(/,\s*you know(?=[.!?])/gi, "");
  s = s.replace(/\b(\w+)(,?\s+\1\b)+/gi, (m, w) => /^(that|had|very|so|no|bye|really|really)$/i.test(w) ? m : w); // "I I", "the the"
  s = s.replace(/\s+([,.!?])/g, "$1").replace(/,([.!?])/g, "$1").replace(/([.!?])\s*,/g, "$1").replace(/,\s*,/g, ",").replace(/\s{2,}/g, " ").trim();
  s = s.replace(/(^|[.!?]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\bi\b/g, "I");
  return applyVocab(s);
}
// Paragraphs: the hook (first sentence) alone, then a new paragraph at a long pause or after about 3 sentences / 45 words.
function toScript(ws) {
  const sents = []; let cur = [], lastEnd = null;
  ws.forEach((w, k) => { const gap = lastEnd == null ? 0 : w.start - lastEnd; if (cur.length && gap > 1.2 && !/[.!?]$/.test(cur[cur.length - 1].text)) { cur[cur.length - 1].text += "."; } if (cur.length && /[.!?]$/.test(cur[cur.length - 1].text)) { sents.push({ words: cur, gap: cur._gap || 0 }); cur = []; } if (!cur.length) cur._gap = gap; cur.push({ ...w }); lastEnd = w.end; });
  if (cur.length) sents.push({ words: cur, gap: cur._gap || 0 });
  const S = sents.map(s => ({ text: cleanText(s.words.map(w => w.text).join(" ")), gap: s.gap })).filter(s => s.text && /[a-z0-9]/i.test(s.text));
  const paras = []; let p = [];
  S.forEach((s, k) => { const wc = p.reduce((n, x) => n + x.text.split(" ").length, 0); if (p.length && (k === 1 || s.gap > 0.75 || p.length >= 3 || wc > 45)) { paras.push(p.map(x => x.text).join(" ")); p = []; } p.push(s); });
  if (p.length) paras.push(p.map(x => x.text).join(" "));
  return paras.join("\n\n");
}
function textToScript(raw) { const se = cleanText(raw).split(/(?<=[.!?])\s+/).filter(Boolean); const out = []; let p = []; se.forEach((s, k) => { if (p.length && (k === 1 || p.length >= 3)) { out.push(p.join(" ")); p = []; } p.push(s); }); if (p.length) out.push(p.join(" ")); return out.join("\n\n"); }

// ---------- local transcription (only if whisper-cli and a model are already on this computer) ----------
function whisperReady() { const b = which("whisper-cli"), m = WHISPER_MODELS.find(exists); return b && m ? { bin: b, model: m } : null; }
async function transcribe(mp4) {
  const W = whisperReady(); if (!W) return { error: "No local Whisper (whisper-cli and a model) on this computer. Paste the transcript instead." };
  const base = path.join(TMP, "w-" + Date.now()); await run("ffmpeg", ["-v", "error", "-y", "-i", mp4, "-vn", "-ac", "1", "-ar", "16000", base + ".wav"]);
  if (!exists(base + ".wav")) return { error: "Couldn't read the audio in that video." };
  const prompt = BRAND_FILES.map(f => ((readJSON(f) || {}).vocabulary || {}).prompt).filter(Boolean).join(" ");
  const r = await run(W.bin, ["-m", W.model, "-f", base + ".wav", "-oj", "-of", base, "-np", ...(prompt ? ["--prompt", prompt] : [])], { timeout: 600000 });
  const j = readJSON(base + ".json"); fs.rmSync(base + ".wav", { force: true }); fs.rmSync(base + ".json", { force: true });
  if (!j || !j.transcription) return { error: "Whisper didn't finish: " + r.err.slice(0, 200) };
  const segs = j.transcription.map(s => ({ text: s.text.trim(), start: (s.offsets.from || 0) / 1000, end: (s.offsets.to || 0) / 1000 })).filter(s => s.text && !/^\[.*\]$/.test(s.text));
  const ws = []; segs.forEach(s => { const t = s.text.split(/\s+/), d = (s.end - s.start) / Math.max(1, t.length); t.forEach((x, i) => ws.push({ text: x, start: s.start + i * d, end: s.start + (i + 1) * d })); });
  return { words: ws, from: "Whisper on this computer (" + path.basename(W.model) + ")" };
}

// ---------- frames ----------
async function duration(f) { const r = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", f]); return parseFloat(r.out) || 0; }
async function sharpness(files) {
  // ffmpeg blurdetect: lower = sharper. Runs once over all candidate stills.
  const list = path.join(TMP, "bl-" + Date.now() + ".txt"); fs.writeFileSync(list, files.map(f => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"));
  const r = await run("ffmpeg", ["-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-vf", "scale=540:-2,blurdetect=block_width=32:block_height=32,metadata=print:file=-", "-f", "null", "-"]); fs.rmSync(list, { force: true });
  return [...r.out.matchAll(/lavfi\.blur=([\d.]+)/g)].map(m => +m[1]);
}
// Face check: Apple Vision on a Mac (compiled from faces.swift on first use). Elsewhere frames are ranked on sharpness only.
async function faces(files, binDir, src) {
  const t = await CFG.swiftTool(src || path.join(__dirname, "faces.swift"), path.join(binDir, "faces")); if (t.error) return {};
  const r = await run(t.path, files, { timeout: 120000 }); const o = {}; r.out.split("\n").forEach(l => { try { const j = JSON.parse(l); o[j.f] = j; } catch { } }); return o;
}
// 24 candidates spread over the reel (skipping the first and last 4%), 8 slots of 3; the best still in each slot wins:
// sharp first, a clear face next. Suggested cover = the best face in the first 40% (where people usually look at the camera).
async function frames(reel, outDir, binDir, facesSrc, want = 8) {
  const src = reel.frameSource && reel.kind === "folder" ? path.join(reel.dir, reel.frameSource) : reel.mp4;
  const dur = await duration(src); if (!dur) return { error: "Couldn't read that video." };
  fs.mkdirSync(outDir, { recursive: true }); const tmp = path.join(TMP, "c-" + Date.now()); fs.mkdirSync(tmp, { recursive: true });
  const N = want * 3, a = dur * 0.04, b = dur * 0.96, times = Array.from({ length: N }, (_, i) => +(a + (b - a) * (i + 0.5) / N).toFixed(2));
  const files = [];
  for (let i = 0; i < N; i += 6) await Promise.all(times.slice(i, i + 6).map(async (t, k) => { const f = path.join(tmp, `c${String(i + k).padStart(2, "0")}.jpg`); await run("ffmpeg", ["-v", "error", "-y", "-ss", String(t), "-i", src, "-frames:v", "1", "-q:v", "3", f]); files[i + k] = f; }));
  const ok = files.filter(exists); const bl = await sharpness(ok), fc = await faces(ok, binDir, facesSrc);
  const C = ok.map((f, k) => { const F = fc[f] || {}; const blur = bl[k] ?? 10; const sharp = Math.max(0, 1 - blur / 12); return { f, t: times[files.indexOf(f)], blur, faces: F.faces || 0, area: F.area || 0, q: F.q || 0, score: sharp * 1.0 + (F.faces ? 0.35 + (F.q || 0) * 0.6 : 0) }; });
  const picked = []; for (let s = 0; s < want; s++) { const slot = C.filter(c => Math.floor(times.indexOf(c.t) / 3) === s); if (slot.length) picked.push(slot.sort((x, y) => y.score - x.score)[0]); }
  const early = picked.filter(c => c.t <= dur * 0.4 && c.faces); const cover = (early.length ? early : picked).slice().sort((x, y) => (y.q + y.area * 2 + y.score * 0.3) - (x.q + x.area * 2 + x.score * 0.3))[0];
  const tag = slug(reel.title).slice(0, 30) || "reel";
  const out = picked.map((c, k) => { const name = `${tag}-${String(Math.round(c.t * 10)).padStart(4, "0")}.jpg`; fs.copyFileSync(c.f, path.join(outDir, name)); return { name, t: c.t, faces: c.faces, sharp: +(1 - c.blur / 12).toFixed(2), q: +c.q.toFixed(2), cover: c === cover }; });
  fs.rmSync(tmp, { recursive: true, force: true });
  return { frames: out, duration: dur, from: path.basename(src) };
}
async function thumb(reel) {
  if (reel.hasCover) { const c = reel.kind === "folder" ? path.join(reel.dir, "cover.jpg") : path.join(reel.dir, reel.title + " cover.jpg"); if (exists(c)) return c; }
  const f = path.join(TMP, "thumb-" + reel.id.slice(-40) + ".jpg"); if (exists(f)) return f;
  const d = await duration(reel.mp4); await run("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.min(2, d / 3)), "-i", reel.mp4, "-frames:v", "1", "-vf", "scale=270:-2", "-q:v", "4", f]); return exists(f) ? f : null;
}
async function readReel(reel) {
  let w = reel.kind === "folder" ? words(reel.dir) : null;
  return w;
}
module.exports = { ROOTS, VIDEO_DIRS, words, HIDE, scan, byId, fromPath, underHome, readReel, transcribe, whisperReady, toScript, textToScript, cleanText, frames, thumb, TMP };
