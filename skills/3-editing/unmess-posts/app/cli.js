#!/usr/bin/env node
// Added by By Mel Ross (0.59.0). Unmess Posts without the page: a script in, a carousel, a single post and stories out,
// as PNGs, a PDF, slides.json and one editable posts.html. Claude drafts by default (the person's own signed-in CLI);
// --no-ai splits the script as written.
//
//   node cli.js --script f.txt [--brand slug] [--make carousel,single,stories] [--keyword W] [--out dir]
//               [--no-ai] [--html-only] [--save-assets]
const fs = require("fs"), path = require("path"), os = require("os"), { pathToFileURL } = require("url");
const CFG = require("./config.js"), RN = require("./render.js"), BRAND = require("./brand.js");
["engine.js", "story-engine.js", "single-engine.js", "draft.js", "html-export.js", "icons.js"].forEach(f => require(path.join(__dirname, "public", f)));
const { CS, CD, CX, CI } = globalThis;

const USAGE = `Usage: node cli.js --script <file> [--brand <slug>] [--make carousel,single,stories] [--keyword <WORD>]
                   [--out <folder>] [--no-ai] [--html-only] [--save-assets]
  --script       the script or transcript (a text file; "-" reads it from stdin)
  --brand        a brand folder in ${CFG.tilde(BRAND.BR)} (default: your Unmess Reels brand, else the sample)
  --make         any mix of carousel, single, stories (default: carousel,stories)
  --keyword      the ask is "comment <WORD>" (default: save this post)
  --out          where the files go (default: ${CFG.tilde(CFG.exportDir())}/<date>-<headline>)
  --no-ai        don't ask Claude; split the script as written
  --html-only    write only posts.html (no PNGs, no PDF; Chrome isn't needed)
  --save-assets  add the pictures this run used to the brand's library (off by default)`;

function args(argv) {
  const o = { make: "carousel,stories" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => { if (i + 1 >= argv.length) throw new Error(`${a} needs a value`); return argv[++i]; };
    if (a === "--script") o.script = next(); else if (a === "--brand") o.brand = next(); else if (a === "--make") o.make = next();
    else if (a === "--keyword") o.keyword = next(); else if (a === "--out") o.out = next(); else if (a === "--no-ai") o.noAi = true;
    else if (a === "--html-only") o.htmlOnly = true; else if (a === "--save-assets") o.saveAssets = true; else if (a === "-h" || a === "--help") o.help = true;
    else throw new Error(`I don't know "${a}".`);
  }
  return o;
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const say = (...m) => process.stderr.write(m.join(" ") + "\n");

async function draft(o, b, script, A, m) {
  let text = null, note = "";
  if (!o.noAi) {
    const bin = CFG.claudePath();
    if (!bin) note = CFG.CLAUDE_MISSING;
    else if (await CFG.claudeSignedIn(bin) === false) note = CFG.CLAUDE_SIGNIN;
    else { say("Claude is drafting (about 30 to 90 seconds)…"); try { text = await CFG.runClaude(CD.prompt(b, A, script, { make: m })); } catch (e) { note = e.message; } }
    if (note) say(note.replace("or continue without AI.", "so I split your script as written (no AI)."));
  }
  let slides = null, stories = null, single = null;
  if (text) { try { slides = CD.parseSlides(text); } catch (e) { say("Claude's answer had no slides I could read, so the carousel is split as written."); } stories = CD.parseStories(text); single = CD.parseSingle(text); }
  slides = CD.enforceAsk(slides && slides.length ? slides : CD.localSlides(script, A), A);
  stories = CD.storiesFinish(stories && stories.length ? stories : CD.storiesLocal(script, A, slides, "", false), A, "");
  single = single || CD.singleLocal(script, A, b.name);
  return { slides, stories, single, writer: text ? "claude" : "no-ai", note };
}

async function main() {
  const o = args(process.argv.slice(2));
  if (o.help || !o.script) { console.log(USAGE); process.exit(o.help ? 0 : 2); }
  const script = (o.script === "-" ? fs.readFileSync(0, "utf8") : fs.readFileSync(path.resolve(o.script), "utf8")).trim();
  if (!script) throw new Error("The script is empty.");
  const m = CD.make(o.make); if (!m.carousel && !m.single && !m.stories) throw new Error("--make needs carousel, single or stories.");
  const br = BRAND.load(o.brand); if (br.note) say(br.note);
  const b = br.brand, lib = br.library, base = pathToFileURL(br.dir).href;
  const A = { goal: o.keyword ? "comments" : "saves", keyword: (o.keyword || "").toUpperCase(), get: "", ask: CD.defaultAsk(o.keyword ? "comments" : "saves", b.handle), len: "7-9" };
  const d = await draft(o, b, script, A, m);
  // Visuals: built-in icons for slides that would be stronger with a picture; the rest is listed, never invented.
  const needs = BRAND.needs(d, lib);
  needs.forEach(n => { if (n.icon && n.target) n.target.icon = n.icon; });
  const frames = [], [W, H] = { "4:5": [1080, 1350], "3:4": [1080, 1440], "1:1": [1080, 1080] }[b.size || "4:5"] || [1080, 1350];
  const withIcon = s => s.icon ? Object.assign({}, s, { iconSvg: CI.svg(s.icon, b.colors.accent) }) : s;
  if (m.carousel) d.slides.forEach((s, i) => frames.push({ group: "Carousel", label: `Slide ${i + 1}`, w: W, h: H, file: `slide-${String(i + 1).padStart(2, "0")}.png`, html: CS.render(withIcon(s), { brand: b, library: lib, assetBase: base, index: i + 1, total: d.slides.length, look: b.look, pointNo: d.slides.slice(0, i + 1).filter(x => x.type === "point").length }) }));
  if (m.single) { const [w, h] = CS.SINGLE_SIZES[d.single.size || "4:5"]; frames.push({ group: "Single post", label: "Single post", w, h, file: "single-01.png", html: CS.renderSingle(withIcon(d.single), { brand: b, library: lib, assetBase: base }) }); }
  if (m.stories) d.stories.forEach((s, i) => frames.push({ group: "Stories", label: `Story ${i + 1}`, w: 1080, h: 1920, file: `story-${String(i + 1).padStart(2, "0")}.png`, html: CS.renderStory(s, { brand: b, library: lib, assetBase: base, index: i + 1, total: d.stories.length }) }));
  const cover = d.slides[0] || {}, title = CS.plain(cover.headline || d.single.headline || "posts");
  const out = path.resolve(o.out || path.join(CFG.exportDir(), `${today()}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "posts"}`));
  fs.mkdirSync(out, { recursive: true });
  // The HTML file holds its pictures (data URIs), so it can be moved or sent on its own.
  const read = async u => { try { const f = decodeURIComponent(new URL(u).pathname); const ext = path.extname(f).slice(1).toLowerCase(); const mime = ext === "svg" ? "image/svg+xml" : ext === "jpg" ? "image/jpeg" : "image/" + ext; return `data:${mime};base64,${fs.readFileSync(f).toString("base64")}`; } catch { return null; } };
  const inl = []; for (const f of frames) inl.push(Object.assign({}, f, { html: await CX.inlineAssets(f.html, read) }));
  fs.writeFileSync(path.join(out, "posts.html"), CX.buildHtml({ title: `${title} · ${b.name || ""}`, frames: inl }));
  fs.writeFileSync(path.join(out, "slides.json"), JSON.stringify({ source: { type: "script", file: o.script === "-" ? null : path.basename(o.script), writer: d.writer, builtAt: new Date().toISOString() }, slides: m.carousel ? d.slides : [], ...(m.stories ? { stories: d.stories } : {}), ...(m.single ? { single: d.single } : {}), needs: needs.map(n => ({ where: n.where, visual: n.visual, used: n.icon ? "built-in icon " + n.icon : "nothing" })) }, null, 2));
  const made = ["posts.html", "slides.json"];
  if (!o.htmlOnly) {
    if (!CFG.chromePath()) throw new Error("Chrome not found, so no PNGs: install Google Chrome, set CHROME=/path/to/chrome, or use --html-only.");
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "unmess-posts-cli-"));
    try {
      for (const [w, h] of [...new Set(frames.map(f => f.w + "x" + f.h))].map(k => k.split("x").map(Number))) {
        const jobs = frames.filter(f => f.w === w && f.h === h).map(f => { const hf = path.join(work, f.file.replace(/\.png$/, ".html")); fs.writeFileSync(hf, f.html); const dest = path.join(out, f.group === "Stories" ? "stories" : f.group === "Single post" ? "single" : "", f.file); fs.mkdirSync(path.dirname(dest), { recursive: true }); return { url: pathToFileURL(hf).href, out: dest }; });
        await RN.renderStills(jobs, w, h); jobs.forEach(j => made.push(path.relative(out, j.out)));
      }
      const pngs = frames.filter(f => f.group === "Carousel").map(f => path.join(out, f.file));
      if (pngs.length && await RN.pdfFromPngs(pngs, W, H, path.join(out, "carousel (LinkedIn).pdf"))) made.push("carousel (LinkedIn).pdf");
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  }
  if (o.saveAssets) { const n = BRAND.saveUsed(br, d); say(n ? `Saved ${n} picture${n > 1 ? "s" : ""} to the library.` : "Nothing new to save to the library."); }
  console.log(`Unmess Posts: ${d.writer === "claude" ? "drafted by Claude" : "split as written (no AI)"}, ${m.carousel ? d.slides.length + " slides" : "no carousel"}${m.single ? ", 1 single post" : ""}${m.stories ? ", " + d.stories.length + " stories" : ""}.`);
  console.log(`Folder: ${out}`); made.forEach(f => console.log("  " + f));
  if (needs.length) { console.log("Would be stronger with a picture (nothing was invented):"); needs.forEach(n => console.log(`  ${n.where}: ${n.visual}${n.icon ? ` (used the built-in "${n.icon}" icon)` : n.match ? ` (your library has "${n.match}")` : " (add one on the page, or leave it)"}`)); }
}
if (require.main === module) main().catch(e => { say("Unmess Posts: " + (e.message || e)); process.exit(1); });
module.exports = { args, draft };
