// Added by By Mel Ross (0.61.0). The Split screen style: the presenter in the bottom half all reel, a graphic for each idea
// in the top half, 2-3 word captions on the seam.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { ff, py, skill, skipReason, tmp } from "./reel-helpers.mjs";

const scripts = path.join(skill, "scripts");
/** Call a split_style.py function with JSON arguments; phrase_end is "start + 2 s". */
function call(fn, ...args) {
  const r = spawnSync("python3", ["-c", `import json,sys; sys.path.insert(0, sys.argv[1]); import split_style as s
a = json.loads(sys.argv[3]); pe = lambda t: t + 2.0
f = getattr(s, sys.argv[2])
print(json.dumps(f(*a, pe) if sys.argv[2] == "prepare" else f(*a)))`, scripts, fn, JSON.stringify(args)], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout);
}

test("formats: Talking head offers Split screen, with the words for the request; the two-clip format stays not built", () => {
  const formats = JSON.parse(fs.readFileSync(path.join(skill, "assets", "formats.json"), "utf8")).formats;
  const th = formats.find((f) => f.id === "talking-head");
  assert.deepEqual(th.styles.map((s) => s.id), ["simple", "full", "split"]);
  const sp = th.styles.find((s) => s.id === "split");
  assert.equal(sp.name, "Split screen");
  assert.match(sp.does, /bottom half/); assert.match(sp.ask, /split screen talking head \(layout split\)/); assert.match(sp.ask, /2-3 word captions/);
  const two = formats.find((f) => f.id === "two-clips");
  assert.equal(two.status, "not-built"); assert.notEqual(two.name, sp.name, "no second tile called Split screen");
  assert.ok(!formats.some((f) => f.id === "split"), "the old not-built split format was renamed, not duplicated");
});

test("split style: seam labels are whole phrases of 2 or 3 words that end on a natural break", () => {
  const w = (text, t) => ({ text, t });
  const line = (words, t0, extra = {}) => ({ start: t0, end: +(t0 + words.length * 0.3).toFixed(2), words: words.map((x, i) => w(x, +(t0 + i * 0.3).toFixed(2))), ...extra });
  const labels = (caps) => call("seam_chunks", caps).map((c) => c.words.map((x) => x.text).join(" "));
  const OPEN = ["a", "an", "the", "of", "to", "in", "on", "for", "with", "and", "or", "but", "that", "which", "my", "your", "is", "are"];
  const sound = (list, why) => { for (const l of list) { const ws = l.toLowerCase().replace(/[.,!?]/g, "").split(" "); assert.ok(!(ws.length === 1 && OPEN.includes(ws[0])), `${why}: "${l}" is a word that can't stand alone`); assert.ok(ws.length <= 4, `${why}: "${l}" is too long`); } };
  // the 2 breaks seen on a real reel: "that" alone, and "now search the" cut off from its noun
  let out = labels([line(["You", "can", "do", "all", "of"], 0), line(["that"], 1.5), line(["now", "search", "the"], 1.8), line(["web", "for", "a", "tool."], 2.7)]);
  assert.ok(!out.includes("that"), `"that" is never a label by itself: ${out.join(" | ")}`); assert.ok(!out.includes("now search the"), `"now search the" is kept with its noun: ${out.join(" | ")}`);
  sound(out, "real reel"); assert.ok(out.every((l) => !/ (the|a|of|for)$/i.test(l)), `no label ends on an article or a preposition: ${out.join(" | ")}`);
  assert.equal(out.join(" "), "You can do all of that now search the web for a tool.", "every word is still there, in order");
  // caption lines that were cut mid-phrase upstream are joined back and cut where they read
  out = labels([line(["paying", "for", "the"], 0), line(["most", "expensive", "AI"], 0.9), line(["model"], 1.8), line(["to", "do", "jobs"], 2.1)]);
  assert.deepEqual(out, ["paying", "for the most expensive", "AI model", "to do jobs"]); sound(out, "joined lines");
  assert.ok(out.every((l) => !/ (the|for|most)$/i.test(l)) && !out.includes("model"), `phrases keep their noun: ${out.join(" | ")}`);
  // a full stop, a pause, or a capital on an everyday word starts a new sentence, and a label never runs across it
  out = labels([line(["It", "works."], 0), line(["Try", "it", "today"], 0.6), line(["and", "save"], 3), line(["time", "And", "then", "rest"], 3.6)]);
  assert.deepEqual(out, ["It works.", "Try it today", "and save time", "And then rest"]);
  // times: a label starts on its first word and ends where the next starts; a line's own settings carry over
  const timed = call("seam_chunks", [line(["ask", "AI", "about", "last", "week's", "news"], 0, { pos: "top" })]);
  assert.deepEqual(timed.map((c) => c.words.map((x) => x.text).join(" ")), ["ask AI", "about last", "week's news"]);
  assert.deepEqual(timed.map((c) => [c.start, c.end]), [[0, 0.6], [0.6, 1.2], [1.2, 1.8]]); assert.ok(timed.every((c) => c.pos === "top"));
  assert.deepEqual(labels([line(["fine"], 0)]), ["fine"], "a 1-word sentence stays as it is");
});

test("split style: every graphic goes in the top half, held until the next, full-frame kinds converted, gaps reported", () => {
  const [cards, notes, gaps] = call("prepare", [
    { type: "title", text: "AI might / have amnesia", start: 0.5 },
    { type: "arctitle", text: "Demystifying AI", sub: "part four", start: 5 },
    { type: "popup", src: "a.gif", start: 9, end: 10 },
    { type: "cutaway", src: "shot.png", start: 12, end: 13 },
    { type: "orbit", src: ["a.jpg"], start: 14, end: 15 },
    { type: "stat", label: "users", value: "12,000", start: 20, end: 22, layer: "behind" },
    { type: "tiles", layout: "column", side: "left", tiles: [{ label: "a" }], start: 25, end: 26 },
  ], 30);
  assert.deepEqual(cards.map((c) => c.type), ["title", "title", "popup", "panel", "stat", "tiles"]);
  // held: each ends where the next starts; the last one runs to the end of the reel
  assert.deepEqual(cards.map((c) => [c.start, c.end]), [[0, 5], [5, 9], [9, 12], [12, 20], [20, 25], [25, 30]]);
  assert.deepEqual(gaps, [], "graphics all the way through: the hook that starts at 0.5 s is up from the first frame");
  assert.equal(cards[0].text, "AI might / have *amnesia*", "1 accent word, the last, when the title marks none");
  assert.equal(cards[0]._panel_center, true, "a title with no height is centred in the panel by the build");
  assert.equal(cards[1].text, "Demystifying *AI*");
  assert.deepEqual([cards[2].pos, cards[2].x, cards[2].y], ["custom", 540, 585], "a picture with no place goes in the middle of the top half");
  assert.equal(cards[3].src, "shot.png"); assert.equal(cards[4].y, 360); assert.equal(cards[4].layer, undefined, "nothing behind the presenter");
  assert.equal(cards[5].layout, undefined, "a column of tiles becomes a row");
  for (const c of cards) assert.equal(c.quiet, false, "captions keep running under graphics");
  assert.ok(notes.some((n) => /orbit/.test(n)) && notes.some((n) => /arctitle.*title/.test(n)));
  // a gap with nothing to show is reported
  const [, , g2] = call("prepare", [{ type: "title", text: "hi", start: 6, end: 8, hold: false }], 12);
  assert.deepEqual(g2, [[0, 6], [8, 12]]);
});

test("split style: cards placed for the full frame move into the panel as a group and keep their order", () => {
  const [cards] = call("prepare", [
    { type: "title", text: "AI might / have", y: 150, size: 120, start: 0.5, end: 4 },
    { type: "title", text: "amnesia", y: 375, size: 120, start: 0.5, end: 4 },
    { type: "popup", src: "a.gif", x: 552, y: 200, size: 460, start: 6, end: 8 },
  ], 10);
  const [t1, t2, p] = cards;
  assert.ok(t1.y >= 270 && t2.y > t1.y && t2.y < 900, `inside the panel, in order: ${t1.y}, ${t2.y}`);
  assert.equal(t1.end, 6); assert.equal(t2.end, 6, "shown together, they leave together");
  assert.equal(t1.auto_accent, false, "only the last part of a 2-part title gets the accent word");
  assert.equal(t2.text, "*amnesia*");
  assert.equal(p.size, 368); assert.ok(p.y - p.size / 2 >= 270, "the picture sits below the panel's top");
  // something placed inside the panel by hand stays where it was put
  const [[own]] = call("prepare", [{ type: "stat", y: 500, start: 0, end: 2 }], 4);
  assert.equal(own.y, 500);
});

test("split style: pictures are fitted inside the top half; the crop check catches unusable framing", () => {
  assert.deepEqual(call("fit_box", 200, 100, 800, 1000), [348, 270, 504, 630], "too tall: made smaller (centred where it was) and moved below the panel's top");
  assert.deepEqual(call("fit_box", 400, 500, 200, 200), [400, 500, 200, 200], "already inside: unchanged");
  const chk = (head) => call("crop_check", head).state;
  assert.equal(chk({ cx: 0.5, top: 0.3, w: 0.36, h: 0.22 }), "pass");
  assert.equal(chk({ cx: 0.5, top: 0.05, w: 0.9, h: 0.6 }), "retake", "so close the face fills the half");
  assert.equal(chk({ cx: 0.5, top: 0.72, w: 0.3, h: 0.22 }), "retake", "chin cut off");
  assert.equal(chk({ cx: 0.1, top: 0.3, w: 0.3, h: 0.2 }), "retake", "head at the edge");
  assert.equal(chk({ cx: 0.5, top: 0.4, w: 0.12, h: 0.07 }), "note", "far away");
  assert.equal(chk(null), "skipped", "never passed when the head can't be found");
  const [scale, cx] = call("crop", { cx: 0.6, top: 0.3, w: 0.25, h: 0.18 });
  assert.ok(scale > 1 && scale <= 1.5, "a small head is cropped closer"); assert.equal(cx, 0.6);
});

test("split style: the build draws one split screen for the whole reel, a panel card in the top half and seam labels", { skip: skipReason }, () => {
  const dir = tmp("split"), reel = path.join(dir, "reel"), home = path.join(dir, "home"), engine = path.join(dir, "engine");
  fs.mkdirSync(reel); fs.mkdirSync(home); fs.mkdirSync(path.join(engine, "sfx"), { recursive: true });
  fs.writeFileSync(path.join(engine, "gsap.min.js"), "/* stand-in */");
  ff(["-f", "lavfi", "-i", "color=c=gray:s=270x480:r=30:d=10", "-f", "lavfi", "-i", "sine=f=220:d=10", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(reel, "master.mp4")]);
  ff(["-f", "lavfi", "-i", "testsrc=s=640x360:r=30:d=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(reel, "rec.mp4")]);
  fs.writeFileSync(path.join(home, "brand.json"), JSON.stringify({ name: "Test Brand", colors: { main: "#1f1a17", pop: "#C9663D", light: "#f4ead8" }, sfx: "none" }));
  const w = (text, t) => ({ text, t });
  fs.writeFileSync(path.join(reel, "edit.json"), JSON.stringify({ layout: "split", punch: [1, 4],
    captions: [{ start: 0.2, end: 3, words: [w("ask", 0.2), w("AI", 0.6), w("about", 1), w("last", 1.5), w("week", 2)] }],
    cards: [{ type: "title", text: "AI might / have amnesia", start: 0 }, { type: "cutaway", src: "rec.mp4", start: 4, end: 6 }] }));
  const r = py("build_reel.py", [reel], { REELS_HOME: home, REEL_ENGINE: engine, REEL_NO_CUTOUT: "1", REEL_FRAMING_NO_FACES: "1" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /split screen: 2 camera zoom\(s\) left out/);
  assert.match(r.stdout, /split screen: the top half has a graphic all the way through/);
  const html = fs.readFileSync(path.join(reel, "proj", "index.html"), "utf8");
  assert.equal(html.match(/class="splitf"/g).length, 1, "one split screen for the whole reel");
  assert.match(html, /<div id="splitf" class="splitf" style="background:#f4ead8">/);
  assert.match(html, /class="sfh"[^>]*>Test Brand</, "the header strip carries the brand's name");
  assert.match(html, /class="spb"><video id="spv" src="master.mp4"[^>]*data-start="0(\.0)?"/, "the presenter's clip fills the bottom half from the first frame");
  assert.match(html, /tl\.set\("#splitf",\{autoAlpha:1\},0\)/);
  assert.match(html, /class="pnl" style="left:70px;top:280px;width:940px;height:620px[^"]*"><video id="k1m"/, "the recording fills the top half's frame");
  assert.doesNotMatch(html, /tl\.to\("#cam,#trail",\{scale/, "no camera zooms");
  const labels = [...html.matchAll(/class="cap seam" style="top:923px"><span class="sb" style="[^"]*background:#C9663D;color:#1f1a17">([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(labels, ["ask ai", "about last week"], "2-3 word labels (in the brand's caption case) in the pop colour on the seam");
  assert.match(html, /\.cap\.seam \.sb \{/);
  // without "layout": "split" nothing changes
  fs.writeFileSync(path.join(reel, "edit.json"), JSON.stringify({ punch: [], captions: [], cards: [] }));
  const r2 = py("build_reel.py", [reel], { REELS_HOME: home, REEL_ENGINE: engine, REEL_NO_CUTOUT: "1" });
  assert.equal(r2.status, 0, r2.stderr);
  assert.doesNotMatch(fs.readFileSync(path.join(reel, "proj", "index.html"), "utf8"), /splitf|cap seam/);
});

test("split style: the pages offer the switch, the import keeps it, and the framing check reports the crop", () => {
  const studio = fs.readFileSync(path.join(skill, "review", "studio.js"), "utf8");
  assert.match(studio, /\["split", "Split screen: me in the bottom half"\]/);
  assert.match(studio, /if \(lay === "split"\) return z\.seam \|\| 923/);
  assert.match(fs.readFileSync(path.join(skill, "review", "editor.js"), "utf8"), /data-v="split"/);
  assert.match(fs.readFileSync(path.join(skill, "review", "editor-server.mjs"), "utf8"), /\["captions-high", "split"\]\.includes\(body\.layout\)/);
  assert.match(fs.readFileSync(path.join(skill, "scripts", "review_sync.py"), "utf8"), /\("captions-high", "captions-low", "split"\)/);
  assert.match(fs.readFileSync(path.join(skill, "review", "home.html"), "utf8"), /id="splitnote"/);
  assert.match(fs.readFileSync(path.join(skill, "scripts", "framing_check.py"), "utf8"), /"split": _split_check\(head\)/);
});
