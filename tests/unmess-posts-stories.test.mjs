// Added by By Mel Ross (0.59.0). Unmess Posts stories: text stays readable and inside Instagram's safe zone, and a
// sticker box never sits on the text or the footer, with lines written the way Claude writes them.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { app, chrome, browser, sleep } from "./unmess-posts-helpers.mjs";

const require = createRequire(import.meta.url);
require(path.join(app, "public", "story-engine.js"));
const CS = globalThis.CS;
const brand = JSON.parse(fs.readFileSync(path.join(app, "sample-brands", "harbor-co", "brand.json"), "utf8"));

const stories = [
  { type: "teaser", kicker: "New reel", headline: "Fifteen minutes on Friday saves a whole day at month end." },
  { type: "point", kicker: "Remember", headline: "Reconcile every Friday, not once a month." },
  { type: "poll", kicker: "Quick poll", headline: "Do you reconcile your books every single week, or do you wait for month end?", options: "Every week / Month end" },
  { type: "ask", kicker: "Before you go", headline: "Save this for your next Friday close", body: "It takes 15 minutes. Set a reminder now and future you will thank you." },
  { type: "ask", kicker: "Next step", headline: "Book a free call at harborco.example", sticker: "link" },
  { type: "ask", kicker: "Want it?", headline: "Get the Friday close checklist", keyword: "FRIDAY", body: "DM me the word and I'll send it.", sticker: "link" },
];

test("stories: the safe zone is the band Instagram leaves clear", () => {
  assert.deepEqual(CS.SAFE, [250, 1580]);
  for (const s of stories) assert.match(CS.renderStory(s, { brand, assetBase: "", index: 1 }), /data-f="headline"/);
});

test("stories: lines stay readable, inside the safe zone, and sticker boxes clear the text and footer", { skip: chrome ? false : "needs Chrome" }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "unmess-posts-stories-"));
  const b = await browser(1080, 1920);
  try {
    for (const [k, s] of stories.entries()) {
      for (const look of ["paper", "clean", "bold"]) {
        const f = path.join(dir, `s${k}-${look}.html`);
        fs.writeFileSync(f, CS.renderStory(s, { brand: { ...brand, look }, assetBase: "", index: k + 1 }));
        await b.nav("file://" + f);
        await b.waitFor("document.body.dataset.fit==='1'", 10); await sleep(300); await b.ev("window.__fit()");
        const m = await b.ev(`(() => {
          const r = (e) => { const x = e.getBoundingClientRect(); return { top: x.top, bottom: x.bottom }; };
          const h = document.querySelector('.h'), foot = document.querySelector('.foot'), mark = document.querySelector('.mark');
          const textBottom = (e) => e.getBoundingClientRect().top + (parseFloat(e.style.paddingTop) || 0) + (+e.dataset.th || e.offsetHeight);
          const texts = [...document.querySelectorAll('[data-f]')].filter((e) => !mark || !mark.contains(e));
          return { fs: parseFloat(h.style.fontSize), wide: texts.some((e) => e.scrollWidth > e.clientWidth + 2), over: document.body.dataset.over,
            foot: r(foot), mark: mark && r(mark), above: mark ? Math.max(...texts.filter((e) => e.getBoundingClientRect().top < mark.getBoundingClientRect().top).map(textBottom)) : 0 };
        })()`);
        const name = `${s.type} ${k + 1} (${look})`;
        assert.ok(m.fs >= 50, `${name}: headline is readable (${m.fs}px)`);
        assert.equal(m.wide, false, `${name}: no word is cut off at the side`);
        assert.equal(m.over, "0", `${name}: text inside y 250 to 1580`);
        if (m.mark) {
          assert.ok(m.mark.bottom <= m.foot.top - 10, `${name}: sticker box clears the footer (${m.mark.bottom} vs ${m.foot.top})`);
          assert.ok(m.mark.top >= m.above + 10, `${name}: sticker box clears the text above it (${m.mark.top} vs ${m.above})`);
        }
      }
    }
  } finally { b.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
