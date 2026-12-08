// Added by By Mel Ross (themes, 0.8.0). A theme is the look of a reel, laid over brand.json: fonts, caption look, title look, card
// shapes. The brand's own colours and identity stay as they are.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { ff, py, run, scripts, skill, skipReason, tmp } from "./reel-helpers.mjs";

const NAMES = ["editorial", "bold", "handwritten", "whimsical", "minimal", "lamplight", "chrome-pop"];
const BRAND = { name: "Test Co", colors: { main: "#112233", pop: "#aabbcc", light: "#fdfdfd" }, sfx: "none",
  fonts: { head: { family: "Georgia", weight: 700 } }, captions: { size: 92, y: 1250 } };

function makeReel(brand = BRAND, edit = {}) {
  const dir = tmp("themes"), reel = path.join(dir, "reel"), home = path.join(dir, "home"), engine = path.join(dir, "engine");
  fs.mkdirSync(reel); fs.mkdirSync(home); fs.mkdirSync(path.join(engine, "sfx"), { recursive: true });
  fs.writeFileSync(path.join(engine, "gsap.min.js"), "/* gsap stand-in for the test */");
  ff(["-f", "lavfi", "-i", "testsrc2=s=270x480:r=30:d=3", "-f", "lavfi", "-i", "sine=f=220:d=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(reel, "master.mp4")]);
  fs.writeFileSync(path.join(home, "brand.json"), JSON.stringify(brand));
  fs.writeFileSync(path.join(reel, "edit.json"), JSON.stringify({ punch: [],
    captions: [{ start: 1.6, end: 2.6, words: [{ text: "one", t: 1.6 }, { text: "clip", t: 2.0, accent: true }] }],
    cards: [{ type: "title", start: 0.2, end: 1.4, text: "five / tools", overline: "for owners" }, { type: "tag", start: 1.6, end: 2.6, text: "step one" }], ...edit }));
  return { reel, home, env: { REELS_HOME: home, REEL_ENGINE: engine } };
}
const build = (c, args = []) => py("build_reel.py", [c.reel, ...args], c.env);
const html = (c) => fs.readFileSync(path.join(c.reel, "proj", "index.html"), "utf8");
const themePy = (code, env) => run("python3", ["-c", `import sys, json; sys.path.insert(0, ${JSON.stringify(scripts)}); import theme\n${code}`], env);

test("the 7 built-in themes are complete: fonts on disk with a licence, nothing that is not styling", { skip: skipReason }, () => {
  for (const n of NAMES) {
    const dir = path.join(skill, "themes", n), t = JSON.parse(fs.readFileSync(path.join(dir, "theme.json"), "utf8"));
    assert.ok(t.name && t.summary, `${n}: name and summary`);
    for (const role of ["head", "body", "accent"]) assert.ok(t.brand.fonts[role]?.file, `${n}: ${role} font`);
    for (const k of Object.keys(t.brand)) assert.ok(!["name", "vocabulary", "deliver_dir", "mix", "enhance"].includes(k), `${n}: a theme does not touch brand.${k}`);
    for (const k of ["main", "pop", "light"]) assert.equal(t.brand.colors?.[k], undefined, `${n}: the brand's own colours stay`);
    assert.doesNotMatch(JSON.stringify(t.css), /<|url\(|@import|expression\(/i, `${n}: css is rules only`);
  }
  const shared = fs.readdirSync(path.join(skill, "themes", "_fonts"));
  for (const f of shared.filter((x) => /\.(ttf|otf|woff2?)$/.test(x))) {
    const fam = f.split(/[-.]/)[0];
    assert.ok(shared.includes(`OFL-${fam}.txt`), `${f} ships with its licence`);
  }
});

test("no theme: the brand is used exactly as written", { skip: skipReason }, () => {
  const c = makeReel();
  const r = build(c);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /^theme:/m);
  assert.match(html(c), /Georgia/);
});

for (const n of NAMES) {
  test(`theme ${n}: builds, brings its fonts, keeps the brand's colours`, { skip: skipReason }, () => {
    const c = makeReel({ ...BRAND, theme: n });
    const r = build(c);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, new RegExp(`^theme: ${n}$`, "m"));
    assert.doesNotMatch(r.stdout, /font file not found/, "the theme's bundled fonts are found");
    const h = html(c), t = JSON.parse(fs.readFileSync(path.join(skill, "themes", n, "theme.json"), "utf8"));
    assert.ok(h.includes(`"${t.brand.fonts.head.family}-head"`), "head font face from the theme");
    assert.doesNotMatch(h, /Georgia-head/, "the theme's font replaces the brand's");
    assert.ok(/#112233|#aabbcc|#fdfdfd/i.test(h), "brand colours are used");
    assert.doesNotMatch(h, /@(main|pop|light|head|body|accent|hand)\b/, "every colour and font token is filled in");
  });
}

test("--theme and edit.json pick a theme for one reel; theme_overrides keeps one thing your own way", { skip: skipReason }, () => {
  const c = makeReel({ ...BRAND, theme: "editorial", theme_overrides: { captions: { size: 40 } } }, { theme: "bold" });
  assert.match(build(c).stdout, /^theme: bold$/m, "edit.json wins over brand.json");
  assert.match(build(c, ["--theme", "whimsical"]).stdout, /^theme: whimsical$/m, "--theme wins over both");
  const r = themePy(`b = theme.load_brand(${JSON.stringify(c.home)}, name="bold"); print(json.dumps({"size": b["captions"]["size"], "case": b["captions"]["case"], "name": b["name"], "cap": b["colors"]["caption"]}))`);
  assert.deepEqual(JSON.parse(r.stdout), { size: 40, case: "sentence", name: "Test Co", cap: "#112233" });
});

test("an unknown theme falls back to the brand with a warning; a theme folder in ~/reels/themes wins over the built-in one", { skip: skipReason }, () => {
  const c = makeReel({ ...BRAND, theme: "nope" });
  const r = build(c);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /warning: theme 'nope' not found/);
  const mine = path.join(c.home, "themes", "bold"); fs.mkdirSync(mine, { recursive: true });
  fs.writeFileSync(path.join(mine, "theme.json"), JSON.stringify({ name: "My bold", brand: { captions: { size: 33 } }, css: ['.cap { color: @pop; }<script>x</script>'] }));
  const out = themePy(`b = theme.load_brand(${JSON.stringify(c.home)}, name="bold"); print(b["captions"]["size"]); print(theme.css_for(b, {"head": "'X'"}))`);
  assert.match(out.stdout, /^33$/m);
  assert.match(out.stdout, /\.cap \{ color: #aabbcc; \}/);
  assert.doesNotMatch(out.stdout, /<script>/, "tags are stripped from theme css");
  assert.equal(themePy(`print(theme.load_brand(${JSON.stringify(c.home)}, name="../../etc").get("_theme"))`).stdout.trim().split("\n").pop(), "None", "a theme name is a plain folder name");
});

test("minimal theme: one-word lowercase captions low at the left edge, cream caps titles, the hook's spaced line, a red X sticker (0.32.0)", { skip: skipReason }, () => {
  const c = makeReel();
  const r = build(c, ["--theme", "minimal"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const h = html(c);
  assert.match(h, /@font-face \{ font-family: "Instrument Serif-head"; src: url\("fonts\/InstrumentSerif-Regular.ttf"\)/);
  assert.match(h, /@font-face \{ font-family: "Shadows Into Light-accent"/);
  assert.match(h, /\.cap \{ left: 40px; right: auto; max-width: 560px; text-align: left; text-transform: lowercase;/, "captions pinned to the left edge from theme.json, no engine change");
  assert.match(h, /id="c0" class="cap[^"]*" style="top:1180px;[^"]*color:#F3E7C9/, "cream captions (84 px, bold) low on the left, clear of most hair");
  assert.match(h, /\.title \.tl:not\(\.tsub\):not\(\.ol\):not\(\.tlab\) \{ text-transform: uppercase; \}/);
  assert.match(h, /\.title:has\(\.tsub\) \{ top: 150px !important; \}/, "a title with a sub line is the hook, at the top");
  assert.match(h, /class="title"[^>]*top:980px;color:#FFFFFF/, "titles sit over the torso in white, with a dark edge");
  const t = JSON.parse(fs.readFileSync(path.join(skill, "themes", "minimal", "theme.json"), "utf8"));
  assert.equal(t.brand.captions.mode, "word");
  const x = fs.readFileSync(path.join(skill, "themes", "minimal", "red-x.svg"), "utf8");
  assert.match(x, /^<svg[^>]*stroke="#D93A2F"/); assert.doesNotMatch(x, /<script|href=/i);
});

// Added by By Mel Ross (0.40.1). Sound effects start on under every look except one marked quiet (Minimal), and the person's
// own switch (brand.json for every reel, edit.json for one reel) wins in both directions.
test("sound effects: on by default, Minimal starts silent, and the person's switch wins", { skip: skipReason }, () => {
  const sfx = (brand, edit) => {
    const c = makeReel(brand, edit);
    return JSON.parse(themePy(`b = theme.load_brand(${JSON.stringify(c.home)}, ${JSON.stringify(c.reel)}, quiet=True); print(json.dumps(b.get("sfx", "subtle")))`, c.env).stdout.trim().split("\n").pop());
  };
  const { sfx: _drop, ...plain } = BRAND;
  for (const n of NAMES) assert.equal(sfx({ ...plain, theme: n }), n === "minimal" ? "none" : "subtle", `${n} with no choice made`);
  assert.equal(sfx(plain), "subtle", "no look, no choice");
  assert.equal(sfx({ ...plain, theme: "minimal", sfx: "subtle" }), "subtle", "always on beats the quiet look");
  assert.equal(sfx({ ...plain, theme: "minimal" }, { sfx: "subtle" }), "subtle", "on for this reel beats the quiet look");
  assert.equal(sfx({ ...plain, theme: "bold", sfx: "none" }), "none", "always off still holds");
  assert.equal(sfx({ ...plain, theme: "bold" }, { sfx: "none" }), "none", "off for this reel still holds");
  assert.equal(sfx({ ...plain, theme: "bold" }, { theme: "minimal" }), "none", "a reel switched to Minimal starts silent");
});

// Added by By Mel Ross (0.46.0). Cards follow the look: every built-in theme says which font stands in for handwriting, and the
// clean looks draw label strips straight.
test("every built-in theme sets the font and edges its cards use", { skip: skipReason }, () => {
  const want = { bold: ["Inter", "clean"], editorial: ["Lora", "clean"], minimal: ["Inter", "clean"], handwritten: ["Caveat", undefined], whimsical: ["Fredoka", undefined], lamplight: ["Shadows Into Light", "clean"], "chrome-pop": ["Pacifico", "clean"] };
  for (const n of NAMES) {
    const t = JSON.parse(fs.readFileSync(path.join(skill, "themes", n, "theme.json"), "utf8"));
    assert.equal(t.brand.fonts.hand?.family, want[n][0], `${n}: hand font`);
    assert.equal(t.brand.paper_edges, want[n][1], `${n}: paper edges`);
  }
});

// Added by By Mel Ross (0.46.1). The person's caption choices beat the look's: Bold puts captions on tiles in its own CSS,
// and "no box" picked on the page has to take the tiles away (white words on white tiles could not be read).
test("Bold: caption choices made on the page beat the look's tiles", { skip: skipReason }, () => {
  const plain = makeReel({ ...BRAND, theme: "bold" });
  assert.equal(build(plain).status, 0);
  assert.doesNotMatch(html(plain), /\.cap span:not\(\.acc\)/, "no choice made: the look's tiles stay as they are");
  const off = makeReel({ ...BRAND, theme: "bold" }, { caption_highlight: { words: "#FFFFFF", text: "#112233", bg: "none", box: "none" } });
  assert.equal(build(off).status, 0);
  assert.match(html(off), /\.cap span:not\(\.acc\) \{ background: transparent !important/, "no box behind the words");
  assert.match(html(off), /\.cap \.acc \{ background: transparent !important/, "no box behind the highlighted word");
  const tint = makeReel({ ...BRAND, theme: "bold" }, { caption_highlight: { box: "#EEDDCC", bg: "#334455" } });
  assert.equal(build(tint).status, 0);
  assert.match(html(tint), /\.cap span:not\(\.acc\) \{ background: #EEDDCC !important/i);
  assert.match(html(tint), /\.cap \.acc \{ background: #334455 !important/i);
  const other = makeReel({ ...BRAND, theme: "editorial" }, { caption_highlight: { bg: "none", box: "none" } });
  assert.equal(build(other).status, 0);
  assert.doesNotMatch(html(other), /\.cap span:not\(\.acc\)/, "a look without tiles is left alone");
});

// Added by By Mel Ross (0.46.2). "scale" on a card (the Size buttons on the Edit page) makes it bigger or smaller.
test("a card's scale makes it bigger or smaller in the build", { skip: skipReason }, () => {
  const sizeOf = (c) => Number(/class="tl" style="font-size:(\d+)px/.exec(html(c))[1]);
  const card = (scale) => ({ cards: [{ type: "title", start: 0.2, end: 1.4, text: "five / tools", size: 100, ...(scale ? { scale } : {}) }, { type: "quote", start: 1.6, end: 2.6, text: "a short line", ...(scale ? { scale } : {}) }] });
  const plain = makeReel(BRAND, card()), big = makeReel(BRAND, card(1.3)), small = makeReel(BRAND, card(0.7));
  for (const c of [plain, big, small]) assert.equal(build(c).status, 0);
  assert.equal(sizeOf(plain), 100); assert.equal(sizeOf(big), 130); assert.equal(sizeOf(small), 70);
});

// Added by By Mel Ross (0.48.0, Style Menu C17, C18).
test("C17 and C18: 1 colored character, and handwriting captions that fall back for a capital I", { skip: skipReason }, () => {
  const caps = [{ start: 1.6, end: 2.6, words: [{ text: "Alright^!^", t: 1.6 }, { text: "then", t: 2.0 }] }];
  const one = makeReel({ ...BRAND, captions: { case: "sentence" } }, { captions: caps, cards: [{ type: "title", start: 0.2, end: 1.4, text: "no way^!^" }] });
  assert.equal(build(one).status, 0);
  assert.match(html(one), /<span>Alright<span class="ch1" style="color:[^"]+">!<\/span><\/span>/, "the caption's ! is colored");
  assert.match(html(one), /no way<span class="ch1" style="color:[^"]+">!<\/span>/i, "the title's ! is colored");
  assert.doesNotMatch(html(one), /\^/, "no caret reaches the page");
  const plain = makeReel({ ...BRAND, captions: { case: "sentence" } }, { captions: [{ start: 1.6, end: 2.6, words: [{ text: "Alright!", t: 1.6 }] }], cards: [{ type: "title", start: 0.2, end: 1.4, text: "no way!" }] });
  assert.equal(build(plain).status, 0); assert.doesNotMatch(html(plain), /class="ch1"/, "nothing is colored unless it is asked for");
  const hand = makeReel({ ...BRAND, captions: { case: "sentence", font: "hand", stack: true, reveal: "write" } }, { captions: [{ start: 1.6, end: 2.6, words: [{ text: "AI", t: 1.6 }, { text: "helps", t: 2.0 }] }] });
  assert.equal(build(hand).status, 0);
  const cap = /<div id="c0" class="cap"[^>]*>[\s\S]*?<\/div>/.exec(html(hand))[0];
  assert.match(cap, /^<div id="c0" class="cap" style="[^"]*Caveat/, "the caption is in the hand font");
  assert.match(cap, /<span id="c0w0" style="display:block;line-height:1\.02;font-family:(?!Caveat)[^;]+;[^"]*">AI<\/span>/, "a word with a capital I is set in the body font");
  assert.match(cap, /<span id="c0w1" style="display:block;line-height:1\.02;clip-path[^"]*">helps<\/span>/);
});

// Added by By Mel Ross (0.50.0): the caption look saved on the My style page is laid over the look, and openings stay out of
// the strip Instagram's top bar covers.
test("My style: a saved caption look replaces the look's caption styling; titles and labels stay below Instagram's top bar", { skip: skipReason }, () => {
  const c = makeReel({ ...BRAND, theme: "bold", style: { captions: "C10", opening: "H7" } }, { cards: [{ type: "title", start: 0.2, end: 1.4, text: "five / tools", y: 95 }, { type: "tag", start: 1.6, end: 2.6, text: "step one", y: 130 }] });
  const r = build(c); assert.equal(r.status, 0, r.stdout + r.stderr);
  const h = html(c);
  assert.match(h, /class="cb" style="background:rgba\(0,0,0,\.62\)/, "the dark bar from the caption look");
  assert.match(h, /class="cap capbg" style="[^"]*color:#FFFFFF/, "white words on it, not the look's dark caption color");
  assert.match(h, /\.cap span:not\(\.acc\):not\(\.cb\) \{ background: transparent !important/, "the look's own tiles are off");
  assert.match(r.stdout, /safe area: 2 graphic\(s\) were moved down to y 240/);
  assert.match(h, /class="title" style="[^"]*top:240px/); assert.match(h, /class="tagw" style="top:240px"/);
  const keep = makeReel({ ...BRAND, safe_top: 0 }, { cards: [{ type: "title", start: 0.2, end: 1.4, text: "five / tools", y: 95 }] });
  assert.equal(build(keep).status, 0); assert.match(html(keep), /class="title" style="[^"]*top:95px/, "safe_top 0 leaves a card where it was put");
  const plain = makeReel({ ...BRAND, theme: "bold" }); assert.equal(build(plain).status, 0); assert.doesNotMatch(html(plain), /:not\(\.cb\)/, "no caption look saved: Bold as it was");
});

// Added by By Mel Ross (0.52.0, Style Menu L28): the full-screen cutaway.
test("cutaway: fills the frame, pushes in to its scale, backs the captions, skips zooms inside it, and leaves the reel's length alone", { skip: skipReason }, () => {
  const caps = [{ start: 0.2, end: 0.9, words: [{ text: "before", t: 0.2 }] }, { start: 1.0, end: 2.4, words: [{ text: "starts", t: 1.0 }, { text: "early", t: 1.8 }] }, { start: 5.2, end: 5.8, words: [{ text: "after", t: 5.2 }] }];   // the 2nd starts before the cutaway and runs into it
  const edit = { captions: caps, punch: [0.4, 1.6, 2.9], cards: [{ type: "cutaway", src: "shots/a.png", start: 1.2, end: 3.0, zoom: 1.12, focus: [0.25, 0.4] }, { type: "cutaway", src: "shots/b.png", start: 3.1, zoom: "out", in: "fade", out: "fade" }] };
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const withPics = (x) => { fs.mkdirSync(path.join(x.reel, "shots"), { recursive: true }); for (const n of ["a", "b"]) fs.writeFileSync(path.join(x.reel, "shots", n + ".png"), PNG);
    ff(["-f", "lavfi", "-i", "testsrc2=s=270x480:r=30:d=6", "-f", "lavfi", "-i", "sine=f=220:d=6", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(x.reel, "master.mp4")]); return x; };   // 6 s, so 2 cutaways fit
  const c = withPics(makeReel(BRAND, edit)), r = build(c); assert.equal(r.status, 0, r.stdout + r.stderr);
  const h = html(c), dur = (x) => Number(/data-duration="([\d.]+)" data-fps/.exec(x)[1]);
  // 1. the card: in "mid" (over the speaker, under the front graphics and captions), covering the frame, focus applied
  const mid = /<div id="mid">([\s\S]*?)<\/div>\s*<div id="front">/.exec(h)[1];
  assert.match(mid, /<div id="k0" class="cutaway" style="position:absolute;inset:0;overflow:hidden;background:#000[^"]*"><img class="cz" src="[^"]+" style="width:100%;height:100%;object-fit:cover;object-position:25% 40%;transform-origin:25% 40%/);
  assert.match(h, /tl\.set\("#k0",\{autoAlpha:1\},1\.2\);tl\.set\("#k0",\{autoAlpha:0\},3(\.0)?\);/, "a straight cut in and out");
  // 2. the zoom runs the whole card and ends at the set scale
  assert.match(h, /tl\.fromTo\("#k0 \.cz",\{scale:1\},\{scale:1\.12,duration:1\.8,ease:"sine\.inOut"\},1\.2\);/);
  assert.match(h, /tl\.fromTo\("#k1 \.cz",\{scale:1\.08\},\{scale:1,duration:2(\.0)?,ease:"sine\.inOut"\},3\.1\);/, "zoom out, and no end means 2 s");
  assert.match(h, /tl\.fromTo\("#k1",\{autoAlpha:0\},\{autoAlpha:1,duration:0\.15,ease:"none"\},3\.1\);tl\.to\("#k1",\{autoAlpha:0,duration:0\.15,ease:"none"\},4\.9\d*\);/, "fade is 0.15 s each way");
  // 3. camera zooms inside a cutaway are skipped; the one before it stays
  assert.equal((h.match(/tl\.to\("#cam,#trail"/g) || []).length, 1); assert.match(h, /tl\.to\("#cam,#trail",\{[^}]*\},0\.4\)/); assert.match(r.stdout, /2 camera zoom\(s\) that landed inside a cutaway were skipped/);
  // 4. captions over it get the dark backing; the one before it doesn't
  assert.match(h, /<div id="c1" class="cap capbg"[^>]*><span class="cb" style="background:rgba\(17,17,17,\.66\)/); assert.doesNotMatch(h, /<div id="c0" class="cap capbg"/); assert.doesNotMatch(h, /<div id="c2" class="cap capbg"/, "a caption after the cutaways is left as it was");
  const off = withPics(makeReel({ ...BRAND, cutaway_captions: false }, edit)); assert.equal(build(off).status, 0); assert.doesNotMatch(html(off), /class="cap capbg"/, "brand.json can turn the backing off");
  // 5. the reel's length and its 1 audio track are the same with and without the cutaways
  const plain = withPics(makeReel(BRAND, { captions: caps, punch: [0.4, 1.6, 2.9], cards: [] })); assert.equal(build(plain).status, 0);
  assert.equal(dur(h), dur(html(plain))); const aud = (x) => (x.match(/data-has-audio="true"/g) || []).length; assert.equal(aud(h), aud(html(plain)));
  assert.doesNotMatch(mid, /data-has-audio/, "a cutaway carries no sound of its own");
});

// Added by By Mel Ross (0.56.0): outlines, set once on the My style page (brand.json "outlines"). A key that is there
// wins over the look; a missing key leaves titles to the look and captions without one.
test("outlines: on or off for titles and captions, with an edge that is the opposite of the text's lightness", { skip: skipReason }, () => {
  const page = (brand) => { const c = makeReel(brand); const r = build(c); assert.equal(r.status, 0, r.stdout + r.stderr); return fs.readFileSync(path.join(c.reel, "proj", "index.html"), "utf8"); };
  const title = (html) => (html.match(/<div class="tl[^>]*>five/) || [""])[0];
  const none = page({ ...BRAND, theme: "bold" }); assert.doesNotMatch(none, /\.cap, \.cap \.acc \{ -webkit-text-stroke/); assert.doesNotMatch(title(none), /text-stroke:\d+px #/, "Bold has no title outline of its own");
  const on = page({ ...BRAND, theme: "bold", outlines: { titles: true, captions: true } });
  assert.match(on, /\.cap, \.cap \.acc \{ -webkit-text-stroke: 8px #(141414|FFFFFF); paint-order: stroke fill; \}/); assert.match(title(on), /-webkit-text-stroke:\d+px #(141414|FFFFFF);paint-order:stroke fill/, "the setting wins over the look");
  const off = page({ ...BRAND, outlines: { titles: false } }); assert.doesNotMatch(title(off), /text-stroke:\d+px #/, "off removes the white outline a brand with no look gets");
  const plain = page({ ...BRAND }); assert.match(title(plain), /-webkit-text-stroke:\d+px #FFFFFF/, "with nothing saved, a brand with no look keeps its white outline");
  const light = page({ ...BRAND, colors: { ...BRAND.colors, caption: "#FFFFFF" }, outlines: { captions: true } }), dark = page({ ...BRAND, colors: { ...BRAND.colors, caption: "#141414" }, outlines: { captions: true } });
  assert.match(light, /\.cap, \.cap \.acc \{ -webkit-text-stroke: 8px #141414/); assert.match(dark, /\.cap, \.cap \.acc \{ -webkit-text-stroke: 8px #FFFFFF/);
});

// Added by By Mel Ross (0.58.0): the Lamplight look, its 3 new graphics (which work in any look), and a color of its own
// for 1 look (brand.json "look_colors").
test("Lamplight: white words with no box, orange serif highlights, dark gradients, 1 big italic word; statement, search and formula cards; a look's own accent", { skip: skipReason }, () => {
  const page = (brand, cards) => { const c = makeReel(brand); if (cards) { const e = JSON.parse(fs.readFileSync(path.join(c.reel, "edit.json"), "utf8")); e.cards = cards; fs.writeFileSync(path.join(c.reel, "edit.json"), JSON.stringify(e)); }
    const r = build(c); assert.equal(r.status, 0, r.stdout + r.stderr); return fs.readFileSync(path.join(c.reel, "proj", "index.html"), "utf8"); };
  const cards = [{ id: "t1", type: "title", start: 0.1, end: 0.19, text: "five / tools" }, { id: "s1", type: "statement", start: 0.2, end: 1.4, over: "remember:", text: "a bold line", accent: "big line / second line" },
    { id: "q1", type: "search", start: 1.5, end: 2.4, text: "how to start", note: "a short note" }, { id: "f1", type: "formula", start: 2.5, end: 3.4, parts: ["one", "two", "three"], done: 2 }];
  const html = page({ ...BRAND, theme: "lamplight" }, cards);
  // after 0.61.4: the orange, the serif highlight, the bold title ending and the gradients are the look's own settings (a "look" block), not CSS and not brand colors
  assert.doesNotMatch(html, /\.cap span[^{]*\{[^}]*background: #/, "no box or bar behind the caption words"); assert.match(html, /\.cap \.acc \{[^}]*font-size: 1\.45em !important/, "the highlighted word is a little larger");
  assert.match(html, /#back::before \{[^}]*linear-gradient\(to bottom, rgba\(0,0,0,0\.66\) 0%/, "dark gradients at the top and bottom");
  assert.match(html, /<span class="acc"[^>]*font-style:italic[^>]*color:#F08A4B/, "highlighted word: serif italic, bright orange"); assert.match(html, /<div class="tl tla" style="[^"]*color:#F08A4B/, "the title's last line is bright orange");
  assert.match(html, /<div id="c0" class="cap[^"]*" style="[^"]*color:#FFFFFF/, "white caption words");
  assert.match(html, /\.cap span\.acc:only-child \{[^}]*font-size: 3\.1em !important/, "1 accent word alone is drawn big"); assert.match(html, /Poppins/); assert.match(html, /Instrument Serif/);
  assert.match(html, /<div id="[^"]+" class="stmt"><div class="stin"><div class="so"[^>]*>remember:<\/div><div class="st"[^>]*>a bold line<\/div><div class="sa"[^>]*>big line<\/div><div class="sa"[^>]*>second line<\/div>/i);
  assert.match(html, /<div id="[^"]+" class="srw"[^>]*><div class="srb"><i class="srg"><\/i><span class="srt"[^>]*>how to start<\/span><\/div><div class="srn"[^>]*>a short note<\/div>/);
  assert.equal((html.match(/class="fmc on"/g) || []).length, 2, "2 parts filled"); assert.equal((html.match(/class="fmc"/g) || []).length, 1, "1 still dashed"); assert.match(html, /content: "\\2713"/, "a real check mark in the CSS");
  const plain = page({ ...BRAND }, cards); assert.match(plain, /class="stmt"/, "the 3 graphics work with no look picked"); assert.doesNotMatch(plain, /#back::before/);
  const pop = (h) => (h.match(/class="sa" style="[^"]*color:(#[0-9A-Fa-f]{6})/) || [])[1];
  const own = page({ ...BRAND, theme: "lamplight", look_colors: { lamplight: { pop: "#F2A541", light: "nope" } } }, cards), other = page({ ...BRAND, theme: "bold", look_colors: { lamplight: { pop: "#F2A541" } } }, cards);
  assert.equal(pop(own), "#F2A541", "this look takes its own accent"); assert.equal(pop(other), pop(plain), "another look keeps the brand's"); assert.equal(pop(html), pop(plain));
  const fonts = path.join(skill, "themes", "_fonts"); for (const f of ["Poppins-Bold.ttf", "Poppins-SemiBold.ttf", "InstrumentSerif-Italic.ttf", "OFL-Poppins.txt", "OFL-InstrumentSerif.txt"]) assert.ok(fs.existsSync(path.join(fonts, f)), f + " ships with its licence");
});

// after 0.61.4: Lamplight's orange is the look's default (theme.json "look"), never a brand or theme color, so a color picked on
// My style (the Highlight color dots write look.title_accent.color and look.caption_accent.color to brand.json) wins in every look.
test("Lamplight's orange is a default: the My style Highlight color beats it, the brand's colors stay the brand's, and the old name still opens it", { skip: skipReason }, () => {
  const load = (brand) => { const c = makeReel(brand); const r = themePy(`print(json.dumps(theme.load_brand(${JSON.stringify(c.home)}, ${JSON.stringify(c.reel)}, quiet=True)))`, c.env); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  const t = JSON.parse(fs.readFileSync(path.join(skill, "themes", "lamplight", "theme.json"), "utf8"));
  assert.equal(t.look.title_accent.color, "#F08A4B"); assert.equal(t.look.caption_accent.color, "#F08A4B"); assert.equal(t.look.caption_accent.box, "none");
  for (const k of ["main", "pop", "light", "caption_accent"]) assert.equal(t.brand.colors?.[k], undefined, "no orange written into the colors: " + k);
  assert.equal(t.colors, undefined); assert.ok(!fs.existsSync(path.join(skill, "themes", "lamplight-bold")), "only 1 Lamplight");
  const base = { ...BRAND, theme: "lamplight" };
  const d = load(base); assert.equal(d.look.title_accent.color, "#F08A4B"); assert.equal(d.look.caption_accent.color, "#F08A4B"); assert.equal(d.colors.pop, "#aabbcc", "the brand's accent is still the brand's"); assert.equal(d.colors.caption_accent, "#F08A4B");
  const mine = load({ ...base, look: { title_accent: { color: "#99C5C4" }, caption_accent: { color: "#99C5C4" } } });
  assert.equal(mine.look.title_accent.color, "#99C5C4", "My style's pick wins over the look's default"); assert.equal(mine.look.caption_accent.color, "#99C5C4"); assert.equal(mine.colors.caption_accent, "#99C5C4"); assert.equal(mine.colors.pop, "#aabbcc");
  assert.equal(mine.look.title_accent.font, "head", "only the color was replaced"); assert.equal(mine.look.caption_accent.italic, true);
  const old = load({ ...BRAND, theme: "lamplight-bold" }); assert.equal(old.look.caption_accent.color, "#F08A4B", "the old name opens Lamplight"); assert.equal(old._theme.name.toLowerCase(), "lamplight");
  for (const th of ["bold", "minimal", "whimsical", "editorial", "handwritten"]) { const o = load({ ...BRAND, theme: th, look: { title_accent: { color: "#F6E27A" }, caption_accent: { color: "#F6E27A" } } }); assert.equal(o.look.title_accent.color, "#F6E27A", th); assert.equal(o.look.caption_accent.color, "#F6E27A", th); assert.equal(o.colors.caption_accent, "#F6E27A", th); }
});

test("My style: the Highlight color row sits under Overall look with 10 named dots, and the per-part rows are under a closed Fine-tune", () => {
  const page = fs.readFileSync(path.join(skill, "review", "my-style.html"), "utf8");
  const at = (t) => { const i = page.indexOf(t); assert.ok(i >= 0, t); return i; };
  assert.ok(at('aria-label="Overall look"') < at('id="swatches"') && at('id="swatches"') < at("<b>Colors</b>"), "Highlight color is directly under Overall look");
  const want = [["#F6E27A", "Butter yellow"], ["#F08A4B", "Bright orange"], ["#99C5C4", "Pastel Turquoise"], ["#DBE5A9", "Grossular Green"], ["#FFCDB6", "Peach Mousse"], ["#D8A0C3", "Pastel Lavender"], ["#B7D1EA", "Nantucket Breeze"], ["#D2B3D5", "Taffy Butter"], ["#B5C38E", "Margarita"], ["#FCCCDC", "Flushing Pink"]];
  assert.deepEqual(JSON.parse(page.match(/const SWATCHES = (\[\[.*?\]\]);/)[1]), want, "10 colors, in this order");
  assert.ok(page.includes('"As the look has it"')); assert.match(page, /setAttribute\("aria-label", name\)/); assert.match(page, /aria-checked/);
  const fine = at('<details class="fine" id="fine">'), end = at("</details>"); assert.doesNotMatch(page.slice(fine, fine + 40), / open/, "closed by default");
  for (const id of ['id="lk-title_accent"', 'id="lk-caption_accent"']) assert.ok(at(id) > fine && at(id) < end, id + " is inside Fine-tune");
  assert.ok(at('id="colors"') < fine && at('id="captions"') < fine && at('id="opening"') < fine, "Colors, Captions and Opening stay above");
  assert.match(page, /for \(const grp of \["title_accent", "caption_accent"\]\)/, "one tap sets both parts");
});

// after 0.62.0: a pale picked color gets a dark edge on its own (title ending and highlighted words), even with Outlines off; the
// default orange, a dark pick, and an Outlines "off" choice are left as they were. Minimal's highlighted word is heavy with a dark edge.
test("a pale Highlight color gets a dark edge by itself; orange and dark picks do not; Outlines off is respected", { skip: skipReason }, () => {
  const page = (brand) => { const c = makeReel(brand); const e = JSON.parse(fs.readFileSync(path.join(c.reel, "edit.json"), "utf8")); e.cards = [{ type: "title", start: 0.1, end: 1.4, text: "five / tools" }]; fs.writeFileSync(path.join(c.reel, "edit.json"), JSON.stringify(e));
    const r = build(c); assert.equal(r.status, 0, r.stdout + r.stderr); return fs.readFileSync(path.join(c.reel, "proj", "index.html"), "utf8"); };
  const look = (hex) => ({ title_accent: { color: hex }, caption_accent: { color: hex } });
  const tla = (h) => h.match(/<div class="tl tla" style="([^"]*)"/)?.[1] || "", acc = (h) => h.match(/<span class="acc[^"]*" style="([^"]*)"/)?.[1] || "";
  for (const th of ["lamplight", "minimal", "bold", "whimsical"]) {
    const pale = page({ ...BRAND, theme: th, look: look("#F6E27A") });
    assert.match(tla(pale), /-webkit-text-stroke:\.05em rgba\(25,22,18,\.8\);paint-order:stroke fill/, th + ": pale title ending");
    const a = acc(pale); if (/color:#F6E27A/i.test(a)) assert.match(a, /-webkit-text-stroke:\.07em rgba\(25,22,18,\.8\)/, th + ": pale highlighted word"); else assert.equal(th, "bold", "only Bold keeps its own tile color for the highlighted word");
    const orange = page({ ...BRAND, theme: th, look: look("#F08A4B") }); assert.doesNotMatch(tla(orange), /text-stroke/, th + ": orange is left alone"); assert.doesNotMatch(acc(orange), /text-stroke/);
    const off = page({ ...BRAND, theme: th, look: look("#F6E27A"), outlines: { titles: false, captions: false } }); assert.doesNotMatch(tla(off), /text-stroke/, th + ": Outlines off"); assert.doesNotMatch(acc(off), /text-stroke/);
  }
  const plain = page({ ...BRAND, theme: "minimal" }); assert.doesNotMatch(tla(plain), /text-stroke/, "no pick, nothing added");
  assert.match(plain, /\.cap \.acc \{[^}]*font-weight: 800 !important; -webkit-text-stroke: \.07em rgba\(25,22,18,\.8\); paint-order: stroke fill/, "Minimal's highlighted word is heavy with a dark edge");
});
