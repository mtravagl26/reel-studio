// Added by By Mel Ross (0.59.0). Unmess Posts unit tests: paths stay inside the home folder, the health check and who
// may call the server, transcript cleanup, the single post, the command line, the brand from Unmess Reels (and the
// sample when there is none), "needs a graphic" hints, and the library (unsaved pictures never reach library.json).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { app, root, fakeHome, mockClaude, startServer, req, has } from "./unmess-posts-helpers.mjs";

const require = createRequire(import.meta.url);
["engine.js", "story-engine.js", "single-engine.js", "draft.js", "html-export.js", "icons.js"].forEach((f) => require(path.join(app, "public", f)));
const { CS, CD, CI, CX } = globalThis;
const SCRIPT = "Close your books in 15 minutes a week.\n\nMost small teams wait for month end. Then it takes a whole day.\n\nReconcile every Friday: match the bank feed and flag anything odd.\n\nFile every receipt the day you get it.\n\nSave this for your next Friday close.\n";
const env0 = { NO_PROXY: "*", no_proxy: "*", HTTP_PROXY: "", HTTPS_PROXY: "", NODE_USE_ENV_PROXY: "", GIPHY_OPT_IN: "0" };
// brand.js reads where things live when it is loaded, so each brand test loads it fresh in a child process.
function inChild(home, code, extra = {}) {
  const r = spawnSync(process.execPath, ["-e", code], { cwd: app, encoding: "utf8", env: { ...process.env, ...env0, HOME: home, REELS_HOME: path.join(home, "reels"), UNMESS_POSTS_HOME: path.join(home, "posts-data"), ...extra } });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  return JSON.parse(r.stdout.trim().split("\n").pop());
}
function reelsBrand(home, extra = {}) {
  fs.mkdirSync(path.join(home, "reels", "fonts"), { recursive: true });
  fs.writeFileSync(path.join(home, "reels", "fonts", "Head.ttf"), "not really a font");
  fs.writeFileSync(path.join(home, "reels", "brand.json"), JSON.stringify({ name: "Sam Rivera", pacing: "natural", colors: { main: "#1A1A1A", pop: "#FF5A36", light: "#FFF6EE", caption: "#FFFFFF" }, fonts: { head: { family: "Montserrat", file: "~/reels/fonts/Head.ttf", weight: 700 }, body: { family: "Inter", file: "~/reels/fonts/missing.ttf" } }, vocabulary: { corrections: { "sam rivra": "Sam Rivera" } }, ...extra }, null, 2));
  fs.writeFileSync(path.join(home, "reels", "brand.md"), "# Sam's reel brand\n\n## Graphics\nClean and minimal. Assets in ~/reels/assets\n\n## Call to action\n\"Comment GUIDE and I'll send it\", always at the end\n\n## Rules\n- No neon.\n- Never use the word hustle.\n");
}

test("paths: a request can't climb out of its folder", () => {
  const CFG = require(path.join(app, "config.js"));
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "unmess-posts-within-"));
  assert.ok(CFG.within(base, "brands/x/brand.json").startsWith(base + path.sep));
  for (const bad of ["../etc/passwd", "../../x", "a/../../b", "/etc/passwd"]) assert.ok(!fs.existsSync(CFG.within(base, bad)) && CFG.inside(base, CFG.within(base, bad)), bad);
  assert.equal(CFG.inside(base, path.join(base, "..")), false);
});

test("server: health answers local pages only, other sites and hosts are refused, reels must be in the home folder", async () => {
  const home = fakeHome(), s = await startServer({ home, env: env0 });
  try {
    const h = await req(s.port, "/api/health", { headers: { Origin: "http://localhost:4300" } });
    assert.deepEqual(h.json, { app: "unmess-posts", ok: true });
    assert.equal(h.headers["access-control-allow-origin"], "http://localhost:4300");
    assert.equal((await req(s.port, "/api/health", { headers: { Origin: "https://example.com" } })).headers["access-control-allow-origin"], undefined);
    assert.equal((await req(s.port, "/api/health", { headers: { Host: "evil.example" } })).status, 403, "DNS rebinding: other host names are refused");
    assert.equal((await req(s.port, "/api/brand?brand=harbor-co", { method: "POST", headers: { Origin: "https://example.com" }, body: {} })).status, 403, "another website can't post");
    const out = await req(s.port, "/api/reel-open?brand=harbor-co", { method: "POST", body: { path: "/etc" } });
    assert.equal(out.status, 400); assert.match(out.json.error, /home|not found|inside/i);
    assert.equal((await req(s.port, "/brands/../../etc/passwd")).status, 404);
    const b = await req(s.port, "/api/brands"); assert.deepEqual(b.json.map((x) => x.slug), ["harbor-co"]); assert.match(b.json[0].note, /sample brand Harbor & Co/);
  } finally { await s.stop(); }
});

test("transcripts: fillers and doubled words go, the words stay", () => {
  const R = require(path.join(app, "reels.js"));
  const t = R.cleanText("Um, so you know, closing your books takes takes fifteen minutes. Uh, most teams, like, wait.");
  assert.doesNotMatch(t, /\b(um|uh)\b/i); assert.doesNotMatch(t, /takes takes/); assert.match(t, /closing your books takes fifteen minutes/i);
  const sc = R.toScript([{ text: "Um,", start: 0, end: 0.2 }, { text: "hello", start: 0.3, end: 0.5 }, { text: "there.", start: 0.5, end: 0.8 }, { text: "Next", start: 3.5, end: 3.7 }, { text: "idea.", start: 3.7, end: 4 }]);
  assert.match(sc, /^Hello there\./); assert.match(sc, /\n\nNext idea\./, "a long pause starts a new paragraph");
});

test("single post: drafts from the script, three layouts render, checks catch long or off-brand posts", () => {
  const brand = JSON.parse(fs.readFileSync(path.join(app, "sample-brands", "harbor-co", "brand.json"), "utf8"));
  const s = CD.singleLocal(SCRIPT, { goal: "saves" }, brand.name);
  assert.equal(s.layout, "points"); assert.ok(s.points.length >= 3 && s.points.length <= 5, JSON.stringify(s.points)); assert.match(s.headline, /15 minutes/);
  assert.deepEqual(CD.lintSingle(s, brand).filter((x) => x.level === "fix"), []);
  for (const layout of ["points", "quote", "stat"]) {
    const html = CS.renderSingle({ ...s, layout, quote: "Small and steady beats one big day.", by: "Harbor & Co", stat: "15 min", label: "a week" }, { brand, assetBase: "" });
    assert.match(html, /data-box/); assert.doesNotMatch(html, /<img/, `${layout}: looks finished with no picture`);
  }
  assert.match(CS.renderSingle({ ...s, size: "1:1" }, { brand, assetBase: "" }), /height:1080px/);
  const long = CD.singleFinish({ layout: "points", headline: "One", points: Array(5).fill("these are some very long points with lots and lots of extra words") });
  assert.ok(CD.lintSingle(long, brand).some((x) => /words/.test(x.msg)));
  assert.ok(CD.lintSingle({ ...s, headline: "We leverage synergy" }, brand).some((x) => /never-use/.test(x.msg)));
  assert.equal(CD.singleFinish({ layout: "stat", stat: "lots" }).layout, "points", "a stat needs a number");
  const p = CD.prompt(brand, { goal: "saves", ask: "Save this", len: "7-9" }, SCRIPT, { make: "carousel,single,stories" });
  assert.match(p, /SINGLE POST/); assert.match(p, /about 40 words/); assert.match(p, /STORIES/); assert.match(p, /"visual"/); assert.match(p, /Never invent a logo/);
  assert.doesNotMatch(CD.prompt(brand, { goal: "saves", ask: "x" }, SCRIPT, { make: "carousel" }), /SINGLE POST|STORIES/);
});

test("command line: no AI, every kind, HTML only; with Claude it lists what needs a graphic and uses built-in icons", async () => {
  const home = fakeHome(), f = path.join(home, "script.txt"); fs.writeFileSync(f, SCRIPT);
  const run = (args, extra = {}) => spawnSync(process.execPath, [path.join(app, "cli.js"), ...args], { encoding: "utf8", env: { ...process.env, ...env0, HOME: home, REELS_HOME: path.join(home, "reels"), UNMESS_POSTS_HOME: path.join(home, "posts-data"), UNMESS_EXPORT_DIR: path.join(home, "exports"), ...extra } });
  const a = run(["--script", f, "--no-ai", "--make", "carousel,single,stories", "--html-only", "--keyword", "close", "--out", path.join(home, "a")]);
  assert.equal(a.status, 0, a.stderr); assert.match(a.stdout, /split as written/); assert.match(a.stderr, /sample brand/);
  const html = fs.readFileSync(path.join(home, "a", "posts.html"), "utf8"), j = JSON.parse(fs.readFileSync(path.join(home, "a", "slides.json"), "utf8"));
  for (const g of ["Carousel", "Single post", "Stories"]) assert.match(html, new RegExp(`<h2>${g}</h2>`));
  assert.match(html, /Save PNG/); assert.doesNotMatch(html, /src=&quot;\/brands\//, "pictures are inside the file"); assert.match(html, /data:image\/svg\+xml;base64/);
  assert.equal(j.slides.at(-1).type, "keyword"); assert.equal(j.slides.at(-1).keyword, "CLOSE"); assert.equal(j.single.layout, "points"); assert.equal(j.stories.length, 4);
  assert.ok(!fs.existsSync(path.join(home, "a", "slide-01.png")), "--html-only makes no PNGs");
  const bin = mockClaude(home), b = run(["--script", f, "--make", "carousel,single", "--html-only", "--out", path.join(home, "b")], { CLAUDE_BIN: bin, MOCK_CLAUDE: "ok" });
  assert.equal(b.status, 0, b.stderr); assert.match(b.stdout, /drafted by Claude/); assert.match(b.stdout, /stronger with a picture/); assert.match(b.stdout, /built-in "calendar" icon/);
  const jb = JSON.parse(fs.readFileSync(path.join(home, "b", "slides.json"), "utf8"));
  assert.equal(jb.single.layout, "stat"); assert.ok(jb.needs.some((n) => /icon calendar/.test(n.used)));
  assert.ok(!fs.existsSync(path.join(home, "posts-data", "brands", "harbor-co", "assets", "icon")), "nothing saved without --save-assets");
  const c = run(["--script", f, "--make", "carousel", "--html-only", "--save-assets", "--out", path.join(home, "c")], { CLAUDE_BIN: bin, MOCK_CLAUDE: "ok" });
  assert.equal(c.status, 0, c.stderr); const lib = JSON.parse(fs.readFileSync(path.join(home, "posts-data", "brands", "harbor-co", "library.json"), "utf8"));
  assert.ok(lib.some((x) => x.file === "icon/calendar.svg" && x.saved && x.usedIn.length), "--save-assets keeps the icons it used");
  const d = run(["--script", f, "--html-only", "--out", path.join(home, "d")], { CLAUDE_BIN: bin, MOCK_CLAUDE: "signin" });
  assert.equal(d.status, 0); assert.match(d.stderr, /claude auth login/); assert.match(d.stdout, /split as written/);
  assert.notEqual(run(["--make", "carousel"]).status, 0, "--script is required");
});

test("brand: Unmess Reels brand.json + brand.md are the base, Posts extras go in a 'posts' section, no brand = the sample", () => {
  const home = fakeHome(); reelsBrand(home);
  const r = inChild(home, `const B=require("./brand.js");const l=B.list();const b=B.load();console.log(JSON.stringify({l,slug:b.slug,brand:b.brand,note:b.note}))`);
  assert.equal(r.slug, "sam-rivera"); assert.equal(r.l[0].linked, true); assert.equal(r.note, "");
  assert.deepEqual([r.brand.colors.ink, r.brand.colors.accent, r.brand.colors.paper], ["#1A1A1A", "#FF5A36", "#FFF6EE"]);
  assert.equal(r.brand.fonts.heading, "Montserrat"); assert.equal(r.brand.fonts.headingFile, "fonts/Head.ttf"); assert.equal(r.brand.fonts.bodyFile, undefined, "a missing font file falls back to the named font");
  assert.equal(r.brand.cta, "Comment GUIDE and I'll send it"); assert.match(r.brand.voice.rules, /hustle/); assert.equal(r.brand.assetsDir, path.join(home, "reels", "assets"));
  const w = inChild(home, `const B=require("./brand.js");const b=B.load().brand;b.handle="@samrivera";b.look="bold";b.colors.accent2="#123456";b.voice.avoid="hustle";B.saveBrand("sam-rivera",b);console.log(JSON.stringify(B.load().brand))`);
  const saved = JSON.parse(fs.readFileSync(path.join(home, "reels", "brand.json"), "utf8"));
  assert.deepEqual(saved.posts.colors, { accent2: "#123456" }, "only what differs from the Reels brand is kept");
  assert.equal(saved.posts.handle, "@samrivera"); assert.equal(saved.posts.look, "bold"); assert.equal(saved.pacing, "natural"); assert.equal(saved.colors.pop, "#FF5A36", "the reel editor's own keys are untouched");
  assert.ok(fs.existsSync(path.join(home, "reels", "brand.json.before-posts")));
  assert.equal(w.handle, "@samrivera"); assert.equal(w.colors.accent2, "#123456");
  // The reel editor reads the same file and ignores "posts".
  if (has("python3", ["--version"])) {
    const py = spawnSync("python3", ["-c", "import sys,json;sys.path.insert(0,sys.argv[1]);import theme;b=theme.load_brand(home=sys.argv[2],quiet=True);print(json.dumps({'name':b.get('name'),'pop':b['colors']['pop']}))", path.join(root, "skills", "3-editing", "reel-editor", "scripts"), path.join(home, "reels")], { encoding: "utf8", env: { ...process.env, HOME: home, REELS_HOME: path.join(home, "reels") } });
    assert.equal(py.status, 0, py.stderr); assert.deepEqual(JSON.parse(py.stdout.trim().split("\n").pop()), { name: "Sam Rivera", pop: "#FF5A36" });
  }
  const none = fakeHome(), s = inChild(none, `const B=require("./brand.js");const b=B.load();console.log(JSON.stringify({slug:b.slug,note:b.note,name:b.brand.name}))`);
  assert.equal(s.slug, "harbor-co"); assert.match(s.note, /No Unmess Reels brand found/); assert.match(s.name, /sample/);
  const kit = inChild(home, `const B=require("./brand.js");const b=B.load();console.log(JSON.stringify(B.kit(b.brand,b.library)))`);
  assert.deepEqual(kit.filter((k) => !k.done).map((k) => k.id), ["logo", "photos", "stickers", "look"]);
});

test("needs a graphic: Claude's hints are matched to the library first, then a built-in icon; nothing is invented", () => {
  const B = require(path.join(app, "brand.js"));
  const d = { slides: [{ type: "cover", headline: "x" }, { type: "point", headline: "Plan the week", visual: "calendar" }, { type: "point", headline: "Pay day", visual: "money jar" }, { type: "point", headline: "Sunsets", visual: "a sunset at the beach" }, { type: "point", headline: "Has one", visual: "calendar", image: "pic/a.jpg" }], single: { layout: "points", visual: "phone screenshot" } };
  const lib = [{ file: "sticker/jar.png", kind: "sticker", name: "Tip jar", tags: ["money", "jar"] }, { file: "logo/l.png", kind: "logo", name: "money logo", tags: ["money"] }];
  const n = B.needs(d, lib);
  assert.deepEqual(n.map((x) => x.where), ["Slide 2", "Slide 3", "Slide 4", "Single post"]);
  assert.equal(n[0].icon, "calendar"); assert.equal(n[1].match, "Tip jar", "library first, never the logo"); assert.equal(n[2].icon, "", "no built-in fits a sunset"); assert.equal(n[3].icon, "phone");
  assert.equal(CI.NAMES.length >= 20, true); for (const k of CI.NAMES) assert.match(CI.svg(k), /^<svg [^>]*viewBox="0 0 24 24"[^>]*stroke="currentColor"/);
  assert.match(CS.render({ type: "point", headline: "x", body: "y", icon: "calendar" }, { brand: JSON.parse(fs.readFileSync(path.join(app, "sample-brands", "harbor-co", "brand.json"), "utf8")), library: [], assetBase: "", index: 2, total: 3 }), /class="ic"/);
});

test("library: saved by default only for icons, stickers, logos, graphics and cutouts; unsaved pictures never reach library.json", () => {
  const B = require(path.join(app, "brand.js"));
  for (const k of ["icon", "sticker", "logo", "graphic", "cutout"]) assert.equal(B.defaultSaved(k), true, k);
  for (const k of ["shot", "pic", "photo"]) assert.equal(B.defaultSaved(k), false, k);
  assert.equal(B.defaultSaved("sticker", "reel/frame.jpg"), false, "reel stills are never saved by default");
  const home = fakeHome();
  const r = inChild(home, `const fs=require("fs"),path=require("path"),B=require("./brand.js");const d=B.bdir("t");fs.mkdirSync(path.join(d,"assets","sticker"),{recursive:true});fs.mkdirSync(path.join(d,"assets","shot"),{recursive:true});
    fs.writeFileSync(path.join(d,"assets","sticker","a.png"),"same");fs.writeFileSync(path.join(d,"assets","sticker","b.png"),"same");fs.writeFileSync(path.join(d,"assets","shot","s.png"),"screen");
    B.saveLibrary("t",[{file:"sticker/a.png",kind:"sticker",name:"a",tags:["star"]},{file:"sticker/b.png",kind:"sticker",name:"b",tags:["gold"]},{file:"shot/s.png",kind:"shot",name:"screen",saved:false}]);
    const lib=JSON.parse(fs.readFileSync(path.join(d,"library.json"),"utf8")),rec=JSON.parse(fs.readFileSync(path.join(d,"recent.json"),"utf8"));
    const again=B.saveLibrary("t",[...lib,{file:"shot/s.png",kind:"shot",name:"screen",saved:true}]);console.log(JSON.stringify({lib,rec,again:again.library.map(x=>x.file),recent2:again.recent.map(x=>x.file)}))`);
  assert.deepEqual(r.lib.map((x) => x.file), ["sticker/a.png"], "same picture twice = one entry");
  assert.deepEqual(r.lib[0].tags, ["star", "gold"]); assert.ok(r.lib[0].hash);
  assert.ok(!JSON.stringify(r.lib).includes("shot/s.png"), "the unsaved screenshot is not in library.json");
  assert.deepEqual(r.rec.map((x) => x.file), ["shot/s.png"], "it is in recently used instead");
  assert.deepEqual(r.again, ["sticker/a.png", "shot/s.png"], "starring it saves it"); assert.deepEqual(r.recent2, [], "and takes it out of recently used");
});
