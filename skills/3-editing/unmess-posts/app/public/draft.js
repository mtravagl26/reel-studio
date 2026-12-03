// Added by By Mel Ross (0.59.0). Unmess Posts drafting: the prompt Claude gets, reading its answer, and the no-AI drafts
// for a carousel, a single post and stories. Pure functions, used by the page and by cli.js, so both draft the same way.
// Needs engine.js loaded first (CS.sentences, CS.words, CS.plain).
(function (g) {
  const CS = () => g.CS;
  const TYPES = { cover: 1, keyword: 1, point: 1, list: 1, screen: 1, quote: 1, cta: 1 };
  const STORY_TYPES = { teaser: 1, point: 1, poll: 1, ask: 1 };
  const LAYOUTS = ["points", "quote", "stat"];
  const ASK = /\b(comment|save|share|follow|dm|click|tap|book|sign up|subscribe|download|grab|link in bio)\b/i;

  function paras(t) { return String(t || "").replace(/\r/g, "").split(/\n\s*\n|\n(?=\s*(?:\d+[.)]|[-•*])\s)/).map(x => x.replace(/^\s*(?:\d+[.)]|[-•*])\s+/, "").replace(/\s+/g, " ").trim()).filter(Boolean); }
  const words12 = t => { const w = CS().plain(t).replace(/\s+/g, " ").trim().split(" "); return w.length <= 12 ? String(t).trim() : w.slice(0, 12).join(" ").replace(/[,;:]$/, "") + "…"; };
  const make = m => { const s = Array.isArray(m) ? m : String(m || "carousel,stories").split(/[\s,]+/); return { carousel: s.includes("carousel"), single: s.includes("single"), stories: s.includes("stories") }; };

  // A = { goal: "saves"|"comments"|"link"|"calls", keyword, get, ask, len: "5-6"|"7-9"|"10" }
  function askSlide(A) {
    if (A.goal === "comments") return { type: "keyword", headline: "Comment the word below", keyword: A.keyword || "YES", body: A.get ? `and I'll send you ${A.get}.` : "" };
    return { type: "cta", headline: { saves: "**Save** this for *later*", link: "Want the *next step*?", calls: "Want a hand with *this*?" }[A.goal] || "**Save** this for *later*", button: A.ask };
  }
  function defaultAsk(goal, handle) {
    return { saves: "Save this for later", link: "Get the next step at " + (handle || "yourwebsite.com"), calls: "Book a free call at " + (handle || "yourwebsite.com"), comments: "" }[goal || "saves"] || "Save this for later";
  }

  // ---------- the prompt ----------
  function carouselPrompt(b, A, script, pics) {
    const n = { "5-6": "5 to 6", "7-9": "7 to 9", "10": "up to 10" }[A.len] || "7 to 9", v = b.voice || {};
    return `You are laying out an Instagram carousel for ${b.name} from their own script.

KEEP THEIR WORDS. Use their sentences and phrasing. Cut and split; do not rewrite, polish or add new claims. Only shorten a sentence when it will not fit on a slide, and keep their wording when you do. Do not invent stories, quotes, numbers or results. If something is missing, write [FILL IN: what is missing].

BRAND VOICE
Tone: ${v.tone || ""}
Rules:
${v.rules || ""}
Never use these words: ${v.avoid || ""}

LAYOUT RULES
- ${n} slides in total.
- Slide 1 is a "cover": the hook in 12 words or fewer, plus an optional one-line "sub".
- One idea per slide. Each "point" slide: a headline of 3 to 8 words and a body of 1 to 3 short sentences, 45 words max for the whole slide.
- Write numbers as digits.
- In headlines, wrap exactly one accent word in *single stars* (italic) and optionally one word in **double stars** (bold).
- Use a "list" slide only when the script lists 3 to 5 short items.
- The last slide is the only ask. Use exactly this ask: ${A.goal === "comments" ? `a "keyword" slide where they comment ${A.keyword || "[KEYWORD]"} to get ${A.get || "[what they get]"}` : `a "cta" slide with button "${A.ask}"`}.
- VISUALS: give each slide a "visual": 1 to 3 plain words for a picture that would make it stronger (for example "calendar", "phone screenshot", "checklist"), or "" when words alone are best. Never invent a logo or a brand mark.
${pics ? `\nPICTURES THEY ADDED (attach one to a slide by adding "image":"PIC1"; screenshots fit "point" or "screen" slides next to the step they show):\n${pics}\n` : ""}
THEIR SCRIPT
"""
${String(script || "").trim()}
"""

Answer with JSON only, no other text:
{"slides":[{"type":"cover","headline":"...","sub":"...","visual":"..."},{"type":"point","headline":"...","body":"...","visual":"..."},{"type":"list","headline":"...","title":"...","items":["..."]},{"type":"screen","headline":"...","body":"...","image":"PIC1"},{"type":"quote","text":"...","by":"${b.name}"},{"type":"cta","headline":"...","button":"..."},{"type":"keyword","headline":"...","keyword":"...","body":"..."}]}`;
  }
  function reelRule(p, title) {
    return p.replace("KEEP THEIR WORDS.", `SOURCE: this is spoken reel text, the transcript of their finished reel "${title}". Tighten it into slides: drop spoken filler, repeats, false starts and "so"/"and" openers, but keep their words and phrasing. One idea per slide. A spoken sign-off like "follow for more" or "comment X" is the ask, not a point.\n\nKEEP THEIR WORDS.`);
  }
  function addStories(p, isReel) {
    const rules = `\nSTORIES (Instagram, 1080x1920)\n- Also write 4 story frames: "teaser" (the hook, announcing the new ${isReel ? "reel" : "post"}), "point" (the one line people should remember), "poll" (a yes/no or this-or-that question their audience can answer, with 2 short options), "ask" (the same single ask as the carousel).\n- One line per frame, about 12 words max. Use their words. A "kicker" is an optional 1 to 3 word label.\n`;
    p = p.replace("\nTHEIR SCRIPT", rules + "\nTHEIR SCRIPT");
    return p.replace(/\]\}\s*$/, `],"stories":[{"type":"teaser","kicker":"New reel","headline":"..."},{"type":"point","kicker":"...","headline":"..."},{"type":"poll","kicker":"Quick poll","headline":"...?","options":"Yes / Not yet"},{"type":"ask","kicker":"...","headline":"...","keyword":"(only for comment-a-word asks)"}]}`);
  }
  function addSingle(p) {
    const rules = `\nSINGLE POST (one image, 1080x1350)\n- Also write 1 single post that stands alone: ONE idea, in their words, about 40 words max in total.\n- Pick the layout that fits the script: "points" (a hook headline plus 3 to 5 short points of 2 to 8 words each), "quote" (one line from the script worth quoting, with "by" their name), or "stat" (one number from the script, "stat" as digits, "label" saying what it counts, "headline" saying why it matters). Only use a number that is in the script.\n- Wrap one accent word of the headline in *single stars*. Add a "visual" hint like the slides, or "".\n`;
    p = p.replace("\nTHEIR SCRIPT", rules + "\nTHEIR SCRIPT");
    return p.replace(/\}\s*$/, `,"single":{"layout":"points","kicker":"...","headline":"...","points":["...","...","..."],"quote":"...","by":"...","stat":"...","label":"...","visual":"..."}}`);
  }
  // The whole prompt for a set of answers: the carousel, plus stories and a single post when asked for.
  function prompt(b, A, script, opts = {}) {
    let p = carouselPrompt(b, A, script, opts.pics || "");
    if (opts.reel) p = reelRule(p, opts.reel);
    const m = make(opts.make);
    if (m.stories) p = addStories(p, !!opts.reel);
    if (m.single) p = addSingle(p);
    return p;
  }

  // ---------- reading the answer ----------
  function answerJson(txt) { const m = String(txt || "").replace(/```json|```/g, "").match(/\{[\s\S]*\}|\[[\s\S]*\]/); if (!m) throw new Error("No JSON in the answer"); return JSON.parse(m[0]); }
  function parseSlides(txt) { const j = answerJson(txt); const a = Array.isArray(j) ? j : j.slides; if (!a || !a.length) throw new Error("No slides in the answer"); return a.filter(s => s && TYPES[s.type]); }
  function parseStories(txt) { try { const j = answerJson(txt); return (j.stories || []).filter(s => s && STORY_TYPES[s.type]).map(s => ({ ...s, headline: words12(String(s.headline || "")) })); } catch { return null; } }
  function parseSingle(txt) { try { const j = answerJson(txt); return j && j.single && typeof j.single === "object" ? singleFinish(j.single) : null; } catch { return null; } }

  // ---------- carousel ----------
  function localSlides(t, A) {
    const C = CS();
    let P = paras(t); if (P.length === 1) { const se = C.sentences(P[0]); P = []; for (let k = 0; k < se.length; k += 2) P.push(se.slice(k, k + 2).join(" ")); }
    if (P.length > 2 && ASK.test(P[P.length - 1])) P.pop();
    const hookSe = C.sentences(P[0] || ""); const hook = (hookSe[0] || P[0] || "").replace(/[.]$/, ""); const rest = hookSe.slice(1).join(" ");
    const hw = hook.split(" "); const out = [{ type: "cover", headline: hw.length > 1 ? hw.slice(0, -1).join(" ") + " *" + hw[hw.length - 1] + "*" : hook, sub: C.words(rest) && C.words(rest) <= 16 ? rest : "" }];
    if (C.words(rest) > 16) P.splice(1, 0, rest);
    const max = ({ "5-6": 6, "7-9": 9, "10": 10 }[A.len] || 9) - 2;
    P.slice(1).slice(0, max).forEach(p => {
      const se = C.sentences(p); let head = se[0] || p, body = se.slice(1).join(" ");
      if (C.words(head) > 9) { const m = head.match(/^(.{8,70}?)[:,—–-]\s+(.+)$/); if (m) { head = m[1]; body = (m[2].charAt(0).toUpperCase() + m[2].slice(1) + " " + body).trim(); } }
      head = head.replace(/[.:]$/, ""); const w = head.split(" "); head = "**" + w[0] + "** " + w.slice(1).join(" ");
      out.push({ type: "point", headline: head, body });
    });
    out.push(askSlide(A)); return out;
  }
  // A draft sometimes opens the body with the headline again. Drop that 1st sentence when it says the same words.
  function dropRepeat(s) {
    if (!s || !s.headline || !s.body) return s;
    const C = CS(), norm = t => C.plain(t).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim(), h = norm(s.headline), se = C.sentences(s.body);
    const first = norm(se[0] || s.body); if (!h || !first) return s;
    const same = first === h || ((first.includes(h) || h.includes(first)) && Math.min(first.length, h.length) / Math.max(first.length, h.length) >= 0.8);
    if (!same) return s;
    return Object.assign({}, s, { body: se.length > 1 ? se.slice(1).join(" ") : "" });
  }
  function enforceAsk(sl, A) {
    sl = (sl || []).map(dropRepeat);
    const asks = sl.filter(s => s.type === "cta" || s.type === "keyword"); const last = asks[asks.length - 1];
    sl = sl.filter(s => !(s.type === "cta" || s.type === "keyword"));
    const mine = askSlide(A); if (last && last.type === mine.type) { mine.headline = last.headline || mine.headline; if (mine.type === "keyword" && last.body && !A.get) mine.body = last.body; }
    sl.push(mine); return sl;
  }

  // ---------- stories ----------
  function askStory(A) {
    if (A.goal === "comments") return { type: "ask", kicker: "Want it?", headline: A.get ? `Get ${A.get}` : "Want the *guide*?", keyword: A.keyword || "YES", body: "DM me the word and I'll send it." };
    if (A.goal === "link" || A.goal === "calls") return { type: "ask", kicker: "Next step", headline: A.ask, sticker: "link" };
    return { type: "ask", kicker: "Before you go", headline: A.ask || "Save the post for *later*" };
  }
  function storiesLocal(script, A, slides, coverPic, isReel) {
    const C = CS(), P = paras(script || ""), se = C.sentences(P.join(" ")), hook = (C.sentences(P[0] || "")[0] || P[0] || "").replace(/[.]$/, "");
    const pts = (slides || []).filter(s => s.type === "point" || s.type === "screen");
    const mid = se.slice(1, -1).filter(x => { const n = C.words(x); return n >= 5 && n <= 12; });
    const key = pts[0] ? C.plain(pts[0].headline) : mid[0] || se[1] || hook;
    return [
      { type: "teaser", kicker: isReel ? "New reel" : "New post", headline: words12(hook), image: coverPic || "" },
      { type: "point", kicker: "The short version", headline: words12(key.replace(/[.]$/, "")) },
      { type: "poll", kicker: "Quick poll", headline: "Have you run into *this*?", options: "Yes / Not yet" },
      askStory(A)
    ];
  }
  function storiesFinish(list, A, coverPic) {
    list = list.slice(0, 6); const t = list.find(s => s.type === "teaser"); if (t && !t.image && coverPic) t.image = coverPic;
    // The ask picked in the questions is always the last story, and the only ask. Claude's own ask story gives its wording
    // (not for a comment keyword, which is used exactly), and a closing story that asks for something else ("save this
    // for later" when the ask is a keyword) is dropped so it can't take the last place.
    const asks = list.filter(s => s.type === "ask"), ai = asks[asks.length - 1], mine = askStory(A);
    list = list.filter(s => s.type !== "ask");
    const asksToo = s => s.type !== "teaser" && s.type !== "poll" && ASK.test(CS().plain([s.headline, s.body].join(" ")));
    while (list.length > 1 && asksToo(list[list.length - 1])) list.pop();
    if (ai) Object.assign(mine, A.goal === "comments" ? {} : { headline: ai.headline || mine.headline }, ai.kicker ? { kicker: ai.kicker } : {});
    list = list.slice(0, 5); list.push(mine);
    return list;
  }

  // ---------- single post ----------
  // { layout: "points"|"quote"|"stat", size: "4:5"|"1:1", kicker, headline, points[], quote, by, stat, label, visual, icon, image }
  function singleFinish(s) {
    s = Object.assign({ layout: "points", kicker: "", headline: "", points: [], quote: "", by: "", stat: "", label: "", visual: "" }, s || {});
    if (!LAYOUTS.includes(s.layout)) s.layout = "points";
    s.points = (Array.isArray(s.points) ? s.points : String(s.points || "").split("\n")).map(x => String(x).trim()).filter(Boolean).slice(0, 5);
    if (s.layout === "stat" && !/\d/.test(String(s.stat))) s.layout = "points";
    if (s.layout === "quote" && !String(s.quote).trim()) s.layout = "points";
    return s;
  }
  function singleLocal(script, A, by) {
    const C = CS(), P = paras(script || ""), se = C.sentences(P.join(" ")), hook = (C.sentences(P[0] || "")[0] || P[0] || "").replace(/[.]$/, "");
    const pts = [];
    P.slice(1).forEach(p => { if (pts.length >= 5 || ASK.test(p)) return; let h = (C.sentences(p)[0] || p).replace(/[.:]$/, ""); const m = h.match(/^(.{8,60}?)[:,—–-]\s+/); if (C.words(h) > 8 && m) h = m[1]; if (C.words(h) > 8) h = h.split(" ").slice(0, 8).join(" ") + "…"; pts.push(h); });
    while (pts.length < 3 && se[pts.length + 1]) { const h = se[pts.length + 1].replace(/[.]$/, ""); if (!pts.includes(h)) pts.push(C.words(h) > 8 ? h.split(" ").slice(0, 8).join(" ") + "…" : h); else break; }
    const hw = hook.split(" ");
    return singleFinish({ layout: "points", kicker: "", headline: hw.length > 1 ? hw.slice(0, -1).join(" ") + " *" + hw[hw.length - 1] + "*" : hook, points: pts.slice(0, 5), quote: se[1] || "", by: by || "", visual: "" });
  }
  function singleText(s) { return s.layout === "quote" ? [s.quote, s.by].join(" ") : s.layout === "stat" ? [s.kicker, s.stat, s.label, s.headline].join(" ") : [s.kicker, s.headline, ...(s.points || [])].join(" "); }
  // Checks for a single post: one idea, about 40 words, 3 to 5 points, the never-use list, numbers as digits.
  function lintSingle(s, brand) {
    const C = CS(), out = [], add = (level, msg) => out.push({ level, msg }); if (!s) return out;
    const t = singleText(s), n = C.words(t);
    if (n > 45) add("fix", `${n} words. A single post reads best at about 40. Trim it.`);
    if (s.layout === "points" && (s.points || []).length < 3) add("fix", "Add at least 3 points (or pick the quote or stat layout).");
    if (s.layout === "points" && (s.points || []).length > 5) add("fix", "More than 5 points. Only 5 fit.");
    if (s.layout === "points" && (s.points || []).some(p => C.words(p) > 9)) add("tip", "A point is longer than 8 words. Short points read at a glance.");
    if (s.layout !== "quote" && C.words(s.headline) > 12) add("fix", `Headline is ${C.words(s.headline)} words. Aim for 12 or fewer.`);
    if (s.layout === "stat" && !/\d/.test(String(s.stat))) add("fix", "The stat layout needs a number.");
    const av = String(((brand || {}).voice || {}).avoid || "").split(/[,\n]/).map(x => x.trim().toLowerCase()).filter(Boolean);
    av.forEach(w => { if (new RegExp("\\b" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i").test(C.plain(t))) add("fix", `Uses "${w}" (on your never-use list).`); });
    if (/\b(two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|fifty|hundred|thousand)\b/i.test(C.plain(t))) add("fix", "Numbers spelled out. Use digits.");
    return out;
  }

  g.CD = { TYPES, LAYOUTS, paras, words12, make, askSlide, defaultAsk, carouselPrompt, reelRule, addStories, addSingle, prompt, answerJson, parseSlides, parseStories, parseSingle, localSlides, enforceAsk, dropRepeat, askStory, storiesLocal, storiesFinish, singleFinish, singleLocal, singleText, lintSingle };
})(typeof window !== "undefined" ? window : globalThis);
