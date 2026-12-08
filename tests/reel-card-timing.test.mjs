// Added by By Mel Ross. Graphics and captions land on the word that is spoken: anchor lookup that snaps and never drops a
// card quietly, "on_word" cards, touch-ups that carry them, and the sweep that lists what is early or late.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { ff, skill, skipReason, tmp, py } from "./reel-helpers.mjs";

const SC = path.join(skill, "scripts");
const pyJSON = (code, ...args) => {
  const r = spawnSync("python3", ["-c", `import json, sys; sys.path.insert(0, ${JSON.stringify(SC)}); import card_timing as C, touchups as T\n${code}`, ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const W = (text, s) => ({ text, s, e: s + 0.3 });

test("anchor lookup: an `after` on or past the word's start still finds it; a missing word is None, not a silent skip", { skip: skipReason }, () => {
  const words = [W("so", 1), W("the", 2), W("table", 12.3), W("is", 13), W("table", 20)];
  const r = pyJSON(`w = ${JSON.stringify(words)}
f = lambda a, t=None: C.find_anchor(w, a, t)
print(json.dumps({
  "past": f("table", 12.34), "exactAfter": f("table", 12.3), "later": f("table", 15), "before": f("table", 5), "none": f("table"),
  "plural": f("tables", 12.3), "missing": f("kitchen", 12), "noAfter": f("is")}))`);
  assert.equal(r.past.i, 2, "after 0.04 s past the start is the same word");
  assert.equal(r.past.how, "snapped");
  assert.equal(r.exactAfter.how, "exact");
  assert.equal(r.later.i, 4, "the next 'table' at or after the hint");
  assert.equal(r.before.i, 2, "nearest at or after a hint that is early");
  assert.equal(r.none.i, 2);
  assert.equal(r.plural.how, "similar");
  assert.equal(r.missing, null);
  assert.equal(r.noAfter.i, 3);
});

test("on_word: the card starts when the word is heard (caption time less caption_lead less its own lead) and keeps its length", { skip: skipReason }, () => {
  const r = pyJSON(`edit = {"caption_lead": 0.3, "captions": [{"words": [{"text": "put", "t": 4.0}, {"text": "table", "t": 5.0}, {"text": "table", "t": 9.0}]}],
  "cards": [{"id": "a", "type": "sticker", "on_word": "Table", "start": 1.0, "end": 3.5}, {"id": "b", "type": "tag", "on_word": "table", "occurrence": 2, "start": 0}, {"id": "c", "type": "tag", "on_word": "kitchen", "start": 2, "end": 4}, {"id": "d", "type": "tag", "on_word": "table", "lead": 0.2}]}
done, problems = C.resolve_cards(edit)
print(json.dumps({"cards": edit["cards"], "done": len(done), "problems": problems, "lead": C.caption_lead({"caption_lead": 5})}))`);
  const [a, b, c, d] = r.cards;
  assert.equal(a.start, 4.62, "5.0 - 0.3 - 0.08");
  assert.equal(a.end, 7.12, "2.5 s long still");
  assert.equal(b.start, 8.62, "the 2nd 'table'");
  assert.equal(c.start, 2, "a word that is not there leaves the card where it is");
  assert.match(r.problems[0], /kitchen/);
  assert.equal(d.start, 4.5, "its own lead: 5.0 - 0.3 - 0.2");
  assert.equal(r.done, 3);
  assert.equal(r.lead, 0.8, "caption_lead goes to 0.8 s");
});

test("touch-ups carry on_word as the word: a different cut moves the card with the word, and a cut moment does not lose it", { skip: skipReason }, () => {
  const r = pyJSON(`
base = {"cards": [{"id": "x", "type": "tag", "text": "hi", "start": 1.0, "end": 2.0}], "captions": [{"words": [{"text": "table", "t": 3.0}]}]}
cur = json.loads(json.dumps(base)); cur["cards"].append({"id": "n1", "type": "sticker", "on_word": "table", "start": 2.9, "end": 4.0})
cur["cards"].append({"id": "n2", "type": "sticker", "on_word": "table", "start": 8.0, "end": 9.0})
keep_old = [[0, 20]]
import tempfile, pathlib
d = pathlib.Path(tempfile.mkdtemp()); (d / "editor").mkdir()
json.dump({"edit": base, "keep": keep_old, "speed": 1.0}, open(d / "editor" / "import-base.json", "w"))
json.dump(cur, open(d / "edit.json", "w")); json.dump({"keep": keep_old}, open(d / "edl.json", "w"))
touch = T.collect(d)
# the new cut drops 0-5 s of the clip: "table" (3 s in the clip) is now cut, the other words move
new_keep = [[5, 20]]
fresh = {"cards": [{"id": "x", "type": "tag", "text": "hi", "start": 0.5, "end": 1.0}], "captions": [{"words": [{"text": "table", "t": 6.0}]}]}
kept, lost = T.apply(touch, fresh, new_keep, 1.0)
print(json.dumps({"cards": fresh["cards"], "kept": kept, "lost": lost}))`);
  const ids = r.cards.map((c) => c.id);
  assert.ok(ids.includes("n1") && ids.includes("n2"), "both on_word cards survive although the moment they sat on is cut");
  for (const c of r.cards.filter((c) => c.on_word)) assert.equal(c.start, 5.92, "6.0 - 0.08, the word's place in the new cut");
  assert.equal(r.lost.length, 0);
});

// a clip with voice bursts at 1, 3, 5 and 7 s; the "transcript" says each word starts 0.3 s after the sound
const clip = () => {
  const dir = tmp("sweep");
  ff(["-f", "lavfi", "-i", "aevalsrc='0.5*sin(2*PI*220*t)*(between(t,1,1.6)+between(t,3,3.6)+between(t,5,5.6)+between(t,7,7.6))+0.0005*random(0)':s=16000:d=9", "-c:a", "aac", path.join(dir, "master.mp4")]);
  return dir;
};
const edit = (extra) => ({ captions: [{ start: 1, end: 8, words: [["one", 1.3], ["two", 3.3], ["table", 5.3], ["four", 7.3]].map(([text, t]) => ({ text, t })) }], cards: [], ...extra });

test("sweep: with the lead applied the captions are on the word, and a card not on the word is named late with its fix", { skip: skipReason }, () => {
  const dir = clip();
  fs.writeFileSync(path.join(dir, "edit.json"), JSON.stringify(edit({ caption_lead: 0.3, cards: [{ id: "s1", type: "sticker", text: "table", anchor_word: "table", start: 5.3 }, { id: "s2", type: "tag", text: "x", on_word: "four", start: 0 }, { id: "s3", type: "tag", text: "free" }] })));
  const r = spawnSync("python3", [path.join(SC, "card_timing.py"), "check", dir], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /caption_lead 0\.30 s applied/);
  assert.match(r.stdout, /LATE: sticker "table" \(s1\) shows at 5\.30 s, "table" is said at 5\.00 s/);
  assert.match(r.stdout, /add "on_word": "table"/);
  assert.doesNotMatch(r.stdout, /tag "x"/, "the on_word card lands on its word");
  assert.match(r.stdout, /Not tied to a word.*tag "free"/);
});

test("sweep: --fix sets the lead the voice needs (QA and the fix say the same number) and puts the late card on its word", { skip: skipReason }, () => {
  const dir = clip();
  fs.writeFileSync(path.join(dir, "edit.json"), JSON.stringify(edit({ caption_lead: 0.1, cards: [{ id: "s1", type: "sticker", text: "table", anchor_word: "table", start: 5.3 }] })));
  const r = spawnSync("python3", [path.join(SC, "card_timing.py"), "check", dir, "--fix"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /run \+0\.30 s against the voice.*caption_lead 0\.10 s is applied, so captions show 0\.20 s late/);
  assert.match(r.stdout, /"caption_lead": 0\.30/);
  const after = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
  assert.equal(after.caption_lead, 0.3);
  assert.equal(after.cards[0].on_word, "table");
  assert.ok(Math.abs(after.cards[0].start - 4.92) < 0.011, "5.3 - 0.3 - 0.08");
  assert.ok(fs.existsSync(path.join(dir, "editor", "pre-timing-fix-edit.json")));
  const again = spawnSync("python3", [path.join(SC, "card_timing.py"), "check", dir], { encoding: "utf8" });
  assert.match(again.stdout, /on the word|Nothing early or late/);
});

test("unplaced cards are kept as notes the build prints", { skip: skipReason }, () => {
  const r = pyJSON(`
import tempfile, pathlib
d = pathlib.Path(tempfile.mkdtemp())
C.save_notes(d, "export", ['sticker "q1" was NOT placed: the word "x" is not in the transcript'])
C.save_notes(d, "import", ["graphic left out, its words are cut: tag \\"t2\\""])
a = C.load_notes(d); C.save_notes(d, "export", []); b = C.load_notes(d); C.save_notes(d, "import", []);
print(json.dumps({"a": a, "b": b, "gone": not (d / "editor" / "card-notes.json").exists()}))`);
  assert.equal(r.a.length, 2); assert.equal(r.b.length, 1); assert.equal(r.gone, true);
});

// the whole path: export snaps an `after` that sits past the word, says what it could not place, and import names cards
// that moved or were left out because their words are cut
const NAMES = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa", "lambda", "mu"];
const w = (o, ...p) => fs.writeFileSync(path.join(...p), JSON.stringify(o));
const rd = (...p) => JSON.parse(fs.readFileSync(path.join(...p), "utf8"));

test("export and import: a late `after` still lands on the word, an unknown word is named (not dropped quietly), cut words are said", { skip: skipReason }, () => {
  const dir = tmp("anchors"), home = path.join(dir, "reels"), reel = path.join(home, "r1");
  fs.mkdirSync(reel, { recursive: true });
  w({ name: "Test", speed: 1, colors: { main: "#112233", pop: "#aabbcc", light: "#ffffff" }, captions: { mode: "word", size: 90 } }, home, "brand.json");
  ff(["-f", "lavfi", "-i", "testsrc2=s=90x160:r=30:d=19", "-f", "lavfi", "-i", "sine=f=220:d=19", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(reel, "raw.mp4")]);
  ff(["-i", path.join(reel, "raw.mp4"), "-ac", "1", "-ar", "48000", path.join(reel, "voice.wav")]);
  w(NAMES.map((text, i) => ({ text, start: i * 1.5 + 0.2, end: i * 1.5 + 0.6 })), reel, "transcript.json");
  const card = (id, anchor, after) => ({ id, type: "tag", kind: "Pill", what: "Pill", text: id, anchor, after, place: [240, 130, 600, 110] });
  w({ title: "T", proposedCut: [[0, 19]], accentWords: [], cards: [card("late", "gamma", 3.24), card("nope", "kitchen", 3), card("cutme", "delta", 4.7), card("lastone", "mu", 16.7)] }, reel, "proposal.json");
  const env = { REELS_HOME: home };
  const ex = py("review_sync.py", ["export", reel, path.join(reel, "proposal.json"), path.join(dir, "out")], env);
  assert.equal(ex.status, 0, ex.stdout + ex.stderr);
  assert.match(ex.stdout, /NOTE \(tell them\): tag "nope" was NOT placed: the word "kitchen" is not in the transcript \(looked near 3\.0 s\)/);
  assert.match(ex.stdout, /tag "late" was placed on snapped word "gamma" at 3\.20 s/);
  assert.deepEqual(rd(reel, "review_reel.json").board.map((b) => b.id), ["late", "cutme", "lastone"], "3 placed, the unplaceable one named");
  assert.match(rd(reel, "editor", "card-notes.json").export[0], /"nope" was NOT placed/);
  const dec = path.join(reel, "review_db", "review", "current.json");
  fs.mkdirSync(path.dirname(dec), { recursive: true });
  w({ cut: [3, 11] }, dec);   // delta (3) and mu (11) are cut
  const imp = py("review_sync.py", ["import", reel, dec], env);
  assert.equal(imp.status, 0, imp.stdout + imp.stderr);
  assert.match(imp.stdout, /NOTE \(tell them\): 1 graphic\(s\) left out because every word they sit on is cut: tag "lastone"/);
  assert.match(imp.stdout, /NOTE \(tell them\): tag "cutme".* moved to "epsilon"/);
  const edit = rd(reel, "edit.json");
  assert.deepEqual(edit.cards.map((c) => [c.id, c.anchor_word]).sort(), [["cutme", "epsilon"], ["late", "gamma"]]);
  assert.equal(rd(reel, "editor", "card-notes.json").import.length, 2);
});

test("build: an on_word card shows when the word is heard, notes for cards that were not placed print as warnings", { skip: skipReason }, () => {
  const dir = tmp("buildword"), reel = path.join(dir, "reel"), home = path.join(dir, "home"), engine = path.join(dir, "engine");
  fs.mkdirSync(reel); fs.mkdirSync(home); fs.mkdirSync(path.join(engine, "sfx"), { recursive: true }); fs.mkdirSync(path.join(reel, "editor"));
  fs.writeFileSync(path.join(engine, "gsap.min.js"), "/* stand-in */");
  ff(["-f", "lavfi", "-i", "color=c=gray:s=270x480:r=30:d=6", "-f", "lavfi", "-i", "sine=f=220:d=6", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(reel, "master.mp4")]);
  fs.writeFileSync(path.join(home, "brand.json"), JSON.stringify({ colors: { main: "#0d2b2d", pop: "#B9C8A5", light: "#f5f2ec" }, sfx: "none" }));
  fs.writeFileSync(path.join(reel, "edit.json"), JSON.stringify({ caption_lead: 0.3, punch: [], captions: [{ start: 1, end: 3, words: [{ text: "the", t: 1.1 }, { text: "table", t: 2.5 }] }],
    cards: [{ id: "t1", type: "tag", text: "TABLE", on_word: "table", start: 0, end: 1, quiet: false }, { id: "t2", type: "tag", text: "GONE", on_word: "sofa", start: 4, end: 5, quiet: false }] }));
  fs.writeFileSync(path.join(reel, "editor", "card-notes.json"), JSON.stringify({ export: ['sticker "q1" was NOT placed: the word "x" is not in the transcript'] }));
  const r = py("build_reel.py", [reel], { REELS_HOME: home, REEL_ENGINE: engine });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /on_word: tag "TABLE" \(t1\) shows at 2\.12 s, on the word "table"/, "2.5 - 0.3 - 0.08");
  assert.match(r.stdout, /^warning: tag "GONE" \(t2\) says on_word "sofa", but that word is not in the captions/m);
  assert.match(r.stdout, /^warning: sticker "q1" was NOT placed/m);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(reel, "edit.json"), "utf8")).cards[0].start, 0, "the build resolves in memory; edit.json is not rewritten");
});

test("touch-ups: a caption_lead set by hand is laid in BEFORE on_word graphics are placed (a page build must not push them late)", { skip: skipReason }, () => {
  const out = pyJSON(`
none = {"added": [], "changed": [], "deleted": []}
card = {"id": "t1", "type": "title", "text": "TABLE", "on_word": "table", "start": 2.12, "end": 3.5}
touch = {"speed": 1.0, "dropped": [], "words": [], "cards": {"added": [{"item": card, "src": {"start": 2.12, "end": 3.5}}], "changed": [], "deleted": []},
         "sounds": none, "extra": {"caption_lead": 0.3}, "look": {}, "base_look": {}}
edit = {"captions": [{"start": 1, "end": 3, "words": [{"text": "the", "t": 1.1}, {"text": "table", "t": 2.5}]}], "cards": []}
kept, lost = T.apply(touch, edit, [[0, 10]], 1.0)
print(json.dumps([edit["cards"][0]["start"], edit["caption_lead"], lost]))
`);
  assert.deepEqual(out, [2.12, 0.3, []], "2.5 - 0.3 - 0.08, not the bare word time 2.42");
});
