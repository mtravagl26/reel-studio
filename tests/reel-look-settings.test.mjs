// Added by By Mel Ross. Look settings in place of raw CSS (title accent, highlighted caption word, gradients), text_on_accent,
// and color / shadow on a title or note. The build writes proj/index.html and the tests read it; no render is run.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { ff, py, run, scripts, skill, skipReason, tmp } from "./reel-helpers.mjs";

const core = await import(pathToFileURL(path.join(skill, "review", "editor-core.mjs")).href);
const BRAND = { name: "Test Co", colors: { main: "#2C3325", pop: "#C9663D", light: "#F4F1E8" }, sfx: "none" };
const CAPS = [{ start: 1.6, end: 2.9, words: [{ text: "one", t: 1.6 }, { text: "clip", t: 2.0, accent: true }, { text: "here", t: 2.4 }] }];

// a copy of the lamplight look written the old way (raw CSS), and the same look written as settings
const { look: _lampLook, ...lamp } = JSON.parse(fs.readFileSync(path.join(skill, "themes", "lamplight", "theme.json"), "utf8"));   // the old-way copy: no look block
const OLD_CSS = [
  "#back::before { content: \"\"; position: absolute; left: 0; top: 0; width: 100%; height: 100%; background: linear-gradient(to bottom, rgba(0,0,0,.66) 0%, rgba(0,0,0,.36) 18%, rgba(0,0,0,0) 34%, rgba(0,0,0,0) 62%, rgba(0,0,0,.4) 78%, rgba(0,0,0,.7) 100%); pointer-events: none; }",
  ".title .tl:last-child:not(:first-child), .title .tl:last-child:not(:first-child) * { color: #F08A4B !important; }",
];

function makeReel({ brand = BRAND, edit = {}, theme = null, home: homeFiles = {} } = {}) {
  const dir = tmp("look"), reel = path.join(dir, "reel"), home = path.join(dir, "home"), engine = path.join(dir, "engine");
  fs.mkdirSync(reel); fs.mkdirSync(home); fs.mkdirSync(path.join(engine, "sfx"), { recursive: true });
  fs.writeFileSync(path.join(engine, "gsap.min.js"), "/* gsap stand-in for the test */");
  ff(["-f", "lavfi", "-i", "testsrc2=s=270x480:r=30:d=4", "-f", "lavfi", "-i", "sine=f=220:d=4", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(reel, "master.mp4")]);
  if (theme) { fs.mkdirSync(path.join(home, "themes", "mine"), { recursive: true }); fs.writeFileSync(path.join(home, "themes", "mine", "theme.json"), JSON.stringify(theme)); brand = { ...brand, theme: "mine" }; }
  fs.writeFileSync(path.join(home, "brand.json"), JSON.stringify(brand));
  fs.writeFileSync(path.join(reel, "edit.json"), JSON.stringify({ punch: [], captions: CAPS, cards: [{ type: "title", start: 0.2, end: 1.5, text: "five tools / that save time" }], ...edit }));
  return { reel, home, env: { REELS_HOME: home, REEL_ENGINE: engine } };
}
function build(opts) {
  const c = makeReel(opts), r = py("build_reel.py", [c.reel], c.env);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return { ...c, out: r.stdout + r.stderr, html: fs.readFileSync(path.join(c.reel, "proj", "index.html"), "utf8") };
}
const loadBrand = (brand, edit, theme) => {
  const c = makeReel({ brand, edit, theme });
  const r = run("python3", ["-c", `import sys, json; sys.path.insert(0, ${JSON.stringify(scripts)}); import theme\nprint(json.dumps(theme.load_brand(sys.argv[1], sys.argv[2], quiet=True)))`, c.home, c.reel], c.env);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const accSpan = (html) => html.match(/<span class="acc[^"]*" style="([^"]*)">clip<\/span>/)?.[1] || "";
const titleLast = (html) => html.match(/<div class="tl tla" style="([^"]*)">/)?.[1] || "";

test("look settings: clean_look keeps good values and drops bad ones; the gradient is a full-height top and bottom rule", { skip: skipReason }, () => {
  const r = run("python3", ["-c", `import sys, json; sys.path.insert(0, ${JSON.stringify(scripts)}); import theme as t
print(json.dumps({"clean": t.clean_look({"title_accent": {"color": "#f08a4b", "weight": 640, "font": "head", "italic": False, "shadow": "none", "x": 1},
  "caption_accent": {"color": "red", "font": "comic", "box": "none"}, "gradient": {"top": 0.66, "bottom": 7, "top_height": 34}, "junk": 1}),
  "css": t.gradient_css({"top": 0.66, "bottom": 0.7}), "off": t.gradient_css({"top": 0}), "sh": [t.shadow_css("#000000"), t.shadow_css("none"), t.shadow_css("blue")]}))`]);
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.deepEqual(o.clean, { title_accent: { color: "#F08A4B", font: "head", weight: 600, italic: false, shadow: "none" }, caption_accent: { box: "none" }, gradient: { top: 0.66, top_height: 34 } });
  assert.match(o.css, /^#back::before \{/); assert.match(o.css, /rgba\(0,0,0,0\.66\) 0%, rgba\(0,0,0,0\.363\) 18%/);
  assert.match(o.css, /rgba\(0,0,0,0\.7\) 100%/);
  assert.equal(o.off, ""); assert.match(o.sh[0], /rgba\(0,0,0,\.55\)/); assert.equal(o.sh[1], "none"); assert.equal(o.sh[2], null);
});

test("look settings in a theme give the Lamplight look with no raw CSS for it: accent line, serif italic highlight, gradient", { skip: skipReason }, () => {
  const theme = { ...lamp, name: "Mine", css: [], look: {
    title_accent: { color: "#F08A4B", font: "head", weight: 700, italic: false },
    caption_accent: { color: "#F08A4B", font: "accent", weight: 700, italic: true, box: "none" },
    gradient: { top: 0.66, bottom: 0.7 } } };
  const { html } = build({ theme });
  assert.match(html, /#back::before \{[^}]*linear-gradient\(to bottom, rgba\(0,0,0,0\.66\) 0%/, "gradient on #back, which is over the video");
  const last = titleLast(html);
  assert.match(last, /color:#F08A4B/); assert.match(last, /font-weight:700/); assert.match(last, /font-style:normal/);
  assert.match(html, /\.title \.tla \* \{ color: inherit !important; \}/, "a highlighted word inside the last line keeps its color too");
  const acc = accSpan(html);
  assert.match(acc, /color:#F08A4B/); assert.match(acc, /font-style:italic/); assert.match(acc, /font-weight:700/);
  assert.match(html, /\.cap \.acc \{ background: transparent !important;/, "no box behind the highlighted word");
  assert.match(html, /<div class="tl" style="[^"]*">five tools<\/div>/, "the first line stays a plain line");
});

test("look settings: brand.json's own look beats the theme's, edit.json beats both; the old CSS path still works", { skip: skipReason }, () => {
  const theme = { ...lamp, name: "Mine", css: OLD_CSS, look: { title_accent: { color: "#F08A4B" }, gradient: { top: 0.5 } } };
  const mine = loadBrand({ ...BRAND, look: { title_accent: { color: "#112233" }, gradient: { bottom: 0.3 } } }, { look: { gradient: { top: 0.2 } } }, theme);
  assert.equal(mine.look.title_accent.color, "#112233", "brand.json over the theme");
  assert.deepEqual(mine.look.gradient, { top: 0.2, bottom: 0.3 }, "edit.json over brand.json over the theme, key by key");
  const old = build({ theme: { ...lamp, name: "Mine", css: OLD_CSS } }).html;
  assert.match(old, /#back::before \{ content: ""/, "raw CSS is still added");
  assert.doesNotMatch(old, /class="tl tla"/, "no settings: no settings markup");
  const none = build({}).html;
  assert.doesNotMatch(none, /#back::before/); assert.doesNotMatch(none, /tla/);
});

test("look settings: a light accent line gets a dark shadow by default, a title card can skip the accent and set its own shadow", { skip: skipReason }, () => {
  const look = { title_accent: { color: "#F08A4B" } };
  assert.match(titleLast(build({ brand: { ...BRAND, look } }).html), /text-shadow:0 2px 4px rgba\(0,0,0,\.55\)/);
  assert.doesNotMatch(titleLast(build({ brand: { ...BRAND, look: { title_accent: { color: "#F08A4B", shadow: "none" } } } }).html), /text-shadow:0 2px/);
  const off = build({ brand: { ...BRAND, look }, edit: { cards: [{ type: "title", start: 0.2, end: 1.5, text: "a / b", last_line: false, shadow: "#000000" }] } }).html;
  assert.doesNotMatch(off, /class="tl tla"/); assert.match(off, /class="title" style="[^"]*text-shadow:0 2px 4px rgba\(0,0,0,\.55\)/);
});

test("text_on_accent: one brand.json setting beats the theme, brand colors.caption and theme_overrides; a page pick still wins", { skip: skipReason }, () => {
  const boxy = { ...lamp, name: "Mine", brand: { ...lamp.brand, caption_tiles: { box: "@pop", bg: "@pop" }, colors: { caption: "@main", caption_accent: "@main" } }, css: [] };
  const base = { ...BRAND, colors: { ...BRAND.colors, caption: "#000000", caption_accent: "#000000" }, theme_overrides: { colors: { caption: "#111111" } } };
  const w = loadBrand({ ...base, text_on_accent: "#ffffff" }, {}, boxy);
  assert.equal(w.colors.caption, "#FFFFFF"); assert.equal(w.colors.caption_accent, "#FFFFFF"); assert.deepEqual(w._locked, ["caption", "caption_accent"]);
  assert.equal(loadBrand(base, {}, boxy).colors.caption, "#111111", "not set: nothing changes");
  const pick = loadBrand({ ...base, text_on_accent: "#FFFFFF" }, { caption_highlight: { words: "#FFF6CF", text: "#0D2B2D" } }, boxy);
  assert.equal(pick.colors.caption, "#FFF6CF", "a pick on the Edit page is for exactly that word and wins"); assert.equal(pick.caption_highlight.text, "#0D2B2D");
  // words on a box that is not the accent color are left alone
  const white = { ...boxy, brand: { ...boxy.brand, caption_tiles: { box: "#FFFFFF", bg: "#FFFFFF" } } };
  assert.equal(loadBrand({ ...base, text_on_accent: "#FFFFFF" }, {}, white).colors.caption, "#111111");
  // a box written in the theme's CSS counts too, and a transparent highlight is not on the accent box
  const css = { ...boxy, brand: { ...boxy.brand, caption_tiles: undefined }, css: [".cap span { background: @pop; }", ".cap .acc { background: transparent !important; }"] };
  const c = loadBrand({ ...base, text_on_accent: "#FFFFFF" }, {}, css);
  assert.deepEqual([c.colors.caption, c.colors.caption_accent, c._locked], ["#FFFFFF", "#2C3325", ["caption"]]);
  // no theme at all
  assert.equal(loadBrand({ ...BRAND, captions: { bg: "#C9663D" }, text_on_accent: "#FFFFFF" }, {}).colors.caption, "#FFFFFF");
});

test("text_on_accent is kept by the build even when it is hard to read (0.61.4 would swap it), and says so", { skip: skipReason }, () => {
  const brand = { ...BRAND, colors: { ...BRAND.colors, pop: "#B9C8A5" }, captions: { bg: "#B9C8A5" }, text_on_accent: "#FFFFFF" };
  const { html, out } = build({ brand });
  assert.match(html, /id="c0" class="cap capbg" style="[^"]*color:#FFFFFF/);
  assert.match(out, /NOTE \(tell them\): caption words are #FFFFFF on a #B9C8A5 box, as text_on_accent in brand\.json says/);
  const swapped = build({ brand: { ...brand, text_on_accent: undefined, colors: { ...brand.colors, caption: "#FFFFFF" } } });
  assert.match(swapped.out, /can't be read/, "without the setting the 0.61.4 check still swaps an unreadable pair");
});

test("color and shadow on a title or note: the editor's set accepts them, the build draws them, empty puts the look's own back", { skip: skipReason }, () => {
  const edit0 = { cards: [{ type: "title", text: "part 8", start: 1, end: 3 }, { type: "note", text: "hi", start: 1, end: 3 }, { type: "popup", src: "a.png", start: 1, end: 3 }] };
  let e = core.applyOp(edit0, { op: "card_set", i: 0, set: { color: "#ffffff", shadow: "#000000" } }, { dur: 20 }).edit;
  assert.deepEqual([e.cards[0].color, e.cards[0].shadow], ["#ffffff", "#000000"]);
  e = core.applyOp(e, { op: "card_set", i: 1, set: { color: "#FFFFFF", shadow: "none" } }, { dur: 20 }).edit;
  assert.equal(e.cards[1].shadow, "none");
  e = core.applyOp(e, { op: "card_set", i: 0, set: { color: "", shadow: "" } }, { dur: 20 }).edit;
  assert.equal("color" in e.cards[0], false); assert.equal("shadow" in e.cards[0], false);
  for (const bad of [{ color: "white" }, { shadow: "0 0 9px red" }, { shadow: "#12" }]) assert.throws(() => core.applyOp(edit0, { op: "card_set", i: 0, set: bad }, { dur: 20 }), /color|shadow/);
  assert.throws(() => core.applyOp(edit0, { op: "card_set", i: 2, set: { shadow: "#000000" } }, { dur: 20 }), /can't be changed on a popup/);
  const html = build({ edit: { cards: [
    { type: "title", start: 0.2, end: 1.5, text: "part 8", color: "#FFFFFF", shadow: "#000000" },
    { type: "note", start: 1.6, end: 3, text: "hello", color: "#FFFFFF", shadow: "#101010" }] } }).html;
  assert.match(html, /class="title" style="[^"]*color:#FFFFFF/); assert.match(html, /class="title" style="[^"]*text-shadow:0 2px 4px rgba\(0,0,0,\.55\)/);
  assert.match(html, /class="note[^"]*" style="[^"]*color:#FFFFFF[^"]*text-shadow:0 2px 4px rgba\(16,16,16,\.55\)/);
});

test("a re-import carries a color and shadow set by hand on a graphic (touchups.py, by id)", { skip: skipReason }, () => {
  const dir = tmp("carry"), reel = path.join(dir, "r"); fs.mkdirSync(path.join(reel, "editor"), { recursive: true });
  const mk = (extra) => ({ captions: [], cards: [{ id: "t1", type: "title", start: 2, end: 4, text: "part 8", ...extra }, { id: "n1", type: "note", start: 5, end: 7, text: "hi" }], hash: "h" });
  fs.writeFileSync(path.join(reel, "editor", "import-base.json"), JSON.stringify({ edit: mk({}), keep: [[0, 60]], speed: 1 }));
  fs.writeFileSync(path.join(reel, "edit.json"), JSON.stringify({ ...mk({ color: "#FFFFFF", shadow: "#000000" }), cards: [...mk({ color: "#FFFFFF", shadow: "#000000" }).cards.slice(0, 1), { id: "n1", type: "note", start: 5, end: 7, text: "hi", color: "#FFFFFF", shadow: "none" }] }));
  fs.writeFileSync(path.join(reel, "edl.json"), JSON.stringify({ keep: [[0, 60]] }));
  const r = run("python3", ["-c", `import json, sys\nsys.path.insert(0, ${JSON.stringify(scripts)})\nimport touchups\nt = touchups.collect(sys.argv[1])\nfresh = ${JSON.stringify(mk({}))}\nkept, lost = touchups.apply(t, fresh, [[0, 60]], 1.0)\nprint(json.dumps({"cards": fresh["cards"], "lost": lost}))`, reel]);
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.deepEqual(o.lost, []);
  assert.deepEqual([o.cards[0].color, o.cards[0].shadow, o.cards[1].color, o.cards[1].shadow], ["#FFFFFF", "#000000", "#FFFFFF", "none"]);
});

test("the Edit page's graphic cards and the import: color and shadow from the board land on the card", { skip: skipReason }, () => {
  const sync = fs.readFileSync(path.join(scripts, "review_sync.py"), "utf8"), studio = fs.readFileSync(path.join(skill, "review", "studio.js"), "utf8"), touch = fs.readFileSync(path.join(skill, "review", "editor.js"), "utf8");
  assert.match(sync, /spec\["color"\] = _b\["color"\]/); assert.match(sync, /spec\["shadow"\] = _b\["shadow"\]/);
  assert.match(studio, /pickSel\("shadow", "Shadow behind the words"/); assert.match(studio, /dataset\.place = "color"/);
  assert.match(touch, /Shadow behind the words/); assert.match(touch, /data-f="color"/);
});

test("My style page has the look controls and a text_on_accent color with a contrast warning", () => {
  const page = fs.readFileSync(path.join(skill, "review", "my-style.html"), "utf8");
  for (const t of ['id="lk-title_accent"', 'id="lk-caption_accent"', 'id="lk-gradient"', 'id="toa"', "hard to read", "text_on_accent"]) assert.ok(page.includes(t), t);
});

test("references/look-settings.md exists and names every setting the code reads", () => {
  const doc = fs.readFileSync(path.join(skill, "references", "look-settings.md"), "utf8");
  for (const t of ["title_accent", "caption_accent", "gradient", "text_on_accent", "last_line", "theme_overrides", "shadow", "#back::before"]) assert.ok(doc.includes(t), t);
  assert.ok(fs.readFileSync(path.join(skill, "references", "themes.md"), "utf8").includes("look-settings.md"));
});
