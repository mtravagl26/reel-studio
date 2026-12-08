// Added by By Mel Ross (0.63.0). The Chrome Pop look and the chrome card: word-by-word lime captions, a chrome balloon word that
// pops in below the chin while the caption line steps aside, the free SVG chrome by default, an OpenAI PNG only with a key
// (made once and reused), and a key that is never written anywhere. These tests never call OpenAI.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { ff, py, run, scripts, skill, skipReason, tmp } from "./reel-helpers.mjs";

// no test here may reach OpenAI, even on a machine that has a key set
const SAFE = { OPENAI_API_KEY: "", REEL_CHROME_OFFLINE: "1" };
const BRAND = { name: "Test Co", colors: { main: "#112233", pop: "#aabbcc", light: "#fdfdfd" }, sfx: "none", theme: "chrome-pop" };

function makeReel(brand = BRAND, edit = {}) {
  const dir = tmp("chrome"), reel = path.join(dir, "reel"), home = path.join(dir, "home"), engine = path.join(dir, "engine");
  fs.mkdirSync(reel); fs.mkdirSync(home); fs.mkdirSync(path.join(engine, "sfx"), { recursive: true });
  fs.writeFileSync(path.join(engine, "gsap.min.js"), "/* gsap stand-in for the test */");
  ff(["-f", "lavfi", "-i", "color=c=0x556070:s=270x480:r=30:d=6", "-f", "lavfi", "-i", "sine=f=220:d=6", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(reel, "master.mp4")]);
  fs.writeFileSync(path.join(home, "brand.json"), JSON.stringify(brand));
  fs.writeFileSync(path.join(reel, "edit.json"), JSON.stringify({ punch: [],
    captions: [
      { start: 0.3, end: 1.6, words: [{ text: "say", t: 0.3 }, { text: "it", t: 0.6 }, { text: "your", t: 0.9 }, { text: "way", t: 1.2, accent: true }] },
      { start: 1.7, end: 2.9, words: [{ text: "and", t: 1.7 }, { text: "then", t: 2.0 }, { text: "it", t: 2.3 }, { text: "pops", t: 2.6 }] },
      { start: 3.0, end: 3.8, words: [{ text: "right", t: 3.0 }, { text: "here", t: 3.4 }] },
      { start: 4.4, end: 5.6, words: [{ text: "after", t: 4.4 }, { text: "that", t: 4.9 }] },
    ],
    cards: [{ type: "chrome", text: "wow", start: 2.4 }], ...edit }));
  return { reel, home, env: { REELS_HOME: home, REEL_ENGINE: engine, ...SAFE } };
}
const build = (c, env = {}) => py("build_reel.py", [c.reel], { ...c.env, ...env });
const page = (c) => fs.readFileSync(path.join(c.reel, "proj", "index.html"), "utf8");
const chromePy = (code, env = {}) => run("python3", ["-c", `import sys, json; sys.path.insert(0, ${JSON.stringify(scripts)}); import chrome_word as cw\n${code}`], { ...SAFE, ...env });

test("Chrome Pop: the look's fonts ship with their licences; Lora Italic captions in pale lime, a heavy rounded lime highlight, word by word", { skip: skipReason }, () => {
  const t = JSON.parse(fs.readFileSync(path.join(skill, "themes", "chrome-pop", "theme.json"), "utf8"));
  assert.equal(t.name, "Chrome Pop");
  assert.equal(t.brand.colors.caption, "#E6F5A0"); assert.equal(t.look.caption_accent.color, "#D7F25A", "the lime is the look's default, not a brand color");
  assert.equal(t.brand.colors.pop, undefined); assert.equal(t.brand.captions.reveal, "pop"); assert.equal(t.brand.captions.y, 1560);
  const fonts = path.join(skill, "themes", "_fonts");
  for (const f of ["Lora-Italic.ttf", "OFL-Lora.txt", "Nunito-Black.ttf", "OFL-Nunito.txt", "Pacifico-Regular.ttf", "OFL-Pacifico.txt"]) assert.ok(fs.existsSync(path.join(fonts, f)), f);
  assert.match(fs.readFileSync(path.join(fonts, "OFL-Nunito.txt"), "utf8"), /SIL Open Font License, Version 1\.1/);
  assert.ok(fs.existsSync(path.join(skill, "assets", "theme-thumbs", "chrome-pop.jpg")), "a picture for the My style page");

  const c = makeReel();
  const r = build(c); assert.equal(r.status, 0, r.stdout + r.stderr);
  const h = page(c);
  assert.match(h, /@font-face \{ font-family: "Lora-body"; src: url\("fonts\/Lora-Italic.ttf"\)/);
  assert.match(h, /@font-face \{ font-family: "Nunito-accent"; src: url\("fonts\/Nunito-Black.ttf"\)/);
  assert.match(h, /<div id="c0" class="cap[^"]*" style="top:1560px;[^"]*color:#E6F5A0/, "pale lime captions, lower centre");
  assert.match(h, /<span id="c0w3" class="acc"[^>]*font-weight:900[^>]*color:#D7F25A[^>]*>way</, "the highlighted word: heavy, bright lime");
  for (let k = 0; k < 4; k++) assert.match(h, new RegExp(`tl\\.set\\("#c0w${k}",\\{autoAlpha:1\\},${[0.3, 0.6, 0.9, 1.2][k]}\\);tl\\.fromTo\\("#c0w${k}",\\{y:10,scale:\\.92\\}`), `word ${k} pops in at its moment`);
});

test("chrome card: pops 0 -> 110% -> 100% with a wobble, floats, pops out; below the chin; the caption line steps aside", { skip: skipReason }, () => {
  const c = makeReel();
  const r = build(c); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /chrome word "wow" at 2\.40 s: css/, "no key: the free chrome");
  const h = page(c);
  const m = h.match(/<div id="(k\d+)" class="chrome" style="left:(\d+)px;top:(\d+)px;width:(\d+)px;height:(\d+)px">/);
  assert.ok(m, "the chrome word is on the page");
  const [, id, left, top, w, hh] = m.map((x, i) => (i > 1 ? Number(x) : x));
  assert.ok(top >= 1100 + 20, "below where a talking head's chin usually is"); assert.ok(top + hh <= 1700, "above Instagram's buttons");
  assert.equal(left * 2 + w, 1080, "centred");
  assert.match(h, new RegExp(`tl\\.set\\("#${id}",\\{autoAlpha:1,scale:0,rotation:-12\\},2\\.3333\\);tl\\.to\\("#${id}",\\{scale:1\\.10,rotation:-1,duration:0\\.15`), "starts just before the word, overshoots to 110%");
  assert.match(h, new RegExp(`tl\\.to\\("#${id}",\\{scale:1\\.0,rotation:-4,duration:0\\.10,ease:"sine\\.inOut"\\}`), "settles to 100% in 0.1 s (0.25 s in all)");
  assert.match(h, new RegExp(`tl\\.to\\("#${id}",\\{y:"-=10"[^}]*yoyo:true,repeat:1\\}`), "floats");
  assert.match(h, new RegExp(`tl\\.to\\("#${id}",\\{scale:0,autoAlpha:0,duration:0\\.12`), "pops out");
  assert.match(h, /\.chrome \{[^}]*filter: drop-shadow\(0 16px 26px rgba\(0,0,0,\.38\)\)/, "soft drop shadow");
  assert.match(h, /<svg class="chw"[^>]*>.*<feDiffuseLighting.*<feSpecularLighting.*<text[^>]*font-family="(?:'|&#x27;)Chrome Pacifico[^>]*>wow<\/text><\/svg>/s, "the free chrome: lit SVG letters");
  assert.match(h, /@font-face \{ font-family: "Chrome Pacifico"; src: url\("fonts\/Pacifico-Regular.ttf"\)/);
  // captions: the line showing when the word pops in is cleared then; the line that starts under it is left out (too little left after it)
  assert.match(h, /tl\.set\("#c1",\{autoAlpha:1\},1\.7\);tl\.to\("#c1",\{autoAlpha:0,duration:0\.06\},2\.3\);/, "cleared as the word pops in (faded out by 2.35 s)");
  assert.doesNotMatch(h, /id="c2"/, "a line under the word is not drawn");
  assert.match(h, /id="c3"/, "captions come back after it");
  assert.doesNotMatch(h, /<\s*script[^>]*src=["']https?:/i, "nothing is loaded from the internet");
});

test("chrome card: a word already made (OpenAI or your own PNG) is used; a short word is not blown up; any look can use it", { skip: skipReason }, () => {
  const c = makeReel({ ...BRAND, theme: "bold" });
  const name = chromePy(`print(cw.cache_name("wow"))`).stdout.trim();
  fs.mkdirSync(path.join(c.home, "chrome-words"));
  ff(["-f", "lavfi", "-i", "color=c=white@0.0:s=600x200,format=rgba", "-vf", "drawbox=x=40:y=40:w=520:h=120:color=white@1:t=fill", "-frames:v", "1", path.join(c.home, "chrome-words", name)]);
  const r = build(c); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /chrome word "wow" at 2\.40 s: OpenAI/, "the made word is reused, no key needed");
  assert.ok(fs.existsSync(path.join(c.reel, "chrome", "wow.png")), "kept with the reel too");
  assert.match(page(c), /<div id="k\d+" class="chrome"[^>]*width:860px;height:286px"><img class="chi" src="img\/\d+_wow.png"/);
  const own = makeReel(BRAND, { cards: [{ type: "chrome", text: "yes", start: 2.4, src: path.join(c.home, "chrome-words", name), w: 300 }] });
  assert.match(build(own).stdout, /chrome word "yes" at 2\.40 s: your picture/);
  const css = makeReel({ ...BRAND, chrome: { engine: "css" } }); fs.mkdirSync(path.join(css.home, "chrome-words")); fs.copyFileSync(path.join(c.home, "chrome-words", name), path.join(css.home, "chrome-words", name));
  assert.match(build(css).stdout, /chrome word "wow" at 2\.40 s: css/, "engine css never uses an OpenAI word");
});

test("the OpenAI key: read from the environment or a key file outside the repo, never written anywhere; the preview never spends", { skip: skipReason }, () => {
  const dir = tmp("chrome-key"), kf = path.join(dir, ".env");
  fs.writeFileSync(kf, "OTHER=1\nexport OPENAI_API_KEY='test-not-a-key-123'\n");
  assert.equal(chromePy(`print(cw.find_key({"key_file": ${JSON.stringify(kf)}}))`).stdout.trim(), "test-not-a-key-123");
  assert.equal(chromePy(`print(cw.find_key({}))`).stdout.trim(), "None");
  assert.equal(chromePy(`print(cw.find_key({}))`, { OPENAI_API_KEY: "from-env" }).stdout.trim(), "from-env");
  assert.equal(chromePy(`print(cw.settings({"chrome": {"engine": "rocket"}})["engine"])`).stdout.trim(), "auto", "an unknown engine is auto");
  const c = makeReel({ ...BRAND, chrome: { key_file: kf } });
  const r = build(c); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /REEL_CHROME_OFFLINE=1, so no OpenAI call; drawn with the free css chrome/);
  const all = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of all(c.reel)) assert.ok(!fs.readFileSync(f).includes("test-not-a-key-123"), `the key is not in ${path.relative(c.reel, f)}`);
  assert.ok(!(r.stdout + r.stderr).includes("test-not-a-key-123"), "nor in the build log");
  const pv = makeReel({ ...BRAND, chrome: { key_file: kf } });
  const rp = build(pv, { REEL_CHROME_OFFLINE: "", REEL_PROJ_DIR: path.join(pv.reel, "preview-proj") });
  assert.equal(rp.status, 0, rp.stdout + rp.stderr);
  assert.match(rp.stdout, /the preview uses the free css chrome; the build makes the OpenAI one \(about \$0\.20\)/, "the live preview never calls OpenAI");
});

test("keying a green-background word to a see-through PNG cropped to the word", { skip: skipReason }, () => {
  const dir = tmp("chrome-green"), src = path.join(dir, "raw.png"), out = path.join(dir, "out.png");
  ff(["-f", "lavfi", "-i", "color=c=0x00FF00:s=600x400", "-vf", "drawbox=x=200:y=150:w=200:h=100:color=0xD0D0E0:t=fill", "-frames:v", "1", src]);
  const r = py("chrome_word.py", ["key", src, out]); assert.equal(r.status, 0, r.stdout + r.stderr);
  const p = run("ffprobe", ["-v", "error", "-show_entries", "stream=width,height,pix_fmt", "-of", "csv=p=0", out]).stdout.trim().split(",");
  assert.ok(Number(p[0]) < 300 && Number(p[1]) < 200, "cropped to the word, with a margin: " + p.join(","));
  assert.match(p[2], /rgba|ya/, "see-through");
});

test("chrome_word.py sends nothing anywhere but OpenAI's image request, and only from generate()", () => {
  const src = fs.readFileSync(path.join(scripts, "chrome_word.py"), "utf8");
  assert.deepEqual([...new Set(src.match(/https?:\/\/[^\s"')]+/g))].sort(), ["https://api.openai.com/v1/images/generations", "https://openai.com/api/pricing/"]);
  assert.equal((src.match(/urlopen\(/g) || []).length, 1, "one network call");
  assert.doesNotMatch(src, /sk-[A-Za-z0-9]{10,}/, "no key in the code");
});
