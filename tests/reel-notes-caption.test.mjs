// Added by By Mel Ross. Notes typed on the review page get an answer and a done mark written back beside them (scripts/note_replies.py), through
// the same guarded save the page uses; and the Caption page's "Copy this caption" marks the draft chosen so a caption.txt is written.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { py, skill, skipReason, tmp, pageText } from "./reel-helpers.mjs";

const review = path.join(skill, "review");
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
function reelWithNotes(notes = { preview: "take off half a second at the start", cuts: "keep the pause after hello" }) {
  const reel = path.join(tmp("notes"), "r1"), f = path.join(reel, "review_db", "review", "current.json");
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ cut: [1], notes, updatedAt: "2026-12-05T10:00:00.000Z" }));
  return { reel, f };
}

test("note_replies: reply, done and list, in plain words, and the note stays as typed", { skip: skipReason }, () => {
  const { reel, f } = reelWithNotes();
  let r = py("note_replies.py", ["list", reel]); assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /OPEN {2}preview: take off half a second/); assert.match(r.stdout, /OPEN {2}cuts: keep the pause/);
  r = py("note_replies.py", ["reply", reel, "preview", "Took 0.5 s off the start: the reel now begins on 'so'."]); assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /answer: Took 0\.5 s/); assert.match(r.stdout, /left open/);
  let d = read(f);
  assert.deepEqual(d.notes, { preview: "take off half a second at the start", cuts: "keep the pause after hello" }, "what they typed is untouched");
  assert.equal(d.noteReplies.preview.done, false); assert.equal(d.noteReplies.preview.note, "take off half a second at the start"); assert.deepEqual(d.cut, [1], "other decisions untouched");
  assert.notEqual(d.updatedAt, "2026-12-05T10:00:00.000Z");
  r = py("note_replies.py", ["done", reel, "preview"]); assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /marked done/); d = read(f);
  assert.equal(d.noteReplies.preview.done, true); assert.match(d.noteReplies.preview.answer, /^Took 0\.5 s/, "done keeps the answer already given");
  r = py("note_replies.py", ["reply", reel, "sound", "x"]); assert.notEqual(r.status, 0); assert.match(r.stderr, /no note under "sound".*preview, cuts/);
  r = py("note_replies.py", ["list", reel]); assert.match(r.stdout, /DONE {2}preview/); assert.match(r.stdout, /OPEN {2}cuts/);
});

test("note_replies: an answer is for the wording it was given to; editing the note opens it again", { skip: skipReason }, () => {
  const { reel, f } = reelWithNotes();
  assert.equal(py("note_replies.py", ["done", reel, "preview", "Done."]).status, 0);
  const d = read(f); d.notes.preview = "take off a whole second at the start"; fs.writeFileSync(f, JSON.stringify(d));
  const r = py("note_replies.py", ["list", reel]); assert.match(r.stdout, /OPEN \(they changed the note after the answer\)/);
});

test("note_replies: the import says each open note once with how to answer, and not what is done", { skip: skipReason }, () => {
  const out = py("note_replies.py", ["--help"]);   // usage text, not a crash
  assert.notEqual(out.status, 0);
  const code = `
import json, sys
sys.path.insert(0, sys.argv[1])
import note_replies as N
d = {"notes": {"preview": "take off half a second", "cuts": "x", "sound": "  "}, "noteReplies": {"cuts": {"note": "x", "answer": "Done, yes", "done": True}}}
print(json.dumps(N.lines_for_import(d)))`;
  const f = path.join(tmp("pyn"), "t.py"); fs.writeFileSync(f, code);
  const r = spawnSync("python3", [f, path.join(skill, "scripts")], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr);
  const lines = JSON.parse(r.stdout);
  assert.equal(lines[0], "NOTE (preview): take off half a second"); assert.match(lines[1], /^NOTE \(cuts\) already done: x/); assert.match(lines[2], /note_replies\.py reply/);
  assert.equal(lines.length, 3, "an empty note is not listed");
});

test("note_replies: a save made meanwhile is not written over (the write is retried), and the page's own save still merges", { skip: skipReason }, async () => {
  const { reel, f } = reelWithNotes();
  const code = `
import json, sys
sys.path.insert(0, sys.argv[1])
import note_replies as N
n = [0]
def change(d):
    n[0] += 1
    if n[0] == 1:   # the page saves while we are working
        raw = json.load(open(sys.argv[2])); raw["cut"] = [1, 2, 3]; open(sys.argv[2], "w").write(json.dumps(raw))
    d.setdefault("noteReplies", {})["preview"] = {"note": "take off half a second at the start", "answer": "ok", "done": True}
    return "done"
N.update(sys.argv[3], change)
print(json.dumps({"tries": n[0]}))`;
  const t = path.join(tmp("pyr"), "t.py"); fs.writeFileSync(t, code);
  const r = spawnSync("python3", [t, path.join(skill, "scripts"), f, reel], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).tries, 2, "read again after the other save");
  const d = read(f); assert.deepEqual(d.cut, [1, 2, 3], "the page's save is kept"); assert.equal(d.noteReplies.preview.done, true, "and the answer is added to it");
  assert.equal(fs.existsSync(f + ".tmp"), false);

  // the version tag is the page's: a page holding the old tag is told the file moved, and merges instead of overwriting
  const shim = await import(pathToFileURL(path.join(review, "review-shim.mjs")).href), core = createRequire(import.meta.url)(path.join(review, "core.js"));
  const before = fs.readFileSync(f, "utf8"), tag = shim.etagOf(before);
  const once = py("note_replies.py", ["reply", reel, "cuts", "Kept it."]); assert.equal(once.status, 0, once.stderr);
  const stale = shim.putDoc(f, JSON.stringify({ ...JSON.parse(before), cut: [9] }), tag);
  assert.equal(stale.status, 409, "the page's save from the old version is refused with the file as it is now");
  const theirs = JSON.parse(stale.body), base = JSON.parse(before), mine = { ...base, notes: { ...base.notes, preview: "take off half a second at the start, and the end" } };
  const m = core.merge3(base, mine, theirs);
  assert.equal(m.merged.noteReplies.cuts.answer, "Kept it.", "the page's merge keeps the answer written meanwhile");
  assert.equal(m.merged.notes.preview, "take off half a second at the start, and the end", "and the person's new typing");
  assert.equal(m.merged.noteReplies.preview.done, true);
});

test("pages: the answer and Done show under the typed note, on the review page and the Edit page", () => {
  const rv = pageText(path.join(review, "review.js")), st = pageText(path.join(review, "studio.js"));
  for (const t of [rv, st]) for (const need of ["noteReplies", "Done", "earlier version of this note"]) assert.ok(t.includes(need), need);
  assert.ok(pageText(path.join(review, "reel-review.html")).includes('id="notereply"'));
  assert.ok(pageText(path.join(review, "studio.html")).includes('id="wrapreply"'));
});

test("review_sync import prints a typed note with how to answer it, and not as a to-do again once it is done", { skip: skipReason }, () => {
  const dir = tmp("rsnote"), home = path.join(dir, "reels"), reel = path.join(home, "r1"), out = path.join(dir, "out");
  fs.mkdirSync(reel, { recursive: true });
  const write = (o, ...p) => fs.writeFileSync(path.join(...p), JSON.stringify(o));
  write({ name: "Test", speed: 1, colors: { main: "#112233", pop: "#aabbcc", light: "#ffffff" }, captions: { mode: "word", size: 90 } }, home, "brand.json");
  const r0 = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=90x160:r=30:d=4", "-f", "lavfi", "-i", "sine=f=220:d=4", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(reel, "raw.mp4")]); assert.equal(r0.status, 0);
  spawnSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(reel, "raw.mp4"), "-ac", "1", "-ar", "48000", path.join(reel, "voice.wav")]);
  write("one two three four five six".split(" ").map((text, i) => ({ text, start: i * 0.6, end: i * 0.6 + 0.4 })), reel, "transcript.json");
  write({ title: "T", proposedCut: [[0, 4]], accentWords: [], cards: [] }, reel, "proposal.json");
  const env = { REELS_HOME: home };
  assert.equal(py("review_sync.py", ["export", reel, path.join(reel, "proposal.json"), out], env).status, 0);
  const f = path.join(reel, "review_db", "review", "current.json"); fs.mkdirSync(path.dirname(f), { recursive: true });
  write({ notes: { preview: "take off half a second at the start\nand did we speed this clip up?" } }, f);
  let r = py("review_sync.py", ["import", reel, f], env); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /NOTE \(preview\): take off half a second at the start\nand did we speed this clip up\?/, "the note as typed, line breaks kept");
  assert.match(r.stdout, /note_replies\.py'? reply .*r1 <tab>/);
  assert.equal(py("note_replies.py", ["reply", reel, "preview", "Yes: the voice runs at 1.1x (brand.json speed). Took 0.5 s off the start.", "--done"]).status, 0);
  r = py("review_sync.py", ["import", reel, f], env); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /NOTE \(preview\) already done:/); assert.doesNotMatch(r.stdout, /^NOTE \(preview\):/m); assert.doesNotMatch(r.stdout, /Answer each open NOTE/);
  assert.equal(read(f).noteReplies.preview.done, true, "the import does not drop the answers");
});

test("caption page: Copy this caption marks the draft chosen and saves it, and caption.py says when none is chosen", { skip: skipReason }, () => {
  const html = pageText(path.join(review, "caption.html"));
  const copy = html.slice(html.indexOf('$("#copy").addEventListener'), html.indexOf('$("#use").addEventListener'));
  assert.match(copy, /D\.chosen = cur;/); assert.match(copy, /await save\(/); assert.match(copy, /caption\.txt/);
  const reel = path.join(tmp("cap"), "r1"); fs.mkdirSync(reel, { recursive: true });
  const dr = (id) => ({ id, hook: "A hook line", body: "x".repeat(300), cta: "Comment REEL.", hashtags: ["#a", "#b", "#c"] });
  const write = (o) => fs.writeFileSync(path.join(reel, "caption.json"), JSON.stringify({ platform: "instagram", ask: "none", drafts: [dr("short"), dr("medium"), dr("long")], ...o }));
  write({ chosen: null });
  let r = py("caption.py", ["status", reel]); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /No draft is chosen.*delivery goes without a caption/);
  r = py("caption.py", ["text", reel]); assert.match(r.stderr, /no draft is chosen on the Caption page yet/); assert.match(r.stdout, /A hook line/);
  r = py("caption.py", ["text", reel, "short"]); assert.equal(r.stderr, "", "asking for a draft by name is not a surprise");
  write({ chosen: "medium" });
  r = py("caption.py", ["status", reel]); assert.match(r.stdout, /chosen but caption\.txt is missing/);
  fs.writeFileSync(path.join(reel, "caption.txt"), "A hook line\n");
  r = py("caption.py", ["status", reel]); assert.match(r.stdout, /"medium" is chosen; caption\.txt is written/);
});
