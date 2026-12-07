// Added by By Mel Ross (0.39.0). The new Edit page (/studio) in a real browser: 4 tabs, the preview, Trim end to end
// (cut a word, Undo, Redo, highlight a caption word, fix a caption's wording, merge), saved to the same decisions the
// review page uses, kept across a reload, and Build my reel from Wrap up.
// Run: CHROME=/path/to/chrome node tests/test_studio_ui.mjs   (skips without Chrome)
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import http from "node:http";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), SKILL = join(ROOT, "skills/3-editing/reel-editor");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (!existsSync(CHROME)) { console.log("SKIP: Google Chrome not found (set CHROME=/path/to/chrome)"); process.exit(0); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (...p) => JSON.parse(readFileSync(join(...p), "utf8"));

const tmp = mkdtempSync(join(tmpdir(), "studio-ui-")), home = join(tmp, "reels"), reel = join(home, "r1");
mkdirSync(join(reel, "review_db", "reel"), { recursive: true });
writeFileSync(join(home, "brand.json"), JSON.stringify({ name: "Test", speed: 1, colors: { main: "#112233", pop: "#aabbcc", light: "#ffffff" }, captions: { size: 90 } }));
const ff = (a) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a]);
ff(["-f", "lavfi", "-i", "testsrc2=s=180x320:r=30:d=10", "-f", "lavfi", "-i", "sine=f=220:d=10", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-movflags", "+faststart", join(reel, "raw.mp4")]);
ff(["-i", join(reel, "raw.mp4"), "-ac", "1", "-ar", "48000", join(reel, "voice.wav")]);
const NAMES = ["alpha", "beta", "gamma.", "delta", "epsilon", "zeta."];
writeFileSync(join(reel, "transcript.json"), JSON.stringify(NAMES.map((text, i) => ({ text, start: i * 1.5 + 0.2, end: i * 1.5 + 0.6 }))));
writeFileSync(join(reel, "proposal.json"), JSON.stringify({ title: "Studio test reel", proposedCut: [[0, 10]], accentWords: [], cards: [{ id: "g1", type: "tag", kind: "Pill", what: "Pill: hello", text: "hello", anchor: "gamma", after: 0, place: [240, 130, 600, 110] }] }));
// 0.59.0: a stand-in for the optional Unmess Posts app, so the Finish tab shows "Make a carousel"
const posts = await new Promise((ok) => { const s = http.createServer((q, r) => { r.writeHead(200, { "Content-Type": "application/json" }); r.end(JSON.stringify({ app: "unmess-posts", ok: true })); }).listen(0, "127.0.0.1", () => ok(s)); });
const postsUrl = `http://127.0.0.1:${posts.address().port}`;
const env = { ...process.env, REELS_HOME: home, UNMESS_POSTS_URL: postsUrl };
const py = (...a) => execFileSync("python3", [join(SKILL, "scripts/review_sync.py"), ...a], { env, encoding: "utf8" });
py("export", reel, join(reel, "proposal.json"), join(tmp, "out"));
const data = read(tmp, "out", "reel.json"); data.srcUrl = "/files/raw.mp4";
writeFileSync(join(reel, "review_db", "reel", "current.json"), JSON.stringify(data));
writeFileSync(join(reel, "review_reel.json"), JSON.stringify(data));

const port = await new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); }), base = `http://127.0.0.1:${port}`;
const server = spawn("node", [join(SKILL, "review/studio-server.mjs"), reel, "--port", String(port)], { env, stdio: "ignore" });
const profile = join(tmp, "chrome");
const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--window-size=1200,900", "about:blank"], { stdio: "ignore" });
let ws, id = 0; const pending = new Map();
const cdp = (method, params = {}) => new Promise((ok, fail) => { const i = ++id; pending.set(i, { ok, fail }); ws.send(JSON.stringify({ id: i, method, params })); });
async function js(expr) { const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
async function until(expr, what, ms = 15000) { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { try { if (await js(expr)) return; } catch {} } throw new Error("timed out waiting for " + what); }
async function open(p) { await cdp("Page.navigate", { url: base + p }); await sleep(300); await until(`document.readyState === "complete"`, "page load"); }
const click = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error("no element: " + ${JSON.stringify(sel)}); e.click(); return true; })()`);
const tap = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error("no element: " + ${JSON.stringify(sel)}); const o = { bubbles: true, clientX: 1, clientY: 1 }; e.dispatchEvent(new PointerEvent("pointerdown", o)); window.dispatchEvent(new PointerEvent("pointerup", o)); return true; })()`);
const saved = () => read(reel, "review_db", "review", "current.json");
const waitSaved = async (test, what) => { for (let i = 0; i < 60; i++) { try { if (test(saved())) return; } catch {} await sleep(100); } throw new Error("not saved: " + what); };

try {
  let devtools = null;
  for (let i = 0; i < 100 && !devtools; i++, await sleep(100)) { try { devtools = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch {} }
  if (!devtools) throw new Error("Chrome didn't open its control port");
  const targets = await (await fetch(`http://127.0.0.1:${devtools}/json/list`)).json();
  ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.fail(new Error(m.error.message)) : p.ok(m.result); } });
  await cdp("Page.enable");
  let up = false; for (let i = 0; i < 50 && !up; i++, await sleep(100)) { try { up = (await fetch(base + "/api/stage")).ok; } catch {} }
  if (!up) throw new Error("the studio server didn't start");

  await open("/studio");
  await until(`document.querySelectorAll("#tx .w").length === 6 && document.querySelectorAll("#caps .caprow").length > 0`, "the words and captions");
  assert.deepEqual(await js(`[...document.querySelectorAll(".tab")].map((b) => b.firstChild.textContent)`), ["1 Cut", "2 Scenes", "3 Sound", "4 Finish"]);
  assert.match(await js(`document.querySelector("#reelname").textContent`), /Studio test reel/);
  assert.match(await js(`getComputedStyle(document.querySelector("h2")).fontFamily`), /Instrument Serif/);
  assert.equal(await js(`document.querySelector("#player").getBoundingClientRect().left < document.querySelector("#tx").getBoundingClientRect().left`), true, "the preview sits left of the words");
  assert.equal(await js(`document.querySelectorAll(".tally").length`), 0, "no summary line");
  assert.deepEqual(await js(`[...new Set([".pz", ".cw .x", ".tools button", ".steps .step", "section[data-p]", ".b", "#tx .w"].map((q) => getComputedStyle(document.querySelector(q)).borderTopLeftRadius))]`), ["4px"], "every box has the same corner");
  assert.equal(await js(`document.fonts.check('16px "Libre Franklin"') && document.fonts.check('26px "Instrument Serif"')`), true, "both fonts load from this computer");
  assert.equal(await js(`performance.getEntriesByType("resource").every((r) => new URL(r.name).host === location.host)`), true, "no outside requests");

  // Trim: cut a word, the reel gets shorter, it saves; Undo and Redo
  await tap('#tx .w[data-i="1"]');
  await until(`document.querySelector('#tx .w[data-i="1"]').classList.contains("cut")`, "beta struck out");
  await waitSaved((d) => JSON.stringify(d.cut) === "[1]", "the cut");
  await until(`/^Saved \\d/.test(document.querySelector("#savedat").textContent)`, "the saved time");
  await click("#undo"); await waitSaved((d) => !(d.cut || []).length, "Undo");
  await click("#redo"); await waitSaved((d) => JSON.stringify(d.cut) === "[1]", "Redo");
  assert.notEqual(await js(`document.querySelector("#clock").textContent`), "0:00 / 0:00");

  // captions: highlight a word, fix the wording, merge two lines
  await click("#caps .caprow .x");
  await waitSaved((d) => (d.captions || []).some((c) => (c.acc || []).length), "the highlighted word");
  const rows = await js(`document.querySelectorAll("#caps .caprow").length`);
  await click('#caps .caprow [data-tool="merge"]');
  await until(`document.querySelectorAll("#caps .caprow").length === ${rows - 1}`, "two captions merged");
  await click('#caps .caprow [data-tool="edit"]');
  await js(`(() => { const i = document.querySelector("#caps .caprow input"); i.value = "all fixed up"; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); })()`);
  await waitSaved((d) => (d.captions || [])[0]?.text === "all fixed up", "the new wording");

  // the preview draws the caption on the rough cut
  await js(`(() => { const s = document.querySelector("#scrub"); s.value = 0.5; s.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await until(`/all|fixed/i.test(document.querySelector("#ov .capov")?.textContent || "")`, "the caption on the preview");
  assert.match(await js(`document.querySelector("#pnote").textContent`), /Rough preview/);

  // the preview stays on screen while the words scroll, and the whole of it fits (play button included)
  await js(`(() => { const c = document.querySelector("#caps"); for (let i = 0; i < 40; i++) c.appendChild(Object.assign(document.createElement("div"), { className: "caprow", textContent: "filler row", style: "height:44px" })); window.scrollTo(0, 900); })()`);
  await sleep(200);
  const pin = await js(`(() => { const r = document.querySelector(".side").getBoundingClientRect(); return { y: window.scrollY, top: r.top, bottom: r.bottom, h: innerHeight }; })()`);
  assert.ok(pin.y > 500 && pin.top >= 0 && pin.top < 30 && pin.bottom <= pin.h, "the preview is pinned and fully on screen: " + JSON.stringify(pin));
  await js(`window.scrollTo(0, 0)`);

  // a reload keeps the cut and the Undo history
  await open("/studio");
  await until(`document.querySelector('#tx .w[data-i="1"]')?.classList.contains("cut") && !document.querySelector("#undo").disabled`, "the cut and Undo after a reload");

  // the tabs: Next buttons walk Trim to Wrap up; Audio says where things live for now
  await click('[data-p="trim"] [data-next]');
  await until(`document.querySelector('.tab[data-tab="style"]').getAttribute("aria-selected") === "true" && !document.querySelector('[data-p="style"]').hidden`, "the Style tab");
  // Style: a look, the caption style, and the graphics on the reel's line all save to the same choices
  assert.ok((await js(`document.querySelectorAll(".lookcard").length`)) >= 6, "My brand plus the 5 built-in looks");
  await click('.lookcard[data-look="bold"]'); await waitSaved((d) => d.theme === "bold", "the look");
  assert.equal(await js(`document.querySelector('.lookcard[data-look="bold"]').getAttribute("aria-checked")`), "true");
  await click('#capmodes [data-capmode="spoken"]'); await waitSaved((d) => d.capmode === "spoken", "how the words light up");
  await click('#caplay [data-lay="captions-high"]'); await waitSaved((d) => d.layout === "captions-high", "where captions sit");
  // 0.46.1: under Bold the Captions box shows the look's tiles as ticked; unticking is a choice, and a look picked after it
  // doesn't change it
  assert.deepEqual(await js(`[document.querySelector("#hlon").checked, document.querySelector("#cbon").checked]`), [true, true], "Bold's caption tiles show as ticked boxes");
  await click("#cbon"); await waitSaved((d) => d.highlight && d.highlight.box === "none", "no box behind the words");
  await click("#hlon"); await waitSaved((d) => d.highlight.bg === "none", "no box behind the highlighted word");
  const mine = JSON.stringify(saved().highlight);
  await click('.lookcard[data-look="editorial"]'); await waitSaved((d) => d.theme === "editorial", "another look");
  assert.equal(JSON.stringify(saved().highlight), mine, "the caption choices are untouched by the look picked above");
  assert.equal(saved().capmode, "spoken"); assert.match(await js(`document.querySelector("#capnote").textContent`), /They stay as you set them/);
  await click('.lookcard[data-look="bold"]'); await waitSaved((d) => d.theme === "bold", "back to Bold");
  await js(`document.querySelector("#finetime").open = true`); await until(`document.querySelectorAll("#tl .tlb").length === 1 && document.querySelector("#tl").getBoundingClientRect().width > 100`, "the fine-timing line, opened");
  assert.equal(await js(`document.querySelectorAll("#tl .tlb").length`), 1, "the fixture's 1 graphic is on the line");
  await click("#tl .tlb"); await until(`!!document.querySelector('#gdetail .gd [data-state="d"]')`, "the graphic's card");
  assert.equal(await js(`document.querySelector("#tl .tlb").getAttribute("aria-pressed")`), "true");
  { // 0.61.1: tapping a scene plays that scene and nothing more, then the player is back on it
  const scn = `#scenes .scn[data-scene="g1"]`, at = () => js(`+document.querySelector("#scrub").value`);
  // counted from the video's own "play" events, so a scene that is over in a moment still counts
  await js(`window.__plays = 0; document.querySelector("#v").addEventListener("play", () => window.__plays++); 1`);
  await click(scn); await until(`window.__plays >= 1`, "a tapped scene plays");
  // 0.61.2: "Play on from here" plays past the end of the scene, for the whole reel
  assert.deepEqual(await js(`[document.querySelector("#playon").hidden, document.querySelector("#playon").disabled]`), [false, false], "Play on from here shows on the Scenes tab");
  await click(scn); await until(`document.querySelector("#v").paused`, "a 2nd tap stops it"); const pose = await at();
  const before = await js(`window.__plays`);
  await click(scn); await until(`window.__plays > ${before}`, "it plays again");
  await until(`document.querySelector("#v").paused`, "it stops by itself at the end of the scene", 12000);
  assert.equal(await at(), pose, "and the player is back on the scene, not further down the reel");
  assert.equal(await js(`document.querySelector(${JSON.stringify(scn)}).getAttribute("aria-pressed")`), "true", "the scene is still the one selected");
  }
  await js(`(() => { const i = document.querySelector('#gdetail [data-wf="text"]'); i.value = "hi there"; i.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  await waitSaved((d) => d.board?.g1?.set?.text === "hi there", "the graphic's new words");
  await click('#gdetail [data-state="c"]'); await until(`!!document.querySelector("#gnote")`, "the what-should-change box");
  await click('#gdetail [data-state="k"]'); await waitSaved((d) => d.board?.g1?.state === "k", "back to Keep");
  // drag the block on the line to move it in time, its edge to change how long it stays, and its outline on the video to move it
  const drag = (sel, dx, dy) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error("no element: " + ${JSON.stringify(sel)}); const r = e.getBoundingClientRect(), x = r.left + Math.min(8, r.width / 2), y = r.top + r.height / 2, o = (X, Y) => ({ bubbles: true, clientX: X, clientY: Y, pointerId: 1, button: 0 });
    e.dispatchEvent(new PointerEvent("pointerdown", o(x, y))); e.dispatchEvent(new PointerEvent("pointermove", o(x + ${dx} / 2, y + ${dy} / 2))); e.dispatchEvent(new PointerEvent("pointermove", o(x + ${dx}, y + ${dy}))); e.dispatchEvent(new PointerEvent("pointerup", o(x + ${dx}, y + ${dy}))); return true; })()`);
  const start0 = await js(`parseFloat(document.querySelector("#tl .tlb").style.left)`);
  await drag("#tl .tlb", 90, 0); await waitSaved((d) => typeof d.board?.g1?.shift === "number" && d.board.g1.shift > 0.2, "the graphic moved later in time");
  assert.ok((await js(`parseFloat(document.querySelector("#tl .tlb").style.left)`)) > start0, "the block sits further right");
  await drag("#tl .tlb .grip", 60, 0); await waitSaved((d) => typeof d.board?.g1?.len === "number", "how long it stays");
  await until(`!document.querySelector("#gsel").hidden && document.querySelector("#gsel").dataset.can === "text"`, "the outline on the video");
  await drag("#gsel", 0, 60); await waitSaved((d) => typeof d.board?.g1?.xy?.y === "number" && typeof d.board.g1.xy.x === "number", "its new place on the video");
  // 0.45.2: "Where on screen" moves the dashed outline to that spot, and takes over from a drag
  await js(`(() => { const s = document.querySelector('#gdetail [data-place="where"]'); s.value = "top-right"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  await waitSaved((d) => d.board?.g1?.where === "top-right" && !d.board.g1.xy, "the spot picked, with the drag cleared");
  await until(`!document.querySelector("#gsel").hidden && document.querySelector("#gsel").style.left !== "__never__" && parseFloat(document.querySelector("#gsel").style.left) > 30 && parseFloat(document.querySelector("#gsel").style.top) < 15`, "the outline at the top right");
  await js(`(() => { const s = document.querySelector('#gdetail [data-place="where"]'); s.value = ""; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  await waitSaved((d) => !d.board?.g1?.where, "the spot cleared");
  await drag("#gsel", 0, 60); await waitSaved((d) => typeof d.board?.g1?.xy?.y === "number", "dragged again for the checks below");
  // 0.61.2: zoom is a slider, 1x (the whole reel) to 6x
  const zoomTo = (v) => js(`(() => { const r = document.querySelector("#tlzoom input[type=range]"); r.value = "${v}"; r.dispatchEvent(new Event("input", { bubbles: true })); return [document.querySelector("#tl").style.width, document.querySelector("#tlzout").textContent, document.querySelectorAll("#tlzoom [data-zoom]").length]; })()`);
  assert.deepEqual(await zoomTo(6), ["600%", "6x closer", 0]); assert.deepEqual(await zoomTo(2.5), ["250%", "2.5x closer", 0]); assert.deepEqual(await zoomTo(1), ["100%", "Whole reel", 0]);
  assert.equal(await js(`!!document.querySelector("#gdetail [data-back]")`), true, "a way back to its planned time and place");
  // 0.46.2: bigger or smaller, on the card; the outline follows, and "As planned" puts it back
  const w0 = await js(`parseFloat(document.querySelector("#gsel").style.width)`);
  // 0.61.1: size is a slider from 75% to 200%; the label follows the thumb and letting go saves it
  assert.deepEqual(await js(`(() => { const r = document.querySelector('#gdetail input[type=range][data-size="g1"]'); return [r.min, r.max, r.value, document.querySelectorAll('#gdetail [data-size="Bigger"], #gdetail [data-size="Smaller"]').length]; })()`), ["75", "200", "100", 0]);
  const slide = (v) => js(`(() => { const r = document.querySelector('#gdetail input[type=range][data-size="g1"]'); r.value = ${v}; r.dispatchEvent(new Event("input", { bubbles: true })); const t = r.closest("label").querySelector("b").textContent; r.dispatchEvent(new Event("change", { bubbles: true })); return t; })()`);
  assert.equal(await slide(200), "Size 200%"); await waitSaved((d) => d.board?.g1?.scale === 2, "200%, the top of the slider");
  await until(`parseFloat(document.querySelector("#gsel").style.width) > ${w0} + 0.5`, "the outline grown");
  assert.equal(await slide(75), "Size 75%"); await waitSaved((d) => d.board?.g1?.scale === 0.75, "75%, the bottom");
  await click('#gdetail [data-size100="g1"]'); await waitSaved((d) => d.board?.g1 && !("scale" in d.board.g1), "the planned size again");
  assert.equal(await js(`document.querySelector("#csize").min`), "36", "captions go smaller than 60 now");
  assert.equal(await js(`document.querySelector("#csize").getAttribute("aria-label")`), "Caption size");
  // GIPHY search lives on a graphic's card now: off until a key is saved, with the warning shown first
  await click('#gdetail [data-state="c"]'); await until(`!!document.querySelector("#gdetail [data-giphy]")`, "the GIPHY button on the card");
  assert.equal(await js(`document.querySelector("#gdetail [data-giphy]").textContent`), "Search online");
  await click("#gdetail [data-giphy]");
  await until(`/Off until you turn it on\..*GIPHY's rules say apps should not store copies/s.test(document.querySelector("#gdetail .giphy")?.textContent || "")`, "the GIPHY warning before any key");
  assert.match(await js(`document.querySelector("#gdetail .giphy-mark").textContent`), /Powered By\s+GIPHY/);
  await click('#gdetail [data-state="k"]');
  assert.equal(await js(`getComputedStyle(document.querySelector("#looks")).display`), "none", "0.51.0: the old look grid is really hidden (in 0.50.0 its own styling kept it on screen)");
  assert.ok(await js(`document.querySelector("#reelonly").getBoundingClientRect().top < document.querySelector("#scenes").getBoundingClientRect().top`), "captions and colors for this reel come first, so captions are set before the scenes");
  // 0.51.0: the Scenes strip. A "Just you" scene offers 3 ways to add; words build from the button, a description goes to Claude
  await until(`document.querySelectorAll("#scenes .scn").length >= 2 && !!document.querySelector('#scenes .scn[data-scene^="you@"]')`, "the scene strip, with a Just you scene");
  assert.equal(await js(`!!document.querySelector("#lookbook") || !!document.querySelector("#addform") || !!document.querySelector("#addg")`), false, "no catalog and no old add form on this tab");
  await click('#scenes .scn[data-scene^="you@"]');
  await until(`document.querySelectorAll("#gdetail .three button").length === 3`, "the 3 ways to add");
  assert.deepEqual(await js(`[...document.querySelectorAll("#gdetail .three .who")].map((x) => x.textContent)`), ["Builds from the button", "Builds from the button", "Needs Claude"]);
  // 0.52.0 (L28): a picture can go in a corner or fill the frame
  await click('#gdetail [data-add="picture"]'); assert.deepEqual(await js(`[...document.querySelectorAll("#gdetail [data-fit]")].map((b) => b.querySelector("b").textContent + ":" + b.getAttribute("aria-pressed"))`), ["Small, with me on screen:true", "Full screen:false"]);
  assert.equal(await js(`document.querySelectorAll("#gdetail .fit .fr canvas").length`), 2, "each choice is a small picture of the frame");
  await click('#gdetail [data-fit="full"]'); assert.equal(await js(`document.querySelector('#gdetail [data-fit="full"]').getAttribute("aria-pressed")`), "true"); await click('#gdetail [data-fit=""]');
  // 0.61.4: the "Just you" tile says "+ Add here", and the new scene starts on the word that is tapped
  assert.match(await js(`document.querySelector('#scenes .scn[data-scene^="you@"] em').textContent`), /^\+ Add here$/);
  assert.match(await js(`document.querySelector("#scenes").previousElementSibling.textContent`), /Tap a \+ to add a scene there\.$/);
  const pickWord = await js(`(() => { const b = [...document.querySelectorAll("#addwords .wd")]; if (b.length < 2) return null; b[1].click(); return +b[1].dataset.aw; })()`);
  if (pickWord != null) assert.equal(await js(`document.querySelector('#addwords .wd[aria-pressed="true"]').dataset.aw`), String(pickWord), "the tapped word is the start");
  await click('#gdetail [data-add="words"]');
  await js(`(() => { document.querySelector("#addtext").value = "three steps\\nplan\\nfilm\\npost"; document.querySelector('#gdetail [data-shape="list"]').click(); document.querySelector("#gdetail [data-addgo]").click(); })()`);
  await waitSaved((d) => (d.wanted || []).length === 1 && d.wanted[0].self === "words" && d.wanted[0].shape === "list" && Number.isInteger(d.wanted[0].word) && (pickWord == null || d.wanted[0].word === pickWord), "the list added, anchored to the word that was tapped");
  const mineId = await js(`(async () => (await (await window.claude.use("db")).doc("review/current").get()).data().wanted[0].id)()`);
  await until(`!!document.querySelector('#scenes .scn[data-scene="${mineId}"]') && /List/.test(document.querySelector('#scenes .scn[data-scene="${mineId}"] em').textContent)`, "the new list is a scene of its own");
  await until(`document.querySelector("#gdetail .gd")?.dataset.g === "${mineId}" && !!document.querySelector("#gdetail [data-takeout]")`, "its card, with a way to take it out");
  assert.equal(await js(`document.querySelectorAll("#gdetail [data-state]").length`), 0, "0.52.0: no Keep, Change, Remove on something they added themselves");
  await click('#scenes .scn[data-scene^="you@"]'); await click('#gdetail [data-add="claude"]');
  await js(`(() => { document.querySelector("#addask").value = "the 3 steps"; document.querySelector("#gdetail [data-addgo]").click(); })()`);
  await waitSaved((d) => (d.wanted || []).length === 2 && d.wanted.some((w) => !w.self && w.note === "the 3 steps"), "the graphic asked of Claude");
  await js(`document.querySelector("#finetime").open = true`);
  await until(`document.querySelectorAll("#tl .tlb.w").length === 1`, "the asked-for graphic on the line, dashed");
  // captions for 1 scene: Top moves that scene's caption lines only
  await click('#scenes .scn[data-scene="g1"]'); await until(`!!document.querySelector('#gdetail [data-cappos="top"]')`, "the caption choice on a scene");
  await click('#gdetail [data-cappos="top"]'); await waitSaved((d) => Array.isArray(d.captions) && d.captions.some((c) => c.pos === "top") && !d.captions.every((c) => c.pos === "top"), "captions moved for that scene only");
  await click('#gdetail [data-cappos=""]'); await waitSaved((d) => !d.captions.some((c) => c.pos), "captions back where the style puts them");
  await click('#amount [data-amt="few"]'); await waitSaved((d) => d.amount === "few", "how many graphics");
  await click("#undo"); await waitSaved((d) => d.amount == null, "Undo on the Style tab");
  await click('[data-p="style"] [data-next]');
  // Audio: all effects off and on, 1 sound switched off, 1 swapped for another from the library
  await until(`document.querySelectorAll("#cues .cue").length === 1 && !!document.querySelector("#cues .cue select")`, "the graphic's sound with its swap list");
  await click('#sfxall [data-sfx="off"]'); await waitSaved((d) => d.sfxAll === "off", "sound effects off");
  assert.equal(await js(`document.querySelectorAll("#cues .cue").length`), 0, "no list while they are off");
  await click('#sfxall [data-sfx="on"]'); await waitSaved((d) => d.sfxAll == null, "sound effects back on (the default, so nothing is stored)");
  await click("#cues .cue [data-toggle]"); await waitSaved((d) => d.sfxOff?.g1 === true, "1 sound switched off");
  await click("#cues .cue [data-toggle]"); await waitSaved((d) => !d.sfxOff?.g1, "and back on");
  await js(`(() => { const s = document.querySelector("#cues .cue select"); s.value = "ding"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  await waitSaved((d) => d.sfxPick?.g1 === "ding", "the swapped sound");
  assert.match(await js(`document.querySelector("#cues .cue .cname").textContent`), /^ding/);
  assert.match(await js(`document.querySelector("#musicbox").textContent`), /Music opens after your first build or live preview/);
  await click('[data-p="audio"] [data-next]');
  // Wrap up: what needs Claude is said before the build, and a typed note is saved
  // 0.61.2: 2 choices, each with its own button; Copy "build preview" is the filled one and the build button sits in the 2nd
  assert.match(await js(`document.querySelector("#needs").textContent`), /of your changes needs? Claude\. Pick 1\..*Make (it|all \d+), then build.*build preview.*Build now, without (it|the \d+).*stays? saved for later.*1 graphic you added/s);
  assert.deepEqual(await js(`[document.querySelectorAll("#needs .choice").length, document.querySelector("#copybp").classList.contains("ink"), !!document.querySelector("#choice2 #build"), document.querySelector("#build").classList.contains("pri"), document.querySelector("#needs details").open]`), [2, true, true, false, false]);
  await js(`(() => { const n = document.querySelector("#wrapnote"); n.value = "take off the last half second"; n.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await waitSaved((d) => d.notes?.preview === "take off the last half second", "the note for Claude");
  await until(`/1 typed note/.test(document.querySelector("#needs").textContent)`, "the note counted in the list");
  assert.match(await js(`document.querySelector("#versions").textContent`), /Each build is kept/);
  // 0.46.2: Hide is there before any build too
  assert.equal(await js(`document.querySelector("#wraptoggle").hidden`), false);
  await click("#wraptoggle"); assert.equal(await js(`document.querySelector("#wrapbody").hidden`), true); assert.match(await js(`document.querySelector("#wrapsum").textContent`), /Tap Show to build your reel/);
  await click("#wraptoggle"); assert.equal(await js(`document.querySelector("#wrapbody").hidden`), false);
  assert.match(await js(`document.querySelector("#receipt").textContent`), /fills in after your first build/);
  await js(`(() => { document.querySelector("#revtext").value = "make this bigger"; document.querySelector("#revadd").click(); })()`);
  await waitSaved((d) => (d.revisions || []).length === 1 && d.revisions[0].text === "make this bigger" && d.revisions[0].rough === true, "a note at a moment");
  await js(`(() => { const n = document.querySelector("#brandreq"); n.value = "use my new colors"; n.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await waitSaved((d) => d.brandRequest === "use my new colors", "the brand note");
  assert.equal(await js(`document.querySelector('.steps [aria-current="step"]').textContent`), "1 Edit");
  await until(`!document.querySelector('[data-p="wrap"]').hidden`, "the Wrap up tab");
  await until(`!document.querySelector("#tocarousel").hidden`, "Make a carousel, with Unmess Posts running");
  assert.equal(await js(`document.querySelector("#tocarousel").href`), `${postsUrl}/?reel=${encodeURIComponent(reel)}`);
  assert.equal(await js(`document.querySelector("#tocarousel").target`), "_blank");
  assert.notEqual(await js(`getComputedStyle(document.querySelector("#tocarousel")).display`), "none", "really on screen");
  assert.match(await js(`document.querySelector("#build").textContent`), /^Build without (it|them)$/);
  assert.equal(await js(`document.querySelector("#buildmsg").textContent`), "Not built yet.");

  // an editor started before this page existed answers 404: the page says to restart it, and hides the button
  await js(`(() => { window.realFetch = window.fetch; window.fetch = (u, o) => String(u).includes("/api/quick-preview") ? Promise.resolve(new Response("Not found", { status: 404 })) : window.realFetch(u, o); })()`);
  await click("#quickbtn");
  await until(`/needs a restart/.test(document.querySelector("#pnote").textContent) && document.querySelector("#quickbtn").hidden`, "the restart message");
  await js(`window.fetch = window.realFetch`); await cdp("Page.reload"); await sleep(400); await until(`document.querySelectorAll("#tx .w").length === 6 && /Rough preview/.test(document.querySelector("#pnote").textContent)`, "the page again");
  // the live preview: one press cuts the video and lays the reel's own page over it, with no render
  assert.equal(await js(`document.querySelector("#quickbtn").hidden`), false, "the button shows on the rough preview");
  await click("#quickbtn");
  try { await until(`document.querySelector("#live").style.display !== "none" && /Live preview/.test(document.querySelector("#pnote").textContent)`, "the live preview", 120000); }
  catch (e) { console.log("DEBUG", await js(`document.querySelector("#pnote").textContent`), JSON.stringify(await (await fetch(base + "/api/quick-preview")).json())); throw e; }
  assert.match(await js(`document.querySelector("#v").getAttribute("src")`), /^\/files\/master\.mp4/);
  await until(`(() => { try { return document.querySelector("#live").contentWindow.reelLive.ready(); } catch { return false; } })()`, "the reel's page inside the preview", 20000);
  assert.equal(await js(`document.querySelector("#quickbtn").hidden`), true);
  assert.equal(JSON.parse(readFileSync(join(reel, "edit.json"), "utf8")).cards.find((c) => c.id === "g1").sfx.name, "ding", "the swapped sound is in the reel's plan");
  { const d = saved().board.g1, c = JSON.parse(readFileSync(join(reel, "edit.json"), "utf8")).cards.find((x) => x.id === "g1");
    assert.equal(c.y, d.xy.y, "the dragged height is in the reel's plan"); assert.ok(Math.abs(c.end - c.start - d.len) < 0.05, "and so is how long it stays: " + JSON.stringify([c.start, c.end, d.len])); }
  if (process.env.REEL_SHOT_LIVE) { await js(`(() => { const s = document.querySelector("#scrub"); s.value = 1.0; s.dispatchEvent(new Event("input", { bubbles: true })); })()`); await sleep(1500);
    writeFileSync(process.env.REEL_SHOT_LIVE, Buffer.from((await cdp("Page.captureScreenshot", { format: "png" })).data, "base64")); }
  // a caption fix redraws it by itself (same cuts, so no button and no build)
  await click('[data-tab="trim"]');
  await click('#caps .caprow [data-tool="edit"]');
  await js(`(() => { const i = document.querySelector("#caps .caprow input"); i.value = "fixed again"; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); })()`);
  await until(`/Rough preview|Updating|Drawing/.test(document.querySelector("#pnote").textContent)`, "the preview dropping to rough while it redraws", 8000);
  await until(`/Live preview/.test(document.querySelector("#pnote").textContent)`, "the live preview coming back by itself", 60000);
  assert.match(readFileSync(join(reel, "edit.json"), "utf8"), /"again"/i, "the new wording reached the reel's plan");
  // a new cut drops to the rough preview at once and offers the button again
  await tap('#tx .w[data-i="4"]');
  await until(`/Rough preview/.test(document.querySelector("#pnote").textContent) && document.querySelector("#live").style.display === "none"`, "rough after a new cut", 8000);
  await sleep(2500);
  await until(`!document.querySelector("#quickbtn").hidden && document.querySelector("#v").getAttribute("src").startsWith("/files/raw")`, "the button back, on the raw clip", 15000);

  // the current Edit page sees the same choices
  await open("/review");
  await until(`document.querySelector('#tx .w[data-i="1"]')?.classList.contains("cut")`, "the same cut on the current Edit page");

  // 0.40.2 on the current Edit page: tapping the picture plays and pauses the rough cut on the Graphics and Captions tabs,
  // a graphic's picture plays from just before it, and the Preview tab keeps the rough cut until something is built
  for (const t of ["graphics", "captions"]) {
    await click(`.tab[data-tab="${t}"]`);
    await click("#player"); await until(`document.querySelector("#rough").textContent === "Pause"`, `the picture starting the rough cut on ${t}`);
    await click("#player"); await until(`document.querySelector("#rough").textContent === "Play rough cut"`, `the picture pausing it on ${t}`);
  }
  await click('.tab[data-tab="graphics"]');
  await click(".card .thumb[role=button]"); await until(`document.querySelector("#rough").textContent === "Pause"`, "a graphic's picture playing the rough cut");
  await click("#rough");
  await click('.tab[data-tab="preview"]');
  assert.equal(await js(`document.querySelector("#rough").hidden`), false, "the Preview tab keeps the rough cut until something is built");
  await js(`(() => { const n = document.querySelector("#notes"); n.value = "take off the last half second"; n.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await click("#build");
  assert.match(await js(`document.querySelector("#needbox").textContent`), /This button can't make these:.*They need something new written, and only Claude does that.*Pick one\./s);
  assert.deepEqual(await js(`[...document.querySelectorAll("#needbox button")].map((b) => b.textContent)`), ["Build now, skip those for now", "Cancel, I'll ask Claude"]);
  await click("#needbox button.quiet");
  assert.match(await js(`document.querySelector("#needbox").textContent`), /Nothing was built\. Your choices are saved\./);
  // 0.46.0: after a build that matches the choices, the Wrap up box folds to 1 line so "Check it" is next; Show opens it
  await open("/studio#wrap"); await until(`document.querySelectorAll("#tx .w").length === 6`, "the page for the fold check");
  assert.equal(await js(`document.querySelector("#wrapbody").hidden`), false, "open before any build");
  const hashNow = await js(`(async () => { const db = await window.claude.use("db"), R = (await db.doc("reel/current").get()).data(), S = (await db.doc("review/current").get()).data(); return ReelCore.hash({ ...S, cut: S.cut || R.proposedCut, captions: S.captions || R.captions }); })()`);
  mkdirSync(join(reel, "review_db", "builds"), { recursive: true });
  writeFileSync(join(reel, "review_db", "builds", "latest.json"), JSON.stringify({ url: "/files/raw.mp4", hash: hashNow, at: new Date().toISOString(), cutDur: 5 }));
  await until(`document.querySelector("#wrapbody").hidden && /^Built .* It matches your choices\./.test(document.querySelector("#wrapsum").textContent) && !document.querySelector("#wraptoggle").hidden`, "the Wrap up box folded after a matching build", 20000);
  assert.equal(await js(`!!document.querySelector("#sblink") || !!document.querySelector("#tulink")`), false, "no storyboard or Touch-ups buttons any more");
  // 0.47.0: the storyboard is a strip in Wrap up. The reel here isn't rendered, so the page is given 3 scenes to draw.
  assert.match(await js(`document.querySelector("#sbmsg").textContent`), /Your scenes show here after your first build/);
  // 0.61.4: with no build there are no notes to send, so the button isn't on the page (its row's flex rule used to show it)
  assert.deepEqual(await js(`["sbfoot", "sbsend", "sbstrip", "sbplayall"].map((id) => getComputedStyle(document.getElementById(id)).display === "none" || document.getElementById(id).offsetParent === null)`), [true, true, true, true]);
  await js(`(() => { const real = window.fetch, notes = { scenes: {} }; window.__sb = [];
    window.fetch = (u, o) => { if (String(u).indexOf("/api/storyboard") !== 0) return real(u, o);
      if (o && o.method === "POST") { const b = JSON.parse(o.body); window.__sb.push(b); if (b.done) notes.done = true; else { const x = notes.scenes[b.n] = notes.scenes[b.n] || {}; if ("note" in b) x.note = b.note; if ("ok" in b) x.ok = b.ok; } return Promise.resolve(new Response(JSON.stringify({ ok: true, notes }))); }
      return Promise.resolve(new Response(JSON.stringify({ ok: true, v: 3, video: "/files/raw.mp4", base: "/files/", notes, scenes: [1, 2, 3].map((n) => ({ n, start: (n - 1) * 2, end: n * 2, still: "raw.mp4", said: "line " + n, cards: n === 2 ? [{ label: "Title: hello" }] : [], flags: [] })) }))); }; })()`);
  await click('.tab[data-tab="style"]'); await click('.tab[data-tab="wrap"]');
  await until(`document.querySelectorAll("#sbstrip .sbf").length === 3 && !document.querySelector("#sbstrip").hidden`, "the strip of 3 scenes");
  assert.match(await js(`document.querySelector("#sbhead").textContent`), /Build 3 · 3 scenes · 0:06/);
  assert.deepEqual(await js(`[...document.querySelectorAll("#sbstrip .tm")].map((x) => x.textContent)`), ["0:00", "0:02", "0:04"]);
  assert.equal(await js(`document.querySelector("#sbbig").hidden`), true, "the scene box stays shut until a scene is tapped");
  // 0.61.1: a scene plays in the main player and nowhere else. The page has 1 video, and it plays the build from the
  // scene's start to its end.
  await click('#sbstrip .sbf[data-n="2"] .fr');
  await until(`!document.querySelector("#sbbig").hidden && document.querySelector("#sbname").textContent === "Scene 2"`, "scene 2 opened");
  assert.equal(await js(`document.querySelectorAll("video").length`), 1, "the main player is the only video on the page");
  assert.equal(await js(`document.querySelectorAll("#sbstrip .big, #sbbigv").length`), 0, "no 2nd player in the strip or the scene box");
  await until(`document.querySelector("#v").getAttribute("src") === "/files/raw.mp4" && document.querySelector("#v").currentTime >= 1.9 && document.querySelector("#v").currentTime < 4.3`, "the main player is on the build, inside scene 2");
  assert.match(await js(`document.querySelector("#pnote").textContent`), /^Your last build, scene by scene/);
  assert.equal(await js(`document.querySelector('#sbstrip .sbf[data-n="2"]').classList.contains("playing") || document.querySelector("#v").paused`), true, "the strip marks the scene while it plays");
  await until(`document.querySelector("#v").paused && document.querySelector("#v").currentTime >= 3.9 && document.querySelector("#v").currentTime < 4.6 && !document.querySelector("#sbstrip .sbf.playing")`, "it stops at the end of the scene", 9000);
  await click('#sbstrip .sbf[data-n="1"] .fr'); await until(`document.querySelector("#sbname").textContent === "Scene 1" && !document.querySelector("#v").paused`, "scene 1 plays");
  await click('#sbstrip .sbf[data-n="1"] .fr'); await until(`document.querySelector("#v").paused`, "a 2nd tap stops it");
  await click("#sbplayall"); await until(`/Pause/.test(document.querySelector("#sbplayall").textContent) && !document.querySelector("#v").paused`, "Play all plays in the main player");
  await click("#sbplayall"); await until(`document.querySelector("#v").paused && /Play all/.test(document.querySelector("#sbplayall").textContent)`, "and pauses there");
  await click('#sbstrip .sbf[data-n="2"] .fr'); await until(`document.querySelector("#sbname").textContent === "Scene 2"`, "back on scene 2");
  assert.match(await js(`document.querySelector("#sbon").textContent`), /On screen: Title: hello/);
  await js(`(() => { const n = document.querySelector("#sbnote"); n.value = "bigger title"; n.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await until(`window.__sb.some((b) => b.n === 2 && b.note === "bigger title" && b.v === 3)`, "the scene note saved");
  await until(`!!document.querySelector('#sbstrip .sbf[data-n="2"] .sbdot.note')`, "the note dot on the strip");
  await click("#sbnext"); await until(`document.querySelector("#sbname").textContent === "Scene 3"`, "the next scene");
  await click("#sbok"); await until(`window.__sb.some((b) => b.n === 3 && b.ok === true) && !!document.querySelector('#sbstrip .sbf[data-n="3"] .sbdot.ok')`, "marked good");
  if (process.env.REEL_SHOT_WRAP) { await js(`window.scrollTo(0, 0)`); await sleep(500); writeFileSync(process.env.REEL_SHOT_WRAP, Buffer.from((await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: true })).data, "base64")); }
  await click("#sbsend"); await until(`/^Sent/.test(document.querySelector("#sbtally").textContent)`, "notes sent");
  await click("#sbedit"); await until(`document.querySelector('.tab[data-tab="style"]').getAttribute("aria-selected") === "true"`, "Edit this scene opens Style");
  await until(`!/^Your last build, scene by scene/.test(document.querySelector("#pnote").textContent) && document.querySelector("#v").paused`, "leaving the Finish tab hands the player back to the preview");
  await click('.tab[data-tab="wrap"]');
  await click("#wraptoggle"); assert.equal(await js(`document.querySelector("#wrapbody").hidden`), false, "Show opens it");
  await click("#wraptoggle"); assert.equal(await js(`document.querySelector("#wrapbody").hidden`), true, "Hide folds it");
  // 0.52.1: a save that fails is tried again, and Build waits for it; the page's own earlier save, read back late, is not
  // taken for an outside change.
  await open("/studio"); await until(`document.querySelectorAll("#tx .w").length === 6`, "the page again"); await sleep(2600);
  const cutNow = (i) => js(`document.querySelector('#tx .w[data-i="${i}"]').classList.contains("cut")`), was4 = await cutNow(4), was5 = await cutNow(5);
  await js(`(() => { window.__f = window.fetch; window.fetch = (u, o) => (String(u).startsWith("/db/review/current") && o && o.method === "PUT" ? Promise.resolve(new Response("", { status: 500 })) : window.__f(u, o)); return true; })()`);
  await tap('#tx .w[data-i="4"]'); await until(`/Not saved/.test(document.querySelector("#savedat").textContent)`, "a failed save says so");
  await click('.tab[data-tab="wrap"]'); if (await js(`document.querySelector("#wrapbody").hidden`)) await click("#wraptoggle");
  await click("#build"); await until(`/didn't save/.test(document.querySelector("#buildmsg").textContent)`, "Build stops on a failed save");
  await js(`(() => { window.fetch = window.__f; return true; })()`);
  await until(`/^Saved/.test(document.querySelector("#savedat").textContent)`, "the save is tried again by itself", 9000);
  assert.equal(read(reel, "review_db", "review", "current.json").cut.includes(4), !was4, "the retried save reached the file");
  // the page looks for outside changes every 2 s. Hold those looks on what it has already seen, save twice, then let a
  // look come back with the 1st of the 2 saves: that is this page's own earlier save, not an outside change.
  const file = () => readFileSync(join(reel, "review_db", "review", "current.json"), "utf8"), was3 = await cutNow(3);
  await click('.tab[data-tab="trim"]');
  await js(`(() => { window.__g = ${JSON.stringify(file())}; window.fetch = (u, o) => (String(u).startsWith("/db/review/current") && !(o && o.method === "PUT") ? Promise.resolve(new Response(window.__g, { status: 200 })) : window.__f(u, o)); return true; })()`);
  await tap('#tx .w[data-i="5"]'); for (let i = 0; i < 60 && JSON.parse(file()).cut.includes(5) === was5; i++) await sleep(100);
  const first = file(); assert.equal(JSON.parse(first).cut.includes(5), !was5, "the 1st save landed");
  await tap('#tx .w[data-i="3"]'); for (let i = 0; i < 60 && JSON.parse(file()).cut.includes(3) === was3; i++) await sleep(100);
  assert.equal(JSON.parse(file()).cut.includes(3), !was3, "the 2nd save landed");
  await js(`(() => { window.__g = ${JSON.stringify(first)}; return true; })()`); await sleep(2800);
  assert.equal(await cutNow(3), !was3, "the page's own earlier save, read back late, does not replace the newer choices");
  assert.equal(await js(`document.querySelector("#undo").disabled`), false, "and Undo is still there");
  await js(`(() => { window.fetch = window.__f; return true; })()`);
  // 0.52.2: opening a reworded caption's edit box and clicking away changes nothing
  await sleep(2600); const cap0 = () => JSON.stringify(JSON.parse(file()).captions[0]);
  await click("#caps .caprow .cw"); await sleep(1500); const capWas = cap0(), stampWas = JSON.parse(file()).updatedAt;
  await click('#caps .caprow [data-tool="edit"]'); await js(`(() => { document.querySelector("#caps .caprow input").blur(); return true; })()`); await sleep(1500);
  assert.equal(cap0(), capWas, "the caption is as it was"); assert.equal(JSON.parse(file()).updatedAt, stampWas, "and nothing was saved");
  // 0.52.2: an asked-for graphic on a line that was cut later still gets a real time; a picture's outline has the picture's shape
  mkdirSync(join(reel, "popups"), { recursive: true }); ff(["-f", "lavfi", "-i", "color=c=red:s=400x200", "-frames:v", "1", join(reel, "popups", "wide.png")]);
  const doc = JSON.parse(file()), lastCi = doc.captions.length - 1, free = [0, 1, 2, 3, 4, 5].find((i) => !doc.cut.includes(i) && !doc.captions[lastCi].w.includes(i));
  doc.cut = [...new Set([...doc.cut, ...doc.captions[lastCi].w])]; doc.updatedAt = "2020-01-01T00:00:00.000Z";
  doc.wanted = [...(doc.wanted || []), { id: "wgone", kind: "choose", note: "a chart", ci: lastCi, word: doc.captions[lastCi].w[0], line: "x" }, { id: "wwide", self: "picture", kind: "photo", files: ["popups/wide.png"], ci: 0, word: free, line: "x" }];
  writeFileSync(join(reel, "review_db", "review", "current.json"), JSON.stringify(doc));
  await click('.tab[data-tab="style"]'); await until(`!!document.querySelector('#scenes .scn[data-scene="wwide"] .gbox') && !!document.querySelector('#scenes .scn[data-scene="wgone"]')`, "both new scenes", 9000);
  assert.doesNotMatch(await js(`document.querySelector('#scenes .scn[data-scene="wgone"]').textContent`), /0:00$/, "it sits at a line still in the reel, not at 0:00");
  assert.equal(await js(`/NaN/.test([...document.querySelectorAll('section[data-p="style"]')].map((x) => x.innerHTML).join(""))`), false, "no broken time on the Scenes tab");
  await until(`(() => { const b = document.querySelector('#scenes .scn[data-scene="wwide"] .gbox'); if (!b) return false; const r = (parseFloat(b.style.width) * 10.8) / (parseFloat(b.style.height) * 19.2); return Math.abs(r - 2) < 0.05; })()`, "a 2:1 picture gets a 2:1 outline", 9000);
  // 0.53.0: several pictures on 1 scene: 1 scene tile, arrangement tiles made of their pictures, a word for each
  for (const [nm, col] of [["b.png", "blue"], ["c.png", "green"]]) ff(["-f", "lavfi", "-i", `color=c=${col}:s=200x200`, "-frames:v", "1", join(reel, "popups", nm)]);
  const doc2 = JSON.parse(file()); doc2.updatedAt = "2020-01-02T00:00:00.000Z";
  doc2.wanted = doc2.wanted.map((w) => (w.id === "wwide" ? { ...w, files: ["popups/wide.png", "popups/b.png", "popups/c.png"] } : w));
  writeFileSync(join(reel, "review_db", "review", "current.json"), JSON.stringify(doc2));
  await until(`document.querySelectorAll('#scenes .scn[data-scene="wwide"] .gbox').length === 3`, "1 scene holding 3 pictures", 9000);
  assert.equal(await js(`document.querySelector('#scenes .scn[data-scene="wwide"] em').textContent`), "3 pictures");
  await click('#scenes .scn[data-scene="wwide"]'); await until(`document.querySelectorAll("#gdetail [data-arr]").length === 5`, "the 5 arrangements for 3 pictures");
  assert.deepEqual(await js(`[document.querySelectorAll("#gdetail .pth").length, document.querySelector('#gdetail [data-arr="side"]').getAttribute("aria-pressed"), document.querySelectorAll('#gdetail [data-arr="stack"] .fr i').length, document.querySelectorAll('#gdetail [data-arr="after"] .fr i').length]`), [3, "true", 3, 1]);
  await click('#gdetail [data-arr="stack"]'); await waitSaved((d) => d.wanted.find((w) => w.id === "wwide").arr === "stack", "the arrangement");
  assert.ok(await js(`/rotate/.test(document.querySelector('#scenes .scn[data-scene="wwide"] .gbox').style.transform)`), "the scene tile shows the pile");
  if (await js(`document.querySelectorAll("#gdetail [data-pw]").length >= 1`)) { await click('#gdetail .pth[data-pic="1"]'); await until(`document.querySelector('#gdetail .pth[data-pic="1"]').getAttribute("aria-pressed") === "true"`, "picture 2 selected");
    const pw = await js(`document.querySelector("#gdetail [data-pw]").dataset.pw`); await click("#gdetail [data-pw]"); await waitSaved((d) => (d.wanted.find((w) => w.id === "wwide").at || [])[1] === +pw, "picture 2's word"); }
  await click('#gdetail [data-mv="0>1"]'); await waitSaved((d) => d.wanted.find((w) => w.id === "wwide").files[0] === "popups/b.png", "the new order");
  await click('#gdetail [data-rm="2"]'); await waitSaved((d) => d.wanted.find((w) => w.id === "wwide").files.length === 2, "1 picture removed");
  await until(`document.querySelectorAll("#gdetail [data-arr]").length === 4`, "the arrangements that fit 2 pictures");
  // 0.57.0: "Try another": a graphic's alternates as tiles; a tap swaps one in
  { const rp = join(reel, "review_db", "reel", "current.json"), RR = JSON.parse(readFileSync(rp, "utf8")), dd = JSON.parse(file());
    const tg = RR.board.find((x) => ((dd.board || {})[x.id] || {}).state !== "d" && !((dd.board || {})[x.id] || {}).files);
    if (tg) { tg.alts = [{ type: "title", name: "Big headline", text: "other / way" }, { type: "tag", name: "Small label", text: "other way" }]; writeFileSync(rp, JSON.stringify(RR));
      await open("/studio?again=1#style"); await until(`location.search === "?again=1" && !!document.querySelector('#scenes .scn[data-scene="${tg.id}"]')`, "the scene with alternates, on the page that was just opened", 15000);   // a new address, so the page loads again and reads the reel's data again
      await click(`#scenes .scn[data-scene="${tg.id}"]`);   // no pause needed: the wait above checks the address, so this tap can't land on the page being left (it used to, and the selection went with that page)
      await until(`document.querySelectorAll("#gdetail [data-alt]").length === 3`, "the draft's own and 2 alternates");
      assert.deepEqual(await js(`[...document.querySelectorAll("#gdetail [data-alt]")].map((b) => b.querySelector("b").textContent + "|" + b.getAttribute("aria-pressed"))`), ["As drafted|true", "Big headline|false", "Small label|false"]);
      await click('#gdetail [data-alt="0"]'); await waitSaved((d) => d.board[tg.id].alt === 0, "the alternate"); await until(`/^Title at/.test(document.querySelector("#gdetail h3").textContent)`, "the card is the headline now");
      assert.equal(await js(`document.querySelector('#gdetail [data-alt="0"]').getAttribute("aria-pressed")`), "true");
      await click('#gdetail [data-alt="-1"]'); await waitSaved((d) => !("alt" in d.board[tg.id]), "back to the draft's own"); } else assert.fail("no graphic left to try alternates on"); }
  // 0.61.1: 2 pictures on a graphic set to Change become a "several pictures" scene the page arranges (they used to go to
  // Claude, with no way to place or time each one). A tap on the video selects the picture under it.
  { const RR = JSON.parse(readFileSync(join(reel, "review_db", "reel", "current.json"), "utf8")), dd = JSON.parse(file());
    const tg = [...RR.board].reverse().find((x) => ((dd.board || {})[x.id] || {}).state !== "d" && !((dd.board || {})[x.id] || {}).files && !x.mine);
    assert.ok(tg, "a graphic to put 2 pictures on");
    {
      await click('.tab[data-tab="style"]');
      const scn = `#scenes .scn[data-scene="${tg.id}"]`; await click(scn);
      await until(`!!document.querySelector('#gdetail [data-state="c"]')`, "the graphic's card");
      await click('#gdetail [data-state="c"]'); await until(`!!document.querySelector("#gdetail .upl input[type=file]")`, "the upload button under Change");
      await js(`(async () => { const mk = (c) => new Promise((r) => { const cv = document.createElement("canvas"); cv.width = cv.height = 120; const x = cv.getContext("2d"); x.fillStyle = c; x.fillRect(0, 0, 120, 120); cv.toBlob(r, "image/png"); });
        const dt = new DataTransfer(); dt.items.add(new File([await mk("red")], "two-a.png", { type: "image/png" })); dt.items.add(new File([await mk("navy")], "two-b.png", { type: "image/png" }));
        const inp = document.querySelector("#gdetail .upl input[type=file]"); inp.files = dt.files; inp.dispatchEvent(new Event("change", { bubbles: true })); })()`);
      await waitSaved((d) => d.board?.[tg.id]?.state === "d" && (d.wanted || []).some((w) => w.self === "picture" && (w.files || []).length === 2 && Number.isInteger(w.word)), "the graphic replaced by a scene of 2 pictures");
      await until(`/^2 pictures at/.test((document.querySelector("#gdetail .gd h3") || {}).textContent || "") && document.querySelectorAll("#gdetail .pth").length === 2`, "the several-pictures card, with both pictures");
      assert.equal(await js(`document.querySelectorAll("#gdetail [data-arr]").length`), 4, "the arrangements to pick from");
      assert.match(await js(`[...document.querySelectorAll("#gdetail h3.stp")].map((h) => h.textContent).join("|")`), /Timing: when each picture pops in.*Move or resize picture 1/, "the timing step and the move step");
      assert.match(await js(`document.querySelector("#popnow").textContent`), /^Picture 1: ".+" · Picture 2: ".+"$/, "a line says which word each picture pops in on");
      assert.deepEqual(await js(`(() => { const r = document.querySelector("#gdetail .sizer input[type=range]"); return [r.min, r.max]; })()`), ["75", "200"], "the selected picture has its own size slider");
      // each picture can be picked on the video itself
      await click('#gdetail .pth[data-pic="1"]'); await until(`document.querySelector('#gdetail .pth[data-pic="1"]').getAttribute("aria-pressed") === "true" && !document.querySelector("#gsel").hidden`, "picture 2 selected, its box on the video");
      const spot = await js(`(() => { const r = document.querySelector("#gsel").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      await click('#gdetail .pth[data-pic="0"]'); await until(`document.querySelector('#gdetail .pth[data-pic="0"]').getAttribute("aria-pressed") === "true"`, "picture 1 selected");
      await js(`document.querySelector("#v").pause()`); await sleep(300);
      await js(`(() => { const p = document.querySelector("#player"), o = { bubbles: true, clientX: ${spot[0]}, clientY: ${spot[1]}, button: 0 }; (document.elementFromPoint(${spot[0]}, ${spot[1]}) || p).dispatchEvent(new PointerEvent("pointerdown", o)); })()`);
      await until(`document.querySelector('#gdetail .pth[data-pic="1"]').getAttribute("aria-pressed") === "true"`, "a tap on picture 2 on the video selects it");
    }
  }
  // 0.61.4: a "+" between 2 scenes that sit back to back opens the same add card, aimed at the scene after it
  { await click('.tab[data-tab="style"]'); await until(`document.querySelectorAll("#scenes .scn").length > 1`, "the scenes");
    const n = await js(`document.querySelectorAll("#scenes .scnplus").length`);
    const pairs = await js(`(() => { const t = [...document.querySelectorAll("#scenes .scn")].map((b) => /^you@/.test(b.dataset.scene)); let k = 0; for (let i = 1; i < t.length; i++) if (!t[i] && !t[i - 1]) k++; return k; })()`);
    assert.equal(n, pairs, "1 plus for every pair of scenes with no Just you tile between them");
    if (n) {
      await click("#scenes .scnplus"); await until(`/^Add a scene at /.test((document.querySelector("#gdetail .gd h3") || {}).textContent || "") && document.querySelectorAll("#gdetail .three button").length === 3`, "the add card, for that spot");
      assert.equal(await js(`document.querySelector("#scenes .scnplus").getAttribute("aria-pressed")`), "true");
      await click('#gdetail [data-add="words"]'); const before = (JSON.parse(file()).wanted || []).length;
      await js(`(() => { document.querySelector("#addtext").value = "added at a plus"; document.querySelector("#gdetail [data-addgo]").click(); })()`);
      await waitSaved((d) => (d.wanted || []).length === before + 1 && d.wanted[d.wanted.length - 1].text === "added at a plus" && Number.isInteger(d.wanted[d.wanted.length - 1].word), "added there, on a word");
    }
  }
  // 0.54.0: pacing and speed for this reel, on the Cut tab
  await click('.tab[data-tab="trim"]'); await until(`document.querySelectorAll("#pace [data-pace]").length === 3 && document.querySelectorAll("#pace [data-speed]").length >= 3`, "the Pace box");
  const runs = () => js(`document.querySelector("#pace .hint").textContent.match(/runs ([0-9:]+)/)[1]`), paceWas = await js(`(document.querySelector('#pace [data-pace][aria-pressed="true"]') || { dataset: {} }).dataset.pace || ""`), spWas = await js(`document.querySelector('#pace [data-speed][aria-pressed="true"]').dataset.speed`);
  const sp2 = spWas === "1.2" ? "1" : "1.2", pc2 = paceWas === "natural" ? "fast" : "natural";
  await click(`#pace [data-speed="${sp2}"]`); await waitSaved((d) => d.speed === +sp2, "the speed"); await click(`#pace [data-pace="${pc2}"]`); await waitSaved((d) => d.pace === pc2, "the pacing");
  assert.equal(await js(`document.querySelector('#pace [data-speed="${sp2}"]').getAttribute("aria-pressed") + document.querySelector('#pace [data-pace="${pc2}"]').getAttribute("aria-pressed")`), "truetrue");
  assert.match(await js(`document.querySelector("#pace .hint").textContent`), /next build, which makes a new cut/);
  await click("#pace [data-paceback]"); await waitSaved((d) => !("speed" in d) && !("pace" in d), "back to the draft's pace"); assert.equal(await js(`document.querySelector('#pace [data-speed][aria-pressed="true"]').dataset.speed`), spWas);
  // 0.52.2: My style saves only what was changed
  await open("/my-style"); await until(`document.querySelectorAll("#colors input").length === 3`, "My style");
  await js(`(() => { window.__sent = null; const f = window.fetch; window.fetch = (u, o) => { if (o && o.method === "POST") window.__sent = o.body; return f(u, o); }; return true; })()`);
  await js(`(() => { const b = [...document.querySelectorAll("[data-sfx]")].find((x) => x.getAttribute("aria-pressed") !== "true"); b.click(); document.querySelector("#save").click(); return true; })()`);
  await until(`/^Saved/.test(document.querySelector("#msg").textContent)`, "My style saved");
  assert.deepEqual(Object.keys(JSON.parse(await js(`window.__sent`))), ["sfx"], "only the changed setting is sent");
  if (process.env.REEL_SHOT) { await open("/studio"); await until(`document.querySelectorAll("#tx .w").length === 6`, "page"); await sleep(600);
    writeFileSync(process.env.REEL_SHOT, Buffer.from((await cdp("Page.captureScreenshot", { format: "png" })).data, "base64")); }
  console.log("PASS: /studio (4 tabs, your site's look, Trim end to end, saved and shared with the current Edit page)");
} finally {
  ws?.close(); chrome.kill(); server.kill(); posts.close();
  await sleep(300); rmSync(tmp, { recursive: true, force: true });
}
