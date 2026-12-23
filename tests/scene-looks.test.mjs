// Added by By Mel Ross (0.63.0). The scene look picker: every hook and layout look says which kind of scene it fits and what the
// person must supply, so an opening is offered hooks only and a look that needs pictures is labelled, never hidden.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { skill } from "./reel-helpers.mjs";

const read = (...p) => JSON.parse(fs.readFileSync(path.join(skill, ...p), "utf8"));
const menu = read("assets", "style-menu.json").looks, needs = read("assets", "look-needs.json").looks;
const placeable = Object.entries(menu).filter(([, v]) => v.group !== "Captions" && ["hook", "layout"].includes((v.recipe || {}).slot) && ["built", "partial"].includes(v.status)).map(([id]) => id);

test("look-needs.json lists every built hook and layout look, and nothing else", () => {
  assert.deepEqual(Object.keys(needs).sort(), placeable.sort());
});

test("each look names the scenes it fits, and any need is plain words with sane counts", () => {
  for (const [id, n] of Object.entries(needs)) {
    assert.ok(Array.isArray(n.scenes) && n.scenes.length && n.scenes.every((s) => ["hook", "layout", "ending"].includes(s)), `${id}: scenes`);
    if (n.needs) {
      assert.ok(typeof n.needs.text === "string" && n.needs.text.length > 6, `${id}: needs.text`);
      for (const k of ["photos", "clips"]) if (k in n.needs) assert.ok(Number.isInteger(n.needs[k]) && n.needs[k] > 0, `${id}: ${k}`);
    }
  }
});

test("an opening is offered hooks only, an ending its own looks, and a look that needs pictures says what", () => {
  const forScene = (k) => Object.entries(needs).filter(([, n]) => n.scenes.includes(k)).map(([id]) => id);
  for (const id of forScene("hook")) assert.ok((menu[id].recipe || {}).slot === "hook" || id === "L23" || id === "L22" || id === "L7", `${id} is a hook`);
  assert.ok(forScene("hook").length >= 15 && !forScene("hook").includes("L16"), "numbered steps are not an opening");
  assert.ok(forScene("ending").includes("L21") && !forScene("ending").includes("H3"));
  assert.match(needs.L2.needs.text, /photos/, "polaroids need photos");
  assert.equal(needs.L16.needs, undefined, "a list works from the scene's own words");
});

test("an alternate's page-only notes never reach the built card", () => {
  const C = createRequire(import.meta.url)(path.join(skill, "review", "core.js"));
  const g = { id: "g1", type: "title", text: "A", w0: 3, alts: [{ type: "card", title: "T", rows: ["1. a"], why: "you list three things", lookId: "L16" }] };
  const out = C.altOf(g, 0);
  assert.equal(out.type, "card");
  assert.ok(!("why" in out) && !("lookId" in out), "why and lookId stay on the page");
});

test("looks built around a real number are flagged, so the page asks for one when the scene's words have none", () => {
  for (const id of ["H2", "H6", "H14", "H16", "L8"]) assert.equal(needs[id].number, true, `${id} is built around a number`);
  assert.ok(!needs.L16.number && !needs.H3.number, "list and headline looks don't need a number");
});

test("every look in the scene picker has a thumbnail to show as its example", () => {
  for (const id of Object.keys(needs)) assert.ok(fs.existsSync(path.join(skill, "assets", "look-thumbs", id + ".jpg")), `${id} has an example picture`);
});
