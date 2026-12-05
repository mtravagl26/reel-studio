// Added by By Mel Ross. The false-start finder leaves deliberate parallels alone, and "keep this repeat" is a decision that
// outlives a re-export (keepRepeats, stored with the review decisions).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { ff, py, skipReason, tmp, pageText } from "./reel-helpers.mjs";

const skill = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "3-editing", "reel-editor"), review = path.join(skill, "review");
const pyrun = (code) => { const f = path.join(tmp("fsrun"), "t.py"); fs.writeFileSync(f, code); const r = spawnSync("python3", [f, path.join(skill, "scripts")], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };

test("false starts: a rhetorical parallel is not cut, a real restart still is", { skip: skipReason }, () => {
  const o = pyrun(`
import json, sys
sys.path.insert(0, sys.argv[1])
import false_starts as F
def W(text, step=0.3, dur=0.25):
    out = []; t = 0.0
    for tok in text.split():
        out.append({"text": tok, "s": round(t, 2), "e": round(t + dur, 2)}); t += step
    return out
cases = {
  "triple": "The waiter knows the order, the waiter knows the table, the waiter knows the kitchen.",
  "and": "She tracks the order and she tracks the table and she tracks the kitchen.",
  "sentences": "The waiter knows the order. The waiter knows the table.",
  "three_sentences": "The waiter takes the order now. The waiter takes the table now. The waiter takes the bill now.",
  "restart": "The app you, the app you open is the car.",
  "retake": "A model is the engine of AI. A model is the engine behind AI.",
}
print(json.dumps({k: [[f["kind"], " ".join(ws[i]["text"] for i in f["w"])] for f in F.find(ws)] for k, ws in ((k, W(t)) for k, t in cases.items())}))
`);
  for (const k of ["triple", "and", "sentences", "three_sentences"]) assert.deepEqual(o[k], [], `${k}: a parallel with different following words is left alone`);
  assert.deepEqual(o.restart, [["restart", "The app you,"]]);
  assert.deepEqual(o.retake, [["retake", "A model is the engine of AI."]]);
});

test("keep this repeat: matched by words and time, so it survives a re-export that renumbers the words", { skip: skipReason }, () => {
  const o = pyrun(`
import json, sys
sys.path.insert(0, sys.argv[1])
import false_starts as F
keep = F.kept({"keepRepeats": [{"text": "the app you", "at": 4.0}, {"text": 5}, "junk", {"text": "x", "at": "y"}]})
print(json.dumps({"n": len(keep),
  "same": F.is_kept({"text": "The app you,", "at": 4.1}, keep),
  "later": F.is_kept({"text": "the app you", "at": 9.0}, keep),
  "other": F.is_kept({"text": "with with", "at": 4.0}, keep),
  "none": F.kept(None)}))
`);
  assert.equal(o.n, 1); assert.equal(o.same, true, "same words, a little later in the clip"); assert.equal(o.later, false); assert.equal(o.other, false); assert.deepEqual(o.none, []);
});

test("keep this repeat: ReelCore.keepRepeats follows the cut, and keeps entries it was not asked about", () => {
  const core = createRequire(import.meta.url)(path.join(review, "core.js"));
  const R = { falseStarts: [{ w: [3, 4], text: "the app you", at: 4.0 }, { w: [9], text: "with", at: 8.0 }] };
  assert.deepEqual(core.keepRepeats(R, [3, 4, 9], []), [], "everything cut: nothing kept");
  assert.deepEqual(core.keepRepeats(R, [9], []), [{ text: "the app you", at: 4.0 }], "words put back = kept");
  assert.deepEqual(core.keepRepeats(R, [3, 4, 9], [{ text: "the app you", at: 4.05 }]), [], "cut again clears the choice");
  const old = { text: "an older repeat", at: 30 };
  assert.deepEqual(core.keepRepeats(R, [3, 4, 9], [old]), [old], "a choice about a repeat this export did not find stays");
});

test("keep this repeat: both pages show the toggle and write the choice with the decisions", () => {
  for (const f of ["review.js", "studio.js"]) {
    const js = pageText(path.join(review, f));
    for (const need of ["keepRepeats", "syncKeep", '"fsl"', "Tap to keep this repeat"]) assert.ok(js.includes(need), `${f}: ${need}`);
  }
  assert.ok(pageText(path.join(skill, "scripts", "review_sync.py")).includes("keepRepeats"), "the export reads the choice");
});

test("a re-export keeps what the person chose: a repeat marked keep is listed, not cut, and not cut again by the next import", { skip: skipReason }, () => {
  const dir = tmp("fskeep"), home = path.join(dir, "reels"), reel = path.join(home, "r1"), out = path.join(dir, "out");
  fs.mkdirSync(reel, { recursive: true });
  const write = (o, ...p) => fs.writeFileSync(path.join(...p), JSON.stringify(o)), read = (...p) => JSON.parse(fs.readFileSync(path.join(...p), "utf8"));
  write({ name: "Test", speed: 1, colors: { main: "#112233", pop: "#aabbcc", light: "#ffffff" }, captions: { mode: "word", size: 90 } }, home, "brand.json");
  ff(["-f", "lavfi", "-i", "testsrc2=s=90x160:r=30:d=6", "-f", "lavfi", "-i", "sine=f=220:d=6", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(reel, "raw.mp4")]);
  ff(["-i", path.join(reel, "raw.mp4"), "-ac", "1", "-ar", "48000", path.join(reel, "voice.wav")]);
  const words = "The app you the app you open is great".split(" ");
  write(words.map((text, i) => ({ text, start: i * 0.4, end: i * 0.4 + 0.3 })), reel, "transcript.json");
  write({ title: "T", proposedCut: [[0, 6]], accentWords: [], cards: [] }, reel, "proposal.json");
  const env = { REELS_HOME: home }, exp = () => { const r = py("review_sync.py", ["export", reel, path.join(reel, "proposal.json"), out], env); assert.equal(r.status, 0, r.stdout + r.stderr); return r; };

  let r = exp(), rr = read(reel, "review_reel.json");
  assert.deepEqual(rr.proposedCut, [0, 1, 2], "first export: the dropped first try is proposed for cutting");
  assert.equal(rr.falseStarts[0].keep, false); assert.match(r.stdout, /FALSE STARTS: 1 found/);

  const decisions = path.join(reel, "review_db", "review", "current.json");   // the page's toggle wrote this
  fs.mkdirSync(path.dirname(decisions), { recursive: true });
  write({ keepRepeats: [{ text: rr.falseStarts[0].text, at: rr.falseStarts[0].at }] }, decisions);
  r = exp(); rr = read(reel, "review_reel.json");
  assert.deepEqual(rr.proposedCut, [], "second export: the choice holds, nothing is cut");
  assert.equal(rr.falseStarts.length, 1, "still listed so the page can offer the toggle"); assert.equal(rr.falseStarts[0].keep, true);
  assert.match(r.stdout, /1 more were found again but left in/);
  assert.equal(read(reel, "false_starts.json")[0].keep, true);

  // an older cut list that still has the words does not cut a repeat that is marked keep
  write({ cut: [0, 1, 2], keepRepeats: [{ text: rr.falseStarts[0].text, at: rr.falseStarts[0].at }] }, decisions);
  const imp = py("review_sync.py", ["import", reel, decisions], env); assert.equal(imp.status, 0, imp.stdout + imp.stderr);
  assert.match(imp.stdout, /KEPT REPEATS: 3 word/);
  assert.equal(read(reel, "edit.json").captions.flatMap((c) => c.words).length, 9, "all nine words stay");
});
