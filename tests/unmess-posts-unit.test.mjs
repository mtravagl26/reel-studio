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

// Added in review (0.60.0). Saving a brand that comes from Unmess Reels changes only the "posts" section of brand.json.
test("brand file: saving changes only 'posts'; every other key keeps its value and place; a save with nothing new writes nothing", () => {
  const home = fakeHome(); reelsBrand(home);
  const f = path.join(home, "reels", "brand.json"), odd = JSON.parse(fs.readFileSync(f, "utf8"));
  // a hand-edited file: its own key order, an unknown key, tabs, numbers written the long way
  const raw = "{\n\t\"zeta\": [1, 2.50, {\"deep\": null}],\n\t\"name\": \"Sam Rivera\",   \"speed\": 1.10,\n\t\"colors\": " + JSON.stringify(odd.colors) + ",\n\t\"fonts\": " + JSON.stringify(odd.fonts) + ",\n\t\"pacing\": \"natural\",\n\t\"outlines\": {\"titles\": true},\n\t\"look_colors\": {\"lamplight\": {\"pop\": \"#F2A541\"}}\n}";
  fs.writeFileSync(f, raw); const before = JSON.parse(raw);
  const save = (set) => inChild(home, `const B=require("./brand.js");const b=B.load().brand;${set}B.saveBrand(B.load().slug,b);console.log("{}")`);
  const check = (why) => { const after = JSON.parse(fs.readFileSync(f, "utf8")), rest = { ...after }; delete rest.posts; assert.deepEqual(rest, before, why + ": every other key reads the same"); assert.deepEqual(Object.keys(after), [...Object.keys(before), "posts"], why + ": same order, with 'posts' last"); return after; };
  save(`b.handle="@samrivera";`);
  assert.equal(check("1st save").posts.handle, "@samrivera"); assert.equal(fs.readFileSync(f + ".before-posts", "utf8"), raw, "the backup is the file as it was before the 1st save");
  const bytes = fs.readFileSync(f, "utf8"), when = fs.statSync(f).mtimeMs;
  save(""); assert.equal(fs.readFileSync(f, "utf8"), bytes, "a save with nothing new leaves the file byte for byte"); assert.equal(fs.statSync(f).mtimeMs, when, "and does not write it at all");
  save(`b.handle="@sam";b.colors.accent="#123456";`);
  const last = check("later save"); assert.equal(last.posts.handle, "@sam"); assert.equal(last.posts.colors.accent, "#123456"); assert.equal(last.colors.pop, "#FF5A36", "the reel colors are not touched");
  assert.equal(fs.readFileSync(f + ".before-posts", "utf8"), raw, "a later save does not replace the backup");
});

// Added in review (0.60.0). With a comment keyword set, the last story is the keyword ask, whatever Claude wrote.
test("stories: the keyword ask is always the last story, and a competing closing ask is dropped", () => {
  const A = { goal: "comments", keyword: "GUIDE", get: "", ask: "", len: "7-9" };
  const claude = [{ type: "teaser", kicker: "New reel", headline: "Close your books weekly" }, { type: "point", kicker: "Why", headline: "Month end takes a day" }, { type: "poll", kicker: "Quick poll", headline: "Do you do this?", options: "Yes / No" }, { type: "point", kicker: "Before you go", headline: "Save this for your next content day" }];
  let out = CD.storiesFinish(claude, A, ""); const last = out[out.length - 1];
  assert.deepEqual([last.type, last.keyword], ["ask", "GUIDE"], "the keyword ask is last"); assert.equal(out.some((s) => /save this/i.test(s.headline)), false, "the 'save this' story is gone"); assert.equal(out.length, 4);
  out = CD.storiesFinish([{ type: "ask", kicker: "Want it?", headline: "Save this post" }, ...claude.slice(0, 3)], A, "");
  assert.deepEqual(out.map((s) => s.type), ["teaser", "point", "poll", "ask"], "an ask Claude put 1st moves to the end"); assert.equal(out[3].keyword, "GUIDE"); assert.doesNotMatch(out[3].headline, /save this post/i);
  out = CD.storiesFinish([...claude.slice(0, 3), ...claude.slice(0, 3), ...claude.slice(0, 3)], A, ""); assert.equal(out.length, 6, "6 at most"); assert.equal(out[5].keyword, "GUIDE");
  const saves = CD.storiesFinish([...claude.slice(0, 3), { type: "ask", kicker: "One thing", headline: "Save this for *later*" }], { goal: "saves", ask: "Save the post", len: "7-9" }, "");
  assert.equal(saves[3].headline, "Save this for *later*", "with no keyword, Claude's wording for the ask is kept");
});

// Added in review (0.60.0). Two draft-quality fixes: a body that repeats the headline, and stickers that fit the slide.
test("draft: a body that opens with the headline loses that line; a sticker named for a word on the slide goes first", () => {
  assert.equal(CD.dropRepeat({ type: "point", headline: "**Reconcile** every Friday", body: "Reconcile every Friday. Match the bank feed." }).body, "Match the bank feed.");
  assert.equal(CD.dropRepeat({ type: "point", headline: "Reconcile every Friday", body: "Reconcile every Friday!" }).body, "");
  assert.equal(CD.dropRepeat({ type: "point", headline: "Reconcile every Friday", body: "Match the bank feed. Then flag anything odd." }).body, "Match the bank feed. Then flag anything odd.", "a different opening is kept");
  assert.equal(CD.dropRepeat({ type: "point", headline: "Friday", body: "Friday is when the bank feed settles." }).body, "Friday is when the bank feed settles.", "a sentence that only starts with the headline is kept");
  const sl = CD.enforceAsk([{ type: "cover", headline: "Books" }, { type: "point", headline: "File every receipt", body: "File every receipt. The day it arrives." }], { goal: "saves", ask: "Save the post", len: "7-9" });
  assert.equal(sl[1].body, "The day it arrives.", "the clean-up runs on every draft");
  const brand = JSON.parse(fs.readFileSync(path.join(app, "sample-brands", "harbor-co", "brand.json"), "utf8")), library = JSON.parse(fs.readFileSync(path.join(app, "sample-brands", "harbor-co", "library.json"), "utf8"));
  const first = (slide, i) => (CS.render(slide, { brand, library, index: i, total: 6, assetBase: "/brands/harbor-co" }).match(/class="st" src="[^"]*\/assets\/([^"]+)"/) || [])[1];
  for (let i = 1; i < 5; i++) assert.equal(first({ type: "point", headline: "Find your compass", body: "Pick 1 number to steer by." }, i), "sticker/compass.svg", `slide ${i + 1}: the compass sticker goes with the compass slide`);
  assert.ok(first({ type: "point", headline: "Close the books", body: "Every Friday." }, 1), "a slide that names no sticker still gets one in turn");
});
