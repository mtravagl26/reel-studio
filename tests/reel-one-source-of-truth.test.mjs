// Added by By Mel Ross (0.62.0). One source of truth for a reel's look and choices:
//  - a page save that is older than the file on disk is refused, and the page merges instead of overwriting;
//  - a look set by hand in edit.json, or on the Looks page, is not dropped by the next import.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { skill, tmp, run, scripts } from "./reel-helpers.mjs";

const require = createRequire(import.meta.url);
const core = require(path.join(skill, "review", "core.js"));
const shim = await import(pathToFileURL(path.join(skill, "review", "review-shim.mjs")).href);

// ------------------------------------------------------------------------------------------------ merge3
test("merge3: a setting this page did not touch takes the saved one, so a stale copy never wins", () => {
  const base = { theme: "lamplight", highlight: { text: "#E5D957" }, notes: {} };
  const mine = { ...base, notes: { g3: "bigger" } };                         // the page only added a note
  const theirs = { ...base, theme: "lamplight-bold", highlight: { text: "#F08A4B" } };   // Claude restored the look
  const r = core.merge3(base, mine, theirs);
  assert.equal(r.merged.theme, "lamplight-bold");
  assert.equal(r.merged.highlight.text, "#F08A4B");
  assert.deepEqual(r.merged.notes, { g3: "bigger" });
  assert.deepEqual(r.conflicts, []);
});

test("merge3: edits to different graphics both stay; the same setting changed on both sides keeps this page's tap and says so", () => {
  const base = { board: { g1: { scale: 1 }, g2: { scale: 1 } }, capmode: "phrase" };
  const mine = { board: { g1: { scale: 1.3 }, g2: { scale: 1 } }, capmode: "word" };
  const theirs = { board: { g1: { scale: 1 }, g2: { scale: 0.8 } }, capmode: "spoken" };
  const r = core.merge3(base, mine, theirs);
  assert.deepEqual(r.merged.board, { g1: { scale: 1.3 }, g2: { scale: 0.8 } });
  assert.equal(r.merged.capmode, "word");
  assert.deepEqual(r.conflicts, ["capmode"]);
});

test("merge3: null and missing count as the same, and the stamp never decides anything", () => {
  const r = core.merge3({ theme: null }, { theme: null, updatedAt: "a" }, { updatedAt: "b" });
  assert.equal(r.merged.theme ?? null, null);
  assert.equal("updatedAt" in r.merged, false);
});

// ------------------------------------------------------------------------------------------------ guarded save
test("putDoc: a save made from an old version is refused and the file is left alone", () => {
  const dir = tmp("putdoc"), file = path.join(dir, "review", "current.json");
  const first = shim.putDoc(file, '{"a":1}', "none");                         // the page saw no file: creates it
  assert.equal(first.status, 204);
  fs.writeFileSync(file, '{"a":2,"by":"claude"}');                            // Claude edits the file by hand
  const stale = shim.putDoc(file, '{"a":1,"page":true}', first.etag);
  assert.equal(stale.status, 409);
  assert.equal(stale.body, '{"a":2,"by":"claude"}');
  assert.equal(fs.readFileSync(file, "utf8"), '{"a":2,"by":"claude"}');
  const ok = shim.putDoc(file, '{"a":3}', stale.etag);                        // after merging, the page saves from the new version
  assert.equal(ok.status, 204);
  assert.equal(fs.readFileSync(file, "utf8"), '{"a":3}');
});

test("putDoc: a page that saw no file cannot overwrite one that appeared since; a save with no version still works", () => {
  const dir = tmp("putdoc2"), file = path.join(dir, "d.json");
  fs.writeFileSync(file, "{}");
  assert.equal(shim.putDoc(file, '{"x":1}', "none").status, 409);
  assert.equal(shim.putDoc(file, '{"x":1}', undefined).status, 204);        // claude.ai storage and older pages send no version
});

// ------------------------------------------------------------------------------------------------ the look on import
const pyc = (code) => run("python3", ["-c", `import sys; sys.path.insert(0, ${JSON.stringify(scripts)})\n${code}`]);

test("resolve_look: a hand edit stays when the page did not change that setting, and is reported when the page did", () => {
  const r = pyc(`
import json, touchups
touch = {"look": {"theme": "lamplight-bold", "caption_mode": "word"}, "base_look": {"theme": None, "caption_mode": "phrase"}}
fresh = {"caption_mode": "spoken"}                      # the page changed the caption style since the last build, not the theme
use, kept, lost = touchups.resolve_look(touch, fresh)
print(json.dumps({"use": use, "kept": len(kept), "lost": lost}))`);
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim());
  assert.deepEqual(o.use, { theme: "lamplight-bold" });
  assert.equal(o.kept, 1);
  assert.equal(o.lost.length, 1);
  assert.match(o.lost[0], /caption style/);
  assert.match(o.lost[0], /page's choice stands/);
});

test("look round trip: what the decisions produce, written back from a hand edit, produces the same look", () => {
  const r = pyc(`
import json, review_sync as rs
d = {"theme": "lamplight", "capmode": "phrase", "sfxAll": "on", "highlight": {"bg": "none", "text": "#E5D957"}}
look = rs.look_settings(d)
hand = {"theme": "lamplight-bold", "caption_mode": "word", "sfx": "none", "caption_highlight": {"bg": "none", "text": "#F08A4B"}}
d2 = rs.decisions_from_look(dict(d), hand)
print(json.dumps({"look": look, "again": rs.look_settings(d2), "theme": d2["theme"], "sfxAll": d2["sfxAll"]}))`);
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim());
  assert.equal(o.look.theme, "lamplight");
  assert.deepEqual(o.again, { theme: "lamplight-bold", caption_mode: "word", sfx: "none", caption_highlight: { bg: "none", text: "#F08A4B" } });
  assert.equal(o.sfxAll, "off");
});

test("style_picks_theme: the look picked on the Looks page is found, and nothing breaks without it", () => {
  const dir = tmp("picks");
  const r0 = pyc(`import review_sync as rs; print(rs.style_picks_theme(${JSON.stringify(dir)}))`);
  assert.equal(r0.stdout.trim(), "None");
  fs.writeFileSync(path.join(dir, "style-picks.json"), JSON.stringify({ ids: ["H20"], theme: "lamplight-bold" }));
  const r1 = pyc(`import review_sync as rs; print(rs.style_picks_theme(${JSON.stringify(dir)}))`);
  assert.equal(r1.stdout.trim(), "lamplight-bold");
});
