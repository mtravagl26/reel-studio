// Added by By Mel Ross (frame safety). Text that leaves the frame is measured and shrunk at build time; "badge" puts a plate behind a
// popup or sticker; QA flags small or pale pictures. No render is run: the build writes proj/index.html and proj/frame_cards.json.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { ff, py, run, scripts, skill, skipReason, tmp } from "./reel-helpers.mjs";

const haveChrome = !skipReason && run("python3", ["-c", "import sys; sys.path.insert(0, sys.argv[1]); import frame_safety; sys.exit(0 if frame_safety.find_chrome() else 1)", scripts]).status === 0;
const needChrome = skipReason || (haveChrome ? false : "no Chrome on this machine");

function makeReel({ cards = [], brand = {}, env = {}, files = true } = {}) {
  const dir = tmp("frame"), reel = path.join(dir, "reel"), home = path.join(dir, "home"), engine = path.join(dir, "engine");
  fs.mkdirSync(path.join(reel, "popups"), { recursive: true }); fs.mkdirSync(home); fs.mkdirSync(path.join(engine, "sfx"), { recursive: true });
  fs.writeFileSync(path.join(engine, "gsap.min.js"), "/* gsap stand-in for the test */");
  ff(["-f", "lavfi", "-i", "testsrc2=s=270x480:r=30:d=4", "-f", "lavfi", "-i", "sine=f=220:d=4", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(reel, "master.mp4")]);
  if (files) {
    ff(["-f", "lavfi", "-i", "color=c=0xF0F0F0:s=200x200,format=rgba,geq=r=240:g=240:b=240:a='if(lt(hypot(X-100,Y-100),90),255,0)'", "-frames:v", "1", path.join(reel, "popups", "faint.png")]);
    ff(["-f", "lavfi", "-i", "color=c=red:s=64x64:d=1", "-frames:v", "1", path.join(reel, "popups", "photo.jpg")]);
    ff(["-f", "lavfi", "-i", "color=c=0x336699:s=160x160:d=1,format=rgba", "-t", "1", "-r", "5", path.join(reel, "popups", "anim.gif")]);
    fs.writeFileSync(path.join(reel, "popups", "logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><circle cx="50" cy="50" r="40" fill="#f2f2f2"/></svg>');
  }
  fs.writeFileSync(path.join(home, "brand.json"), JSON.stringify({ colors: { main: "#0d2b2d", pop: "#B9C8A5", light: "#f5f2ec" }, sfx: "none", ...brand }));
  fs.writeFileSync(path.join(reel, "edit.json"), JSON.stringify({ captions: [], punch: [], cards }));
  const r = py("build_reel.py", [reel], { REELS_HOME: home, REEL_ENGINE: engine, ...env });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const rec = fs.existsSync(path.join(reel, "proj", "frame_cards.json")) ? JSON.parse(fs.readFileSync(path.join(reel, "proj", "frame_cards.json"), "utf8")) : null;
  return { html: fs.readFileSync(path.join(reel, "proj", "index.html"), "utf8"), out: r.stdout + r.stderr, rec, reel, home };
}
const root = (html, id) => html.match(new RegExp(`<div id="${id}" class="[^"]*" style="[^"]*"`))?.[0] || "";
const titleSize = (html) => Number(html.match(/<div id="k0" class="title" style="[^"]*font-size:(\d+)px/)?.[1]);

test("a title that runs off the frame is shrunk, and the build says what it changed", { skip: needChrome }, () => {
  const t = (text, size) => [{ type: "title", text, size, start: 0.3, end: 3 }];
  const fine = makeReel({ cards: t("Short one", 130) });
  assert.equal(titleSize(fine.html), 130, "a title that fits is left alone");
  assert.doesNotMatch(fine.out, /^(note|warning):/m);
  const long = makeReel({ cards: t("Absolutely Enormous / second", 170) });
  assert.ok(titleSize(long.html) < 170 && titleSize(long.html) >= 102, `shrunk to ${titleSize(long.html)}, not below 60%`);
  assert.match(long.out, /^note: the title "Absolutely Enormous second" \(at 0\.3 s\) ran past the right edge of the frame, so it was made \d+% of its size and now fits/m);
  assert.deepEqual(Object.keys(long.rec.fit.scaled), ["title@0.30"]);
  assert.equal(long.rec.fit.measured, true);
});

test("a title that cannot be saved is left at the floor and reported as a warning", { skip: needChrome }, () => {
  const r = makeReel({ cards: [{ type: "title", text: "Absolutely Enormous Headline Here", size: 200, start: 0.3, end: 3 }] });
  assert.equal(titleSize(r.html), 120, "60% of 200");
  assert.match(r.out, /^warning: the title .* is still cut off at the right edge at 60% of its size, the smallest the editor will make it\. Shorten the words/m);
});

test("the person's own size is not written back; a kind that can't be resized is reported, not shrunk", { skip: skipReason }, () => {
  if (!needChrome) {
    const r = makeReel({ cards: [{ type: "title", text: "Absolutely Enormous / second", size: 170, start: 0.3, end: 3 }] });
    const card = JSON.parse(fs.readFileSync(path.join(r.reel, "edit.json"), "utf8")).cards[0];
    assert.equal(card.size, 170, "edit.json is untouched"); assert.equal(card.scale, undefined);
  }
  const code = `import sys, json; sys.path.insert(0, sys.argv[1]); import frame_safety as f
rec = {"cards": [{"id": "k0", "key": "card@2.00", "type": "card", "start": 2, "end": 4, "label": "my stack", "knob": False}]}
print("\\n".join(f.notes_for(rec, {}, {"k0": [-30, 100, 600, 300]}, 40, False)))`;
  const out = run("python3", ["-c", code, scripts]);
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /^warning: the list card "my stack" \(at 2\.0 s\) is cut off at the left edge, and the editor can't resize this kind by itself\. Shorten its words\./m);
});

test("frame_check: false and REEL_FRAME_CHECK=0 leave the build alone", { skip: needChrome }, () => {
  const cards = [{ type: "title", text: "Absolutely Enormous / second", size: 170, start: 0.3, end: 3 }];
  assert.equal(titleSize(makeReel({ cards, brand: { frame_check: false } }).html), 170);
  assert.equal(titleSize(makeReel({ cards, env: { REEL_FRAME_CHECK: "0" } }).html), 170);
});

test("with no Chrome the check estimates a title from its letters, and says it did", { skip: skipReason }, () => {
  const r = makeReel({ cards: [{ type: "title", text: "Absolutely Enormous / second", size: 170, start: 0.3, end: 3 }], env: { REEL_CHROME: "none" } });
  assert.ok(titleSize(r.html) < 170, "shrunk from the estimate");
  assert.match(r.out, /estimated from its words; Chrome was not found/);
  assert.equal(r.rec.fit.measured, false);
});

test("badge: a plate behind a PNG, GIF, SVG and sticker, sized to the picture", { skip: skipReason }, () => {
  const r = makeReel({
    cards: [
      { type: "popup", src: "popups/faint.png", pos: "top-right", size: 200, badge: true, start: 0.3, end: 3 },
      { type: "popup", src: "popups/anim.gif", pos: "center", size: 300, badge: "brand", start: 0.3, end: 3 },
      { type: "popup", src: "popups/logo.svg", pos: "middle-left", size: 300, badge: "#112233", start: 0.3, end: 3 },
      { type: "sticker", src: "popups/faint.png", x: 300, y: 1000, size: 200, badge: true, start: 0.3, end: 3 },
      { type: "popup", src: "popups/faint.png", pos: "top-left", size: 200, start: 0.3, end: 3 },
    ],
  });
  const k0 = root(r.html, "k0");
  assert.match(k0, /class="pop badged"/); assert.match(k0, /background:#FFFFFF;border-radius:\d+px/); assert.match(k0, /width:2\d\d px|width:2[0-9]{2}px/);
  assert.equal(r.rec.pics[0].box[2], 200, "the picture keeps its size; the plate grows outwards");
  assert.match(root(r.html, "k1"), /background:#f5f2ec/, '"brand" is the brand light colour');
  assert.match(root(r.html, "k2"), /background:#112233/); assert.match(root(r.html, "k3"), /class="stk badged"[^"]*"?[^>]*background:#FFFFFF|class="stk badged" style="[^"]*background:#FFFFFF/);
  assert.doesNotMatch(root(r.html, "k4"), /badged|background/, "no badge asked for, none drawn");
});

test("badge: a photo with a badge is not also given the white photo border; a bad value draws nothing; brand.json sets a default", { skip: skipReason }, () => {
  const r = makeReel({ cards: [
    { type: "popup", src: "popups/photo.jpg", size: 300, badge: true, start: 0.3, end: 3 },
    { type: "popup", src: "popups/photo.jpg", pos: "top-left", size: 300, start: 0.3, end: 3 },
    { type: "popup", src: "popups/faint.png", pos: "top-right", size: 300, badge: "javascript:alert(1)", start: 0.3, end: 3 },
  ] });
  assert.doesNotMatch(root(r.html, "k0"), /framed/); assert.match(root(r.html, "k0"), /badged/);
  assert.match(root(r.html, "k1"), /framed/, "a photo with no badge keeps its border");
  assert.doesNotMatch(root(r.html, "k2"), /badged/);
  const d = makeReel({ brand: { badge: true }, cards: [{ type: "popup", src: "popups/faint.png", size: 300, start: 0.3, end: 3 }, { type: "popup", src: "popups/faint.png", pos: "top-left", size: 300, badge: false, start: 0.3, end: 3 }] });
  assert.match(root(d.html, "k0"), /badged/); assert.doesNotMatch(root(d.html, "k1"), /badged/, '"badge": false on a card wins over the brand');
});

test("QA flags a small picture that blends into the footage and suggests a badge; a badged one is judged on its plate", { skip: skipReason }, () => {
  const r = makeReel({ cards: [
    { type: "popup", src: "popups/faint.png", pos: "top-right", size: 180, start: 0.3, end: 3 },
    { type: "popup", src: "popups/anim.gif", pos: "center", size: 420, start: 0.3, end: 3 },
  ] });
  const q = run("python3", [path.join(scripts, "frame_qa.py"), r.reel], { REELS_HOME: r.home });
  assert.equal(q.status, 0, q.stderr);
  assert.match(q.stdout, /pictures {2}2 checked, 1 flagged/);
  assert.match(q.stdout, /popup "faint\.png".*is small \(180 px wide on a 1080 px frame\).*Turn on "badge": true/);
  assert.doesNotMatch(q.stdout, /anim\.gif/, "a big, strongly coloured picture is not flagged");
  assert.match(q.stdout, /Measured: .*picture size and contrast/);
});

test("QA fails a card whose text is still outside the frame, and says when edit.json changed after the build", { skip: needChrome }, () => {
  const r = makeReel({ cards: [{ type: "title", text: "Absolutely Enormous Headline Here", size: 200, start: 0.3, end: 3 }] });
  const q = run("python3", [path.join(scripts, "frame_qa.py"), r.reel], { REELS_HOME: r.home });
  assert.match(q.stdout, /Failed: text outside the frame/);
  const later = new Date(Date.now() + 60000); fs.utimesSync(path.join(r.reel, "edit.json"), later, later);
  const q2 = run("python3", [path.join(scripts, "frame_qa.py"), r.reel], { REELS_HOME: r.home });
  assert.match(q2.stdout, /edit\.json changed after the last build/);
});

test("the Touch-ups page accepts a badge on a popup and a sticker, and refuses nonsense", async () => {
  const core = await import(pathToFileURL(path.join(skill, "review", "editor-core.mjs")).href);
  assert.deepEqual(core.cleanCardFields("popup", { badge: true }, 10), { badge: true });
  assert.deepEqual(core.cleanCardFields("sticker", { badge: "brand" }, 10), { badge: "brand" });
  assert.deepEqual(core.cleanCardFields("popup", { badge: "#ffffff" }, 10), { badge: "#ffffff" });
  assert.throws(() => core.cleanCardFields("popup", { badge: "url(x)" }, 10), /badge is/);
  assert.throws(() => core.cleanCardFields("title", { badge: true }, 10), /can't be changed/);
});
