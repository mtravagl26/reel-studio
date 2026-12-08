// Added by By Mel Ross (0.9.0). The review step end to end without a browser: export the page's data, import the decisions into
// edit.json + edl.json, and rebuild from the review page without losing what was done on the touch-ups page.
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { ff, py, skill, skipReason, tmp, pageText } from "./reel-helpers.mjs";
import * as core from "../skills/3-editing/reel-editor/review/editor-core.mjs";

const NAMES = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa", "lambda", "mu"];
const read = (...p) => JSON.parse(fs.readFileSync(path.join(...p), "utf8"));
const write = (o, ...p) => fs.writeFileSync(path.join(...p), JSON.stringify(o));

function makeReel() {
  const dir = tmp("review"), home = path.join(dir, "reels"), reel = path.join(home, "r1");
  fs.mkdirSync(reel, { recursive: true });
  write({ name: "Test", speed: 1, colors: { main: "#112233", pop: "#aabbcc", light: "#ffffff" }, captions: { mode: "word", size: 90 } }, home, "brand.json");
  ff(["-f", "lavfi", "-i", "testsrc2=s=90x160:r=30:d=19", "-f", "lavfi", "-i", "sine=f=220:d=19", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(reel, "raw.mp4")]);
  ff(["-i", path.join(reel, "raw.mp4"), "-ac", "1", "-ar", "48000", path.join(reel, "voice.wav")]);
  write(NAMES.map((text, i) => ({ text, start: i * 1.5 + 0.2, end: i * 1.5 + 0.6 })), reel, "transcript.json");   // a word every 1.5 s: every gap is a pause, so every word is its own piece
  write({ title: "Test reel", proposedCut: [[0, 19]], accentWords: [],
    cards: [{ id: "g1", type: "tag", kind: "Pill", what: "Pill: hello", text: "hello", anchor: "gamma", after: 0, place: [240, 130, 600, 110] }] }, reel, "proposal.json");
  const env = { REELS_HOME: home };
  const out = path.join(dir, "out");
  const ex = py("review_sync.py", ["export", reel, path.join(reel, "proposal.json"), out], env);
  assert.equal(ex.status, 0, ex.stdout + ex.stderr);
  const decisions = path.join(reel, "review_db", "review", "current.json");
  fs.mkdirSync(path.dirname(decisions), { recursive: true });
  const imp = (d) => { if (d) write(d, decisions); const r = py("review_sync.py", ["import", reel, decisions], env); assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout; };
  return { reel, home, out, decisions, imp, env };
}
const wordsOf = (edit) => edit.captions.flatMap((c) => c.words);
const at = (edit, text) => wordsOf(edit).find((w) => w.text.toLowerCase() === text.toLowerCase())?.t;

test("export writes what the page needs: words, a proposed cut, captions, the graphics board and the themes", { skip: skipReason }, () => {
  const c = makeReel();
  const r = read(c.reel, "review_reel.json");
  assert.equal(r.title, "Test reel"); assert.equal(r.words.length, 12); assert.equal(r.speed, 1);
  assert.deepEqual(r.words[2], { text: "gamma", s: 3.2, e: 3.6 });
  assert.equal(r.board.length, 1); assert.equal(r.board[0].id, "g1");
  assert.deepEqual(r.themes.map((t) => t.id).sort(), ["bold", "chrome-pop", "editorial", "handwritten", "lamplight", "minimal", "whimsical"]);
  assert.equal(r.theme, "", "no theme set in this brand");
  assert.ok(fs.existsSync(path.join(c.out, "reel.json")));
  assert.deepEqual(r.board[0].sfx, { name: "pop", db: -14 }, "0.16.0: a graphic with no sound named gets the sound the build plays for its type, so the page can list it");
});

test("import turns decisions into edit.json and edl.json: cut words leave the captions, a graphic follows its word, a theme is recorded", { skip: skipReason }, () => {
  const c = makeReel();
  c.imp();
  let edit = read(c.reel, "edit.json"), edl = read(c.reel, "edl.json");
  assert.equal(wordsOf(edit).length, 12); assert.equal(edl.keep.length, 12);
  assert.equal(edit.cards.length, 1); assert.equal(edit.cards[0].id, "g1");
  assert.ok(Math.abs(edit.cards[0].start - at(edit, "gamma")) < 0.2, "the pill starts on its word");
  assert.equal(edit.theme, undefined);
  const out = c.imp({ cut: [0, 1], theme: "bold" });
  edit = read(c.reel, "edit.json"); edl = read(c.reel, "edl.json");
  assert.deepEqual(wordsOf(edit).map((w) => w.text).slice(0, 2), ["gamma", "delta"]);
  assert.equal(edl.keep.length, 10); assert.equal(edit.theme, "bold");
  assert.ok(at(edit, "gamma") < 0.2, "the reel now starts on gamma");
  assert.match(out, /10 captions|captions/);
  c.imp({ cut: [2] });
  edit = read(c.reel, "edit.json");
  assert.ok(Math.abs(edit.cards[0].start - at(edit, "delta")) < 0.2, "a graphic whose word is cut moves to the next kept word");
  c.imp({ cut: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11] });
  assert.equal(read(c.reel, "edit.json").cards.length, 0, "with nothing kept after it, the graphic is left out");
});

test("rebuilding from the review page keeps touch-ups: added text and sounds, a fixed word, a changed graphic and a dropped piece", { skip: skipReason }, () => {
  const c = makeReel();
  c.imp();
  // ---- what the touch-ups page would do (same functions the page's server calls)
  let edit = read(c.reel, "edit.json"); const edl = read(c.reel, "edl.json");
  core.ensureIds(edit);
  let state = core.initState(edl, 1);
  const o = { dur: core.reelLength(state) };
  const ci = edit.captions.findIndex((x) => x.words.some((w) => w.text === "delta")), wi = edit.captions[ci].words.findIndex((w) => w.text === "delta");
  edit = core.applyOp(edit, { op: "caption_word", ci, wi, text: "DELTA", accent: true }, o).edit;
  edit = core.applyOp(edit, { op: "card_add", card: { type: "tag", text: "note", start: at(edit, "theta"), end: at(edit, "theta") + 1.5 } }, o).edit;
  edit = core.applyOp(edit, { op: "sfx_add", event: { name: "pop-soft", t: at(edit, "iota"), db: -12 } }, o).edit;
  edit = core.applyOp(edit, { op: "card_set", i: edit.cards.findIndex((x) => x.id === "g1"), set: { y: 300 } }, o).edit;
  const beta = core.layout(state).find((L) => L.a <= 1.7 && L.b >= 2.1);
  const dropped = core.dropPiece(edit, [], state, beta.id);
  edit = dropped.edit; state = dropped.state; edit.cutout = { matte: "matte.mkv" };                  // and one thing set by hand
  write(edit, c.reel, "edit.json"); write({ ...edl, keep: core.keptSpans(state) }, c.reel, "edl.json");
  fs.mkdirSync(path.join(c.reel, "editor"), { recursive: true }); write(state, c.reel, "editor", "state.json");
  assert.equal(at(edit, "beta"), undefined, "beta's piece is dropped");

  // ---- back on the review page: alpha is cut too, then the reel is rebuilt
  const out = c.imp({ cut: [0] });
  const fresh = read(c.reel, "edit.json");
  assert.deepEqual(wordsOf(fresh).map((w) => w.text).slice(0, 3), ["gamma", "DELTA", "epsilon"], "alpha cut on the review page, beta dropped on the touch-ups page, delta still fixed");
  assert.equal(wordsOf(fresh).find((w) => w.text === "DELTA").accent, true);
  const note = fresh.cards.find((x) => x.text === "note");
  assert.ok(note, "the added text is still there");
  assert.ok(Math.abs(note.start - at(fresh, "theta")) < 0.05, `it moved with its word (${note.start} vs ${at(fresh, "theta")})`);
  assert.ok(Math.abs(note.end - note.start - 1.5) < 0.05, "and kept its length");
  assert.equal(fresh.cards.find((x) => x.id === "g1").y, 300, "the change to the review graphic is kept");
  assert.equal(fresh.sfx_events.length, 1); assert.ok(Math.abs(fresh.sfx_events[0].t - at(fresh, "iota")) < 0.05); assert.equal(fresh.sfx_events[0].db, -12);
  assert.deepEqual(fresh.cutout, { matte: "matte.mkv" });
  assert.deepEqual(read(c.decisions).cut, [0, 1], "the dropped piece shows as a cut word on the review page");
  assert.match(out, /TOUCH-UP KEPT: tag "note"/); assert.match(out, /TOUCH-UP KEPT: 1 caption word fix/); assert.match(out, /1 dropped piece/);
  assert.doesNotMatch(out, /NOT KEPT/);
  assert.ok(fs.existsSync(path.join(c.reel, "editor", "pre-import", "edit.json")), "the edit as it was is kept aside");

  // ---- a second rebuild carries the same touch-ups again, and says so when a moment is gone
  const out2 = c.imp({ cut: [0, 1, 7] });                                                               // theta is cut now
  const again = read(c.reel, "edit.json");
  assert.equal(again.cards.find((x) => x.text === "note"), undefined);
  assert.match(out2, /TOUCH-UP NOT KEPT \(tell them\): tag "note": the moment it sat on is cut now/);
  assert.equal(wordsOf(again).find((w) => w.text === "DELTA").accent, true, "the word fix survives a second rebuild");
  assert.equal(again.cards.find((x) => x.id === "g1").y, 300);
  assert.equal(again.sfx_events.length, 1);
});

test("a first import, or a reel from before this version, has nothing to carry and says nothing about touch-ups", { skip: skipReason }, () => {
  const c = makeReel();
  const out = c.imp();
  assert.doesNotMatch(out, /TOUCH-UP/);
  assert.ok(fs.existsSync(path.join(c.reel, "editor", "import-base.json")));
});

test("an older reel that was touched up before touch-ups carried over: the import says so and keeps a copy", { skip: skipReason }, () => {
  const c = makeReel();
  c.imp();
  fs.rmSync(path.join(c.reel, "editor", "import-base.json"));                    // as a reel imported before 0.9.0 looks
  fs.writeFileSync(path.join(c.reel, "editor", "state.json"), JSON.stringify({ pieces: [] }));   // the touch-ups page was used
  const edit = read(c.reel, "edit.json"); edit.cards.push({ id: "mine", type: "tag", text: "added by hand", start: 0.2, end: 1 });
  fs.writeFileSync(path.join(c.reel, "edit.json"), JSON.stringify(edit));
  const out = c.imp();
  assert.match(out, /TOUCH-UP NOT KEPT \(tell them\): this reel was built before/);
  const saved = JSON.parse(fs.readFileSync(path.join(c.reel, "editor", "pre-import", "edit.json"), "utf8"));
  assert.ok(saved.cards.some((x) => x.id === "mine"), "the edit as it was is saved");
  assert.doesNotMatch(c.imp(), /TOUCH-UP/, "the next import has a base to compare with");
});

test("graphics asked for on the review page reach the import as plain instructions, and change the build fingerprint", { skip: skipReason }, () => {
  const c = makeReel();
  const out = c.imp({ amount: "lots", wanted: [{ id: "w1", kind: "carousel", ci: 0, word: 0, line: "word0 word1", note: "my 3 screenshots" }, { id: "w2", kind: "choose", ci: 1, line: "word5", note: "" }] });
  assert.match(out, /GRAPHICS AMOUNT: busy \(about 1 every 2-4 s\) for this reel/);
  assert.match(out, /GRAPHIC WANTED: motion carousel-\* at the line "word0 word1": my 3 screenshots\. Add it to edit\.json/);
  assert.match(out, /GRAPHIC WANTED: your choice of card at the line "word5"\. Add it/);
  // 0.16.0: where they put it travels with the request; once Claude has added it to the plan it is marked done and not asked again
  const placed = c.imp({ wanted: [{ id: "w1", kind: "photo", line: "word0", where: "center", layer: "behind" }, { id: "w2", kind: "choose", line: "word5" }], board: { g1: { where: "lower", layer: "behind" } } });
  assert.match(placed, /GRAPHIC WANTED: image, shot or popup at the line "word0" Put it in the middle of the screen[^.]*\. Layer: behind the speaker\./);
  assert.match(placed, /wanted-done <reel> w1/); assert.match(placed, /PLACE IT \(set this card's position in edit\.json before the render\): g1 \(tag\) @ cut [\d.]+s: the bottom, in the lower third/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(c.reel, "edit.json"), "utf8")).cards.find((x) => x.id === "g1").layer, "behind");
  // 0.47.0: 1 picture of theirs and no note is a straight swap the build does; a note, or a 2nd picture, still goes to Claude
  const swapped = c.imp({ board: { g1: { state: "c", files: ["popups/mine.gif"] } } });
  assert.doesNotMatch(swapped, /CHANGE REQUESTED/);
  assert.deepEqual((({ type, src, pos, x, y, loop }) => ({ type, src, pos, x, y, loop }))(JSON.parse(fs.readFileSync(path.join(c.reel, "edit.json"), "utf8")).cards.find((x) => x.id === "g1")), { type: "popup", src: "popups/mine.gif", pos: "custom", x: 540, y: 185, loop: true });
  assert.match(c.imp({ board: { g1: { state: "c", files: ["popups/mine.gif"], note: "make it spin" } } }), /CHANGE REQUESTED: g1[^\n]*make it spin[^\n]*popups\/mine\.gif/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(c.reel, "edit.json"), "utf8")).cards.find((x) => x.id === "g1").type, "tag");
  // 0.46.2: Size on a card. A kind the build can't size by itself is handed to Claude with the percent.
  assert.match(c.imp({ board: { g1: { scale: 1.3 } } }), /PLACE IT[^\n]*g1 \(tag\) @ cut [\d.]+s: make it 130% of its size/);
  c.imp({ wanted: [{ id: "w1", kind: "photo", line: "word0", where: "center", layer: "behind" }, { id: "w2", kind: "choose", line: "word5" }] });
  const done = py("review_sync.py", ["wanted-done", c.reel, "w1"], c.env); assert.equal(done.status, 0, done.stderr); assert.match(done.stdout, /1 asked-for graphic/);
  const after = c.imp(); assert.doesNotMatch(after, /at the line "word0"/); assert.match(after, /at the line "word5"/);
  assert.doesNotMatch(c.imp({}), /GRAPHIC|GRAPHICS AMOUNT/, "nothing asked, nothing printed");
  const core = createRequire(import.meta.url)(path.join(skill, "review", "core.js"));
  assert.equal(core.hash({}), core.hash({ wanted: [], amount: null }), "older fingerprints still match");
  assert.notEqual(core.hash({}), core.hash({ amount: "lots" })); assert.notEqual(core.hash({}), core.hash({ wanted: [{ id: "w1" }] }));
  assert.equal(JSON.parse(fs.readFileSync(path.join(c.out, "reel.json"), "utf8")).graphicsAmount, "some", "the dial starts at the brand's setting");
});

// 0.18.0: the Build preview button starts the build from the page. The cut, the render and the checks are stand-ins here
// (a real render needs Chrome and minutes); the import is the real one.
test("review page: Build preview imports the choices, runs the build steps, and writes the preview the page shows", { skip: skipReason }, async () => {
  const c = makeReel();
  fs.cpSync(path.join(c.out, "reel.json"), path.join(c.reel, "review_db", "reel", "current.json"), { recursive: true });
  write({ board: { g1: { state: "c", note: "make it pink" } }, wanted: [{ id: "w1", kind: "list", line: "alpha", note: "my 3 tools" }], notes: { cuts: "tighter please" } }, c.decisions);
  const stub = path.join(tmp("stubscripts"), "scripts"); fs.cpSync(path.join(skill, "scripts"), stub, { recursive: true }); fs.cpSync(path.join(skill, "review"), path.join(stub, "..", "review"), { recursive: true });   // the import reads ../review/core.js
  fs.writeFileSync(path.join(stub, "cut.py"), 'import shutil, sys\nfrom pathlib import Path\nr = Path(sys.argv[1]); shutil.copy(r / "raw.mp4", r / "master.mp4"); print("cut ok")\n');
  fs.writeFileSync(path.join(stub, "render.sh"), '#!/bin/bash\ncp "$1/master.mp4" "$1/final.mp4"\necho "note: stand-in render"\n');
  fs.writeFileSync(path.join(stub, "qa.py"), 'print("PASS (stand-in)")\n');
  const port = 7300 + Math.floor(Math.random() * 500), base = `http://127.0.0.1:${port}`;
  const p = spawn("node", [path.join(skill, "review", "studio-server.mjs"), c.reel, "--port", String(port)], { env: { ...process.env, REELS_HOME: c.home, REEL_EDITOR_SCRIPTS: stub, GIPHY_API_KEY: "" }, stdio: ["ignore", "pipe", "pipe"] });
  let out = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  for (let i = 0; i < 100 && !/Unmess Reels for/.test(out); i++) await new Promise((r) => setTimeout(r, 100));
  try {
    assert.match(out, /Unmess Reels for/, out);
    fs.rmSync(path.join(c.reel, "edit.json"), { force: true }); fs.rmSync(path.join(c.reel, "edl.json"), { force: true });   // never built
    assert.equal((await (await fetch(base + "/api/review-build")).json()).build.state, "idle");
    assert.equal((await fetch(base + "/api/review-build", { method: "POST", headers: { origin: "https://example.test", "sec-fetch-site": "cross-site" } })).status, 403, "another site can't start a build");
    const go = await (await fetch(base + "/api/review-build", { method: "POST" })).json(); assert.equal(go.ok, true, JSON.stringify(go));
    assert.equal((await fetch(base + "/api/review-build", { method: "POST" })).status, 400, "one build at a time");
    let j; for (let k = 0; k < 240; k++) { await new Promise((r) => setTimeout(r, 250)); j = await (await fetch(base + "/api/review-build")).json(); if (["done", "failed"].includes(j.build.state)) break; }
    assert.equal(j.build.state, "done", JSON.stringify(j) + out);
    assert.ok(j.build.told.some((l) => /^CHANGE REQUESTED: g1/.test(l)) && j.build.told.some((l) => /^GRAPHIC WANTED/.test(l)) && j.build.told.some((l) => /^NOTE/.test(l)), "what only Claude can do is handed back to the page: " + j.build.told.join(" | "));
    const latest = read(c.reel, "review_db", "builds", "latest.json"), edit = read(c.reel, "edit.json");
    assert.equal(latest.hash, edit.hash, "the page can tell the preview matches the choices"); assert.match(latest.url, /^\/files\/renders\/v001-phone\.mp4$/);
    assert.equal((await fetch(base + latest.url)).status, 200);
    assert.ok(fs.existsSync(path.join(c.reel, "final.mp4")) && fs.existsSync(path.join(c.reel, "edl.json")));
  } finally { p.kill(); }
  const rv = pageText(path.join(skill, "review", "reel-review.html"));
  for (const t of ["Build now, skip those for now", "Cancel, I'll ask Claude", "/api/review-build", "function needsClaude", "Step 2 of 4"]) assert.ok(rv.includes(t), t);
});

test("words changed on the review page go into the card (0.28.0); bad values are cut down or ignored", { skip: skipReason }, () => {
  const c = makeReel();
  c.imp({ board: { g1: { set: { text: "  new words\nhere ", title: "not a tag field", rows: ["x"] } } } });
  const card = read(c.reel, "edit.json").cards.find((x) => x.id === "g1");
  assert.equal(card.text, "new words here"); assert.equal(card.title, undefined, "a field the card doesn't have is not added"); assert.equal(card.rows, undefined);
  c.imp({ board: { g1: { set: { text: "x".repeat(200) } } } });
  assert.equal(read(c.reel, "edit.json").cards.find((x) => x.id === "g1").text.length, 80);
  c.imp({ board: { g1: { set: { text: "" } } } });
  assert.equal(read(c.reel, "edit.json").cards.find((x) => x.id === "g1").text, "hello", "empty words keep the old ones");
  const rv = pageText(path.join(skill, "review", "reel-review.html"));
  for (const t of ["WORD_FIELDS", "function wordsBox", "New words saved"]) assert.ok(rv.includes(t), t);
});

// Added by By Mel Ross (0.49.1): a graphic whose page data has no "place" still gets an outline, so it can be dragged and
// "Where on screen" has something to move. The guessed box is for the page only.
test("a graphic with no place gets a likely outline, and a picture can go in the lower third", { skip: skipReason }, () => {
  const core = createRequire(import.meta.url)(path.join(skill, "review", "core.js"));
  const reel = { words: [{ text: "a", s: 0, e: 0.4 }, { text: "b", s: 0.5, e: 0.9 }], board: [
    { id: "g1", type: "popup", kind: "GIF", w0: 0, pos: "top-right", size: 300 }, { id: "g2", type: "title", kind: "Title", w0: 1 }, { id: "g3", type: "tag", kind: "Pill", w0: 1, place: [240, 130, 600, 110] }] };
  const P = core.plan(reel, { cut: [[0, 1]] }), G = core.graphics(reel, { cut: [[0, 1]] }, P);
  assert.deepEqual(G[0].place, [720, 240, 300, 300]); assert.equal(G[0].guessed, true);
  assert.deepEqual(G[1].place, [90, 200, 900, 420]); assert.deepEqual(G[2].place, [240, 130, 600, 110]); assert.equal(G[2].guessed, undefined);
  const moved = core.graphics(reel, { cut: [[0, 1]], board: { g1: { xy: { x: 300, y: 900 } } } }, P);
  assert.deepEqual(moved[0].place, [150, 750, 300, 300], "a drag lands where it was dropped");
  const c = makeReel();
  c.imp({ board: { g1: { state: "c", files: ["popups/mine.gif"], where: "lower" } } });
  const card = JSON.parse(fs.readFileSync(path.join(c.reel, "edit.json"), "utf8")).cards.find((x) => x.id === "g1");
  assert.deepEqual([card.type, card.pos, card.x, card.y, "guessed" in card], ["popup", "custom", 540, 1300, false]);
});

// Added by By Mel Ross (0.51.0, the Scenes tab): a picture or words the person added themselves are built without Claude.
test("a picture or words added on the Scenes tab become graphics in the build, with nothing left for Claude", { skip: skipReason }, () => {
  const c = makeReel();
  const out = c.imp({ wanted: [
    { id: "wa", self: "picture", kind: "gif", files: ["popups/mine.gif"], ci: 0, word: 2, line: "x" },
    { id: "wb", self: "words", kind: "list", shape: "list", text: "three steps\nplan\nfilm\npost", ci: 1, word: 5, line: "y" },
    { id: "wc", self: "words", kind: "title", shape: "title", text: "big news", ci: 1, word: 7, line: "z" },
    { id: "wd", kind: "choose", note: "a chart", ci: 2, word: 8, line: "word8" },
    { id: "we", self: "picture", files: ["../../etc/passwd"], ci: 0, word: 1, line: "bad" }, { id: "wf", self: "words", shape: "nope", text: "x", ci: 0, word: 1, line: "bad" }],
    board: { wa: { xy: { x: 300, y: 900 }, scale: 1.3, badge: "white" }, wb: { badge: "white" } } });   // badge: a plate behind a picture (frame safety); a list card takes none
  assert.equal((out.match(/GRAPHIC WANTED/g) || []).length, 3, "only the described one and the 2 that can't be made go to Claude");
  assert.match(out, /GRAPHIC WANTED: your choice of card at the line "word8": a chart/);
  const cards = JSON.parse(fs.readFileSync(path.join(c.reel, "edit.json"), "utf8")).cards, by = Object.fromEntries(cards.map((x) => [x.id, x]));
  assert.deepEqual((({ type, src, pos, x, y, loop }) => ({ type, src, pos, x, y, loop }))(by.wa), { type: "popup", src: "popups/mine.gif", pos: "custom", x: 300, y: 900, loop: true });
  assert.equal(by.wa.badge, "white"); assert.equal(by.wb.badge, undefined);
  assert.ok(by.wa.start > 0 && by.wb.start > by.wa.start && by.wc.start > by.wb.start, "each starts on its own word, in order"); assert.equal("mine" in by.wa, false);
  assert.deepEqual([by.wb.type, by.wb.title, by.wb.rows], ["card", "three steps", ["plan", "film", "post"]]); assert.deepEqual([by.wc.type, by.wc.text], ["title", "big news"]);
  assert.equal(by.we, undefined); assert.equal(by.wf, undefined);
  // 0.52.0 (L28): "Full screen" on the Scenes tab writes a cutaway that lasts 2 s, built without Claude
  const full = c.imp({ wanted: [{ id: "wg", self: "picture", full: true, kind: "photo", files: ["popups/mine.jpg"], ci: 0, word: 2, line: "x" }] });
  assert.doesNotMatch(full, /GRAPHIC WANTED|PLACE IT/);
  const cut = JSON.parse(fs.readFileSync(path.join(c.reel, "edit.json"), "utf8")).cards.find((x) => x.id === "wg");
  assert.deepEqual([cut.type, cut.src, cut.zoom, "pos" in cut, "loop" in cut], ["cutaway", "popups/mine.jpg", 1.08, false, false]); assert.ok(Math.abs(cut.end - cut.start - 2) < 0.01, "2 seconds");
});

// Added by By Mel Ross (0.52.1): 3 bugs found by reading the code. How captions highlight was left out of the build
// fingerprint, so the page said "It matches your choices" after it changed. `wanted-done all` marked the person's own
// pictures and words done, and they left the reel. A picture set to the top sat under Instagram's top bar.
test("caption mode changes the fingerprint, the person's own graphics outlast wanted-done, and a top picture clears the top bar", { skip: skipReason }, () => {
  const C = createRequire(import.meta.url)(path.join(skill, "review", "core.js"));
  assert.notEqual(C.hash({ capmode: "word" }), C.hash({ capmode: "spoken" })); assert.notEqual(C.hash({ capmode: "word" }), C.hash({}));
  assert.equal(C.hash({ capmode: null }), C.hash({}), "a reel with no pick keeps its older fingerprint");
  const c = makeReel();
  c.imp({ wanted: [{ id: "wa", self: "picture", kind: "photo", files: ["popups/mine.jpg"], ci: 0, word: 2, line: "x" }, { id: "wd", kind: "choose", note: "a chart", ci: 2, word: 8, line: "word8" }] });
  const done = py("review_sync.py", ["wanted-done", c.reel, "all"], c.env); assert.equal(done.status, 0, done.stderr); assert.match(done.stdout, /^1 asked-for/);
  const saved = read(c.decisions).wanted; assert.equal(saved.find((w) => w.id === "wd").done, true); assert.equal("done" in saved.find((w) => w.id === "wa"), false);
  // one already marked done by the earlier version comes back
  const out = c.imp({ wanted: [{ id: "wa", self: "picture", done: true, kind: "photo", files: ["popups/mine.jpg"], ci: 0, word: 2, line: "x" }] });
  const pic = read(c.reel, "edit.json").cards.find((x) => x.id === "wa"); assert.deepEqual([pic.type, pic.pos], ["popup", "top-center"]); assert.doesNotMatch(out, /GRAPHIC WANTED/);
  const R = read(c.reel, "review_reel.json"), d = read(c.decisions), P = C.plan(R, { ...d, cut: R.proposedCut, captions: R.captions });
  assert.equal(C.graphics(R, { ...d, cut: R.proposedCut }, P).find((g) => g.id === "wa").place[1], 240, "the page's outline starts under the top bar");
  const build = fs.readFileSync(path.join(skill, "scripts", "build_reel.py"), "utf8");
  assert.match(build, /if SAFE_TOP and c\.get\("safe"\) is not False:\s+top0 = max\(top0, SAFE_TOP\)/);
});

// Added by By Mel Ross (0.52.2): a graphic whose end word is past the last word used to stop the page loading and the import.
test("a word number past the end counts as cut instead of stopping everything", { skip: skipReason }, () => {
  const C = createRequire(import.meta.url)(path.join(skill, "review", "core.js"));
  const R = { words: [{ text: "a", s: 0, e: 0.3 }, { text: "b", s: 0.4, e: 0.7 }, { text: "c.", s: 0.8, e: 1.1 }], srcDur: 2, speed: 1, captions: [{ w: [0, 1, 2] }], board: [{ id: "g1", type: "title", w0: 0, w1: 9 }] };
  const P = C.plan(R, { cut: [] }), g = C.graphics(R, { cut: [] }, P)[0];
  assert.equal(P.removed(9), true); assert.ok(!g.gone); assert.ok(g.end > g.start && g.end <= P.cutDur + 0.01, "it ends on the last word that is there");
});

// Added by By Mel Ross (0.53.0): several pictures on 1 scene. Each becomes its own popup; the arrangement sets where each
// sits, "at" sets the word each pops in on, and every spot clears Instagram's top bar and the captions.
test("several pictures on 1 scene: 5 arrangements, a word for each, and plain popups in the plan", { skip: skipReason }, () => {
  const C = createRequire(import.meta.url)(path.join(skill, "review", "core.js"));
  for (const [a, A] of Object.entries(C.ARRANGE)) for (let n = A.min; n <= A.max; n++) for (let k = 0; k < n; k++) { const p = C.arrange(a, k, n); assert.ok(p.y - p.size / 2 >= 240 && p.y + p.size / 2 <= 1240 && p.x - p.size / 2 >= 40 && p.x + p.size / 2 <= 1040, `${a} ${k + 1}/${n} is inside the safe area`); }
  assert.deepEqual([C.arrFor("row", 2), C.arrFor("side", 6), C.arrFor("nope", 3), C.arrFor("column", 5)], ["side", "row", "side", "column"], "an arrangement that can't hold that many falls back");
  const W = []; for (let i = 0; i < 12; i++) W.push({ text: "w" + i + (i % 4 === 3 ? "." : ""), s: i * 0.5, e: i * 0.5 + 0.4 });
  const R = { words: W, srcDur: 6.5, speed: 1, captions: [{ w: [0, 1, 2, 3] }, { w: [4, 5, 6, 7] }, { w: [8, 9, 10, 11] }], board: [] }, files = ["popups/a.jpg", "popups/b.gif", "popups/c.png"];
  const run = (extra) => { const d = { cut: [], wanted: [{ id: "wa", self: "picture", files, word: 4, ...extra }] }; return C.graphics(R, d, C.plan(R, d)); };
  let G = run({ arr: "side", at: [4, 5, 6] });
  assert.deepEqual(G.map((g) => g.id), ["wa", "wa-p2", "wa-p3"]); assert.deepEqual(G.map((g) => +g.start.toFixed(2)), [2, 2.5, 3], "each pops in on its word"); assert.equal(new Set(G.map((g) => g.end)).size, 1, "and they leave together");
  assert.deepEqual([G[0].sfx, G[1].sfx, G[1].loop, G[1].group, G[2].gk], [undefined, false, true, "wa", 2]);
  G = run({ arr: "after" }); assert.ok(G[0].end === G[1].start && G[1].end === G[2].start && G[0].start === 2, "one after the other shares the line with no gap");
  G = run({ arr: "after", at: [4, 6, 9] }); assert.deepEqual(G.map((g) => [+g.start.toFixed(2), +g.end.toFixed(2)]), [[2, 3], [3, 4.5], [4.5, 6]]);
  G = run({ arr: "stack" }); assert.deepEqual(G.map((g) => g.rotate), [-7, 4, -3]);
  assert.equal(run({ files: ["popups/a.jpg"], arr: "stack" }).length, 1, "1 picture is still 1 plain popup");
  const c = makeReel();
  c.imp({ wanted: [{ id: "wa", self: "picture", kind: "photo", files, arr: "stack", ci: 0, word: 2, line: "x" }] });
  const cards = read(c.reel, "edit.json").cards.filter((x) => String(x.id).startsWith("wa"));
  assert.deepEqual(cards.map((x) => [x.id, x.type, x.pos, x.src, x.rotate, x.sfx]), [["wa", "popup", "custom", "popups/a.jpg", -7, undefined], ["wa-p2", "popup", "custom", "popups/b.gif", 4, false], ["wa-p3", "popup", "custom", "popups/c.png", -3, false]]);
  assert.ok(cards.every((x) => !("group" in x) && !("gk" in x) && !("arr" in x) && Number.isFinite(x.x) && Number.isFinite(x.y) && x.size === 300));
});

// Added by By Mel Ross (0.54.0): pacing and speed picked for 1 reel on the Cut tab.
test("a pace and a speed picked for 1 reel change the cut, the fingerprint and edl.json", { skip: skipReason }, () => {
  const C = createRequire(import.meta.url)(path.join(skill, "review", "core.js"));
  const presets = JSON.parse(spawnSync("python3", ["-c", "import json,sys; sys.path.insert(0, sys.argv[1]); import pacing; print(json.dumps(pacing.PRESETS))", path.join(skill, "scripts")], { encoding: "utf8" }).stdout);
  for (const k of Object.keys(presets)) assert.deepEqual(C.PACES[k], { pause_min: presets[k].pause_min, air: presets[k].air }, `the page's "${k}" matches scripts/pacing.py`);
  assert.deepEqual(Object.keys(C.PACES).sort(), Object.keys(presets).sort());
  const W = []; let t = 0; [0.1, 0.3, 0.5, 0.7, 0.1, 0.22, 0.9, 0.1, 0.4, 0.1].forEach((gap, i) => { W.push({ text: "w" + i, s: t, e: t + 0.3 }); t += 0.3 + gap; });
  const R = { words: W, srcDur: t, speed: 1.1, pacing: { pause_min: 0.25, air: 0.06 }, captions: [{ w: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] }], board: [] }, P = (d) => C.plan(R, { cut: [], ...d });
  assert.ok(P({ pace: "natural" }).cutDur > P({}).cutDur && P({}).cutDur > P({ pace: "fast" }).cutDur, "relaxed keeps more quiet than tight, tight more than quick");
  assert.ok(Math.abs(P({ speed: 1 }).cutDur * 1 - P({ speed: 1.2 }).cutDur * 1.2) < 1e-9); assert.equal(P({ speed: 9 }).speed, 1.1, "a speed out of range is ignored"); assert.equal(P({ pace: "nope" }).cutDur, P({}).cutDur);
  assert.equal(new Set([C.hash({}), C.hash({ pace: "fast" }), C.hash({ speed: 1.2 }), C.hash({ pace: "fast", speed: 1.2 })]).size, 4); assert.equal(C.hash({ pace: null, speed: null }), C.hash({}), "no pick keeps the older fingerprint");
  const c = makeReel();
  c.imp({ speed: 1.2, pace: "fast" }); const edl = read(c.reel, "edl.json"), end = read(c.reel, "edit.json").captions.at(-1).end; assert.equal(edl.speed, 1.2);
  c.imp({}); assert.equal(read(c.reel, "edl.json").speed, read(c.reel, "review_reel.json").speed, "taking the pick back puts the draft's own speed in edl.json (0.55.0: always written, so a later change to the brand's speed can't pull the cut and the captions apart)"); assert.ok(read(c.reel, "edit.json").captions.at(-1).end > end, "and the reel is longer again");
  const server = fs.readFileSync(path.join(skill, "review", "editor-server.mjs"), "utf8"); assert.match(server, /const speedOf = \(brand, edl\) => \(Number\(edl && edl\.speed\) >= 0\.8/);
});

// Added by By Mel Ross (0.57.0): "Try another". A graphic's alternates travel from proposal.json to the page, and the
// one picked takes its place at the same words.
test("try another: alternates are cleaned on export, swapped in by the pick, and built as an ordinary card", { skip: skipReason }, () => {
  const C = createRequire(import.meta.url)(path.join(skill, "review", "core.js"));
  const g = { id: "g1", type: "note", text: "a / b", w0: 2, w1: 4, sfx: { name: "swish", db: -13 }, place: [1, 2, 3, 4], alts: [{ type: "tag", name: "Small label", text: "a b", id: "zz", w0: 9 }, { type: "note", text: "other words" }] };
  assert.equal(C.altOf(g, null), g); assert.equal(C.altOf(g, 7), g, "a number with no alternate changes nothing");
  assert.deepEqual(C.altOf(g, 0), { id: "g1", w0: 2, alts: g.alts, alt: 0, w1: 4, type: "tag", name: "Small label", text: "a b" }, "same id and words; no sound or box from another type");
  assert.deepEqual(C.altOf(g, 1).sfx, { name: "swish", db: -13 }, "the same type keeps its sound");
  const c = makeReel(), prop = read(c.reel, "proposal.json");
  prop.cards[0].alts = [{ type: "title", name: "Big headline", text: "hello / there", id: "x9", anchor: "alpha", w0: 0 }, "junk", { text: "no type" }, { type: "note", text: "hello" }, { type: "stat", value: "1" }, { type: "tag", text: "a 4th" }];
  write(prop, c.reel, "proposal.json");
  const ex = py("review_sync.py", ["export", c.reel, path.join(c.reel, "proposal.json"), c.out], c.env); assert.equal(ex.status, 0, ex.stdout + ex.stderr);
  const board = read(c.reel, "review_reel.json").board[0];
  assert.deepEqual(board.alts, [{ type: "title", name: "Big headline", text: "hello / there" }, { type: "note", text: "hello" }, { type: "stat", value: "1" }], "3 at most, each with a type, none with an id, anchor or words of its own");
  c.imp({}); const was = read(c.reel, "edit.json").cards.find((x) => x.id === "g1"); assert.equal(was.type, "tag");
  c.imp({ board: { g1: { alt: 0, state: "k" } } }); const now = read(c.reel, "edit.json").cards.find((x) => x.id === "g1");
  assert.deepEqual([now.type, now.text, now.start, "alts" in now, "name" in now, "alt" in now], ["title", "hello / there", was.start, false, false, false]);
  c.imp({ board: { g1: { state: "k" } } }); assert.equal(read(c.reel, "edit.json").cards.find((x) => x.id === "g1").type, "tag", "As drafted puts the first one back");
  assert.notEqual(C.hash({ board: { g1: { alt: 0 } } }), C.hash({ board: { g1: {} } }), "the pick is part of the fingerprint");
});
