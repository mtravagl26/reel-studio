// Added by By Mel Ross (0.62.0). Skipping the cover is a choice that delivery, QA and the next run all respect.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { ff, haveFfmpeg, py, run, scripts, skipReason, tmp } from "./reel-helpers.mjs";

const mkReel = () => {
  const reel = tmp("cover-skip"), home = tmp("cover-home");
  fs.writeFileSync(path.join(home, "brand.json"), JSON.stringify({ deliver_dir: path.join(home, "out"), deliver_ask: false, colors: {} }));
  const video = path.join(reel, "final.mp4");
  ff(["-y", "-f", "lavfi", "-i", "color=c=gray:s=1080x1920:d=1:r=10", "-f", "lavfi", "-i", "sine=d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", video]);
  return { reel, home, video };
};
const deliver = (r, args = []) => run("bash", [path.join(scripts, "deliver.sh"), r.video, "Test reel", ...args], { REELS_HOME: r.home });

test("deliver.sh stops without a cover and says how to skip it", { skip: skipReason }, () => {
  const r = mkReel(), d = deliver(r);
  assert.notEqual(d.status, 0);
  assert.match(d.stderr, /cover\.py <reel> skip/);
});

test("cover.py skip: delivery goes ahead without a cover and writes only the video and the phone copy", { skip: skipReason }, () => {
  const r = mkReel();
  const s = py("cover.py", [r.reel, "skip"], { REELS_HOME: r.home });
  assert.equal(s.status, 0, s.stderr);
  assert.ok(fs.existsSync(path.join(r.reel, "cover-skipped.txt")));
  const d = deliver(r);
  assert.equal(d.status, 0, d.stderr);
  const out = fs.readdirSync(path.join(r.home, "out")).sort();
  assert.deepEqual(out, ["Test reel (phone).mp4", "Test reel.mp4"]);
  py("cover.py", [r.reel, "unskip"], { REELS_HOME: r.home });
  assert.equal(deliver(r).status, 1, "unskipped: a cover is wanted again");
});

test("deliver.sh --no-cover works for one delivery without recording a skip", { skip: skipReason }, () => {
  const r = mkReel(), d = deliver(r, ["--no-cover"]);
  assert.equal(d.status, 0, d.stderr);
  assert.ok(!fs.existsSync(path.join(r.reel, "cover-skipped.txt")));
  assert.ok(!fs.readdirSync(path.join(r.home, "out")).some((f) => /cover/.test(f)));
});

test("a delivery with caption drafts but no chosen caption says so", { skip: skipReason }, () => {
  const r = mkReel();
  fs.writeFileSync(path.join(r.reel, "caption.json"), JSON.stringify({ drafts: [] }));
  const d = deliver(r, ["--no-cover"]);
  assert.match(d.stderr, /no caption chosen/);
});

test("qa.py: a skipped cover is reported as skipped and is not listed as unchecked", { skip: skipReason || !haveFfmpeg }, () => {
  const r = mkReel();
  py("cover.py", [r.reel, "skip"], { REELS_HOME: r.home });
  fs.copyFileSync(r.video, path.join(r.reel, "master.mp4"));
  const q = py("qa.py", [r.reel, r.video], { REELS_HOME: r.home });
  assert.match(q.stdout, /cover\s+skipped by their choice/);
  assert.ok(!/the cover: eyes open/.test(q.stdout));
});
