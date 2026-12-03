// Added by By Mel Ross (0.60.0). Unmess Posts in a real (headless) Chrome, on a made-up home folder:
// 1. a new person whose Unmess Reels brand has only a name and colors: the setup asks one thing at a time, skips work;
// 2. the sample brand and a synthetic reel (a short ffmpeg video and a fake transcript), Claude replaced by a stand-in:
//    carousel + single post + stories, "Needs a graphic", inline edits, export (PNGs, PDF, single/, stories/) and the
//    Export HTML file. Set UNMESS_TEST_SHOTS=<folder> to keep screenshots of each step.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chrome, has, fakeHome, fakeReel, mockClaude, startServer, browser, sleep } from "./unmess-posts-helpers.mjs";

const skip = !chrome ? "needs Chrome" : !has("ffmpeg") ? "needs ffmpeg" : false;
const SHOTS = process.env.UNMESS_TEST_SHOTS || "";
const env0 = { GIPHY_OPT_IN: "0", UNMESS_LINK_REELS: "1" };
const keep = async (b, name, w = 1440, h = 1300) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await b.shot(path.join(SHOTS, name), w, h); } };

test("first run with an almost empty brand: one question at a time, only what's missing, every step skippable", { skip }, async () => {
  const home = fakeHome();
  fs.writeFileSync(path.join(home, "reels", "brand.json"), JSON.stringify({ name: "Sam Rivera", colors: { main: "#1A1A1A", pop: "#FF5A36", light: "#FFF6EE" } }));
  const s = await startServer({ home, env: { ...env0, CLAUDE_BIN: mockClaude(home) } }), b = await browser();
  try {
    await b.nav(s.base + "/");
    assert.ok(await b.waitFor(`getComputedStyle(document.getElementById('setup')).display==='flex'`, 30), "setup opens on its own: " + b.logs.join(" "));
    assert.equal(await b.ev(`document.getElementById('brandSel').selectedOptions[0].textContent`), "Sam Rivera (from Unmess Reels)");
    assert.match(await b.ev(`document.getElementById('setup-q').textContent`), /logo/i);
    assert.match(await b.ev(`document.querySelector('#setup .note').textContent`), /1 of 6/);
    await keep(b, "setup-1-logo.png", 1440, 900);
    await b.ev(`[...document.querySelectorAll('#setup button')].find(x=>x.textContent==='Skip').click()`);
    await b.waitFor(`/handle/i.test(document.getElementById('setup-q').textContent)`, 10);
    await b.ev(`(()=>{const i=document.getElementById('setup-in');i.value='@samrivera';document.getElementById('setup-ok').click();return 1})()`);
    await b.waitFor(`/photos/i.test(document.getElementById('setup-q').textContent)`, 10); await keep(b, "setup-3-photos.png", 1440, 900);
    for (const want of [/icons|stickers/i, /look/i]) { await b.ev(`[...document.querySelectorAll('#setup button')].find(x=>x.textContent==='Skip').click()`); await b.waitFor(`${want}.test(document.getElementById('setup-q').textContent)`, 10); }
    await b.ev(`(()=>{document.querySelector('input[name=setup-ch][value=clean]').checked=true;document.getElementById('setup-ok').click();return 1})()`);
    await b.waitFor(`/never want/i.test(document.getElementById('setup-q').textContent)`, 10);
    await b.ev(`(()=>{document.getElementById('setup-in').value='hustle, grind';document.getElementById('setup-ok').click();return 1})()`);
    assert.ok(await b.waitFor(`getComputedStyle(document.getElementById('setup')).display==='none'`, 10));
    await b.ev(`document.querySelector('[data-t=brand]').click()`); await sleep(800);
    const kit = await b.ev(`[...document.querySelectorAll('#kitBox li')].map(l=>l.className+':'+l.textContent.trim())`);
    assert.deepEqual(kit.map((k) => k.split(":")[0]), ["skip", "ok", "skip", "skip", "ok", "ok"], JSON.stringify(kit));
    await keep(b, "setup-done-brand-tab.png", 1440, 1100);
    await sleep(800);
    const saved = JSON.parse(fs.readFileSync(path.join(home, "reels", "brand.json"), "utf8"));
    assert.equal(saved.posts.handle, "@samrivera"); assert.equal(saved.posts.look, "clean"); assert.equal(saved.posts.voice.avoid, "hustle, grind");
    assert.deepEqual(saved.posts.setup.skipped.sort(), ["logo", "photos", "stickers"]); assert.equal(saved.colors.pop, "#FF5A36");
    await b.nav(s.base + "/"); await sleep(1500);
    assert.equal(await b.ev(`getComputedStyle(document.getElementById('setup')).display`), "none", "asked once: it doesn't open again");
    assert.deepEqual(b.logs, []);
  } finally { b.close(); await s.stop(); }
});

test("sample brand and a synthetic reel: carousel, single post and stories by Claude, edited, exported, and one HTML file", { skip }, async () => {
  const home = fakeHome(), reel = fakeReel(home), log = path.join(home, "claude.log");
  const s = await startServer({ home, env: { ...env0, CLAUDE_BIN: mockClaude(home), MOCK_CLAUDE_LOG: log } }), b = await browser();
  try {
    await b.nav(`${s.base}/?reel=${encodeURIComponent(reel)}`);
    assert.ok(await b.waitFor(`getComputedStyle(document.getElementById('g1')).display!=='none' && G.frames.length>0`, 120), "the reel opens: " + b.logs.join(" "));
    assert.equal(await b.ev(`S.slug`), "harbor-co");
    // the brand note is filled by its own request, which can land after the reel opens: wait for it (this failed once on CI)
    assert.ok(await b.waitFor(`/sample brand/.test(document.getElementById('brandNote').textContent)`, 60), "the sample brand's note shows");
    assert.equal(await b.ev(`getComputedStyle(document.getElementById('setup')).display`), "none", "no setup for the sample");
    const script = await b.ev(`document.getElementById('g-script').value`);
    assert.doesNotMatch(script, /\bUm\b|You know/); assert.match(script, /closing your books/i);
    await b.ev(`gCheck()`); await sleep(1500);
    assert.equal(await b.ev(`document.querySelector('input[name=q-ai][value=claude]').checked`), true, "Claude is the default writer");
    assert.equal(await b.ev(`getComputedStyle(document.getElementById('q-ai-fallbacks')).display`), "none", "the fallbacks only show when Claude can't run");
    await b.ev(`(()=>{document.getElementById('q-mk-single').checked=true;return 1})()`);
    assert.match(await b.ev(`gPrompt()`), /SINGLE POST[\s\S]*STORIES|STORIES[\s\S]*SINGLE POST/);
    await keep(b, "e2e-1-questions.png");
    await b.ev(`gBuild()`); assert.ok(await b.waitFor(`S.single && S.stories && S.stories.length===4 && document.querySelector('[data-t=car]').classList.contains('on')`, 60), b.logs.join(" "));
    const calls = fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(calls.length, 1); assert.deepEqual(calls[0].args, ["-p", "--output-format", "text", "--tools", "", "--no-session-persistence"]);
    assert.deepEqual(await b.ev(`S.slides.map(s=>s.type)`), ["cover", "point", "list", "point", "cta"]);
    assert.equal(await b.ev(`S.single.layout`), "stat");
    // Needs a graphic: the stand-in Claude marks slide 2 "calendar"; use the built-in icon.
    assert.ok(await b.waitFor(`document.getElementById('needs').style.display!=='none' && /calendar/.test(document.getElementById('needs').textContent)`, 10));
    await keep(b, "e2e-2-carousel-needs.png", 1440, 1500);
    await b.ev(`(()=>{const i=needsList().findIndex(n=>n.visual==='calendar');document.getElementById('need-ic-'+i).value='calendar';needUse(i,'icon');return 1})()`);
    assert.equal(await b.ev(`S.slides[1].icon`), "calendar"); assert.equal(await b.ev(`document.getElementById('needs').style.display`), "none");
    // Single post tab: switch layouts, edit in place, checks.
    await b.ev(`document.querySelector('[data-t=one]').click()`); await sleep(1500);
    assert.ok(await b.waitFor(`document.getElementById('snf') && document.getElementById('snf').contentDocument.body.dataset.fit==='1'`, 20));
    await keep(b, "e2e-3-single-stat.png", 1440, 1200);
    await b.ev(`snLayout('points')`); await sleep(1200);
    assert.ok((await b.ev(`S.single.points.length`)) >= 3);
    await b.ev(`(()=>{const d=document.getElementById('snf').contentDocument,h=d.querySelector('[data-f=headline]');h.click();h.textContent='Close your books *every Friday*';h.blur();return 1})()`); await sleep(800);
    assert.equal(await b.ev(`S.single.headline`), "Close your books *every Friday*");
    assert.match(await b.ev(`document.getElementById('sn-checks').textContent`), /Checks/);
    await keep(b, "e2e-4-single-points.png", 1440, 1200);
    await b.ev(`snUndo()`); assert.notEqual(await b.ev(`S.single.headline`), "Close your books *every Friday*");
    // Stories: text inside the safe zone.
    await b.ev(`document.querySelector('[data-t=sto]').click()`); await sleep(1500);
    const fit = await b.ev(`(async()=>{const o=[];for(let i=0;i<S.stories.length;i++){stCur=i;stPreview();await new Promise(r=>setTimeout(r,1000));const d=document.getElementById('stf').contentDocument;o.push(d.body.dataset.over+':'+Math.round(parseFloat(d.querySelector('.h').style.fontSize)))}return o})()`);
    assert.ok(fit.every((x) => x.startsWith("0:") && +x.split(":")[1] >= 50), JSON.stringify(fit));
    await keep(b, "e2e-5-stories.png", 1440, 1500);
    // Export: carousel PNGs + PDF, single/, stories/.
    await b.ev(`doExport()`);
    assert.ok(await b.waitFor(`/Single post saved/.test(document.getElementById('exp').textContent)`, 240), await b.ev(`document.getElementById('exp').innerText`));
    const out = path.join(home, "exports"), dir = path.join(out, fs.readdirSync(out)[0]);
    const files = fs.readdirSync(dir).sort();
    assert.ok(files.includes("slide-01.png") && files.includes("slide-05.png") && files.includes("carousel (LinkedIn).pdf") && files.includes("slides.json"), files.join(", "));
    assert.deepEqual(fs.readdirSync(path.join(dir, "single")).sort(), ["single-01.png", "single.json"]);
    assert.deepEqual(fs.readdirSync(path.join(dir, "stories")).filter((f) => f.endsWith(".png")).length, 4);
    await keep(b, "e2e-6-exported.png", 1440, 1600);
    // Export HTML: one file, pictures inside, editable.
    await b.ev(`doExportHtml()`); assert.ok(await b.waitFor(`/HTML saved/.test(document.getElementById('exp').textContent)`, 60));
    const html = fs.readFileSync(path.join(dir, "posts.html"), "utf8");
    for (const g of ["Carousel", "Single post", "Stories"]) assert.match(html, new RegExp(`<h2>${g}</h2>`));
    assert.doesNotMatch(html, /\/brands\/harbor-co\/assets/, "pictures are data URIs"); assert.equal((html.match(/Save PNG<\/button>/g) || []).length, 10);
    await b.nav("file://" + path.join(dir, "posts.html")); await sleep(2500);
    assert.equal(await b.ev(`document.getElementById('f1').contentDocument.querySelector('[data-f=headline]').isContentEditable`), true);
    await keep(b, "e2e-7-html-file.png", 1440, 1400);
    // Library: the reel stills were used but not saved.
    const lib = JSON.parse(fs.readFileSync(path.join(home, "posts-data", "brands", "harbor-co", "library.json"), "utf8"));
    assert.ok(!lib.some((a) => /^reel\//.test(a.file)), "reel stills never reach library.json unless starred");
    assert.ok(JSON.parse(fs.readFileSync(path.join(home, "posts-data", "brands", "harbor-co", "recent.json"), "utf8")).some((a) => /^reel\//.test(a.file)), "they are in recently used");
    assert.deepEqual(b.logs, []);
  } finally { b.close(); await s.stop(); }
});

test("Claude signed out: the page says how to fix it and offers the 2 fallbacks", { skip }, async () => {
  const home = fakeHome(), s = await startServer({ home, env: { ...env0, CLAUDE_BIN: mockClaude(home), MOCK_CLAUDE: "signin" } }), b = await browser();
  try {
    await b.nav(s.base + "/"); await sleep(1500);
    await b.ev(`(()=>{document.getElementById('g-script').value=${JSON.stringify("Close your books in 15 minutes a week.\n\nReconcile every Friday.\n\nFile every receipt.\n\nSave this for later.")};gCheck();return 1})()`); await sleep(1500);
    assert.match(await b.ev(`document.getElementById('g-aifail').textContent`), /claude auth login/);
    assert.equal(await b.ev(`document.querySelector('input[name=q-ai][value=local]').checked`), true);
    assert.notEqual(await b.ev(`getComputedStyle(document.getElementById('q-ai-fallbacks')).display`), "none");
    await keep(b, "claude-signed-out.png", 1440, 1100);
  } finally { b.close(); await s.stop(); }
});
