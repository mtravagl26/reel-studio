// Reel review core: turns review decisions into the cut timeline. The review page and the render bridge
// (scripts/review_sync.py, which runs this same file with node) both use it, so what you approve is what renders.
// Times: "src" = seconds in the raw clip; "cut" = seconds in the finished reel (after cuts and speed-up).
(function (root) {
  // defaults (tight pacing) when a reel has no pacing: pause = gap between kept words over 0.25 s, 0.06 s air at every edit

  // decisions: {cut: [wordIdx...], restoredFillers: [wordIdx...], restoredPauses: [wordIdx...]}
  // A pause is keyed by the index of the word BEFORE it.
  // Added by By Mel Ross (0.54.0): pacing and speed picked for 1 reel on the Cut tab. "pace" swaps the pause rule (the
  // same 3 presets as scripts/pacing.py; a test keeps them equal) and "speed" replaces the reel's speed. Unset, the reel
  // keeps what its draft was made with.
  const PACES = { natural: { pause_min: 0.6, air: 0.15 }, tight: { pause_min: 0.25, air: 0.06 }, fast: { pause_min: 0.2, air: 0.05 } };
  const speedPick = (d) => (typeof d.speed === "number" && d.speed >= 0.8 && d.speed <= 1.5 ? Math.round(d.speed * 100) / 100 : null);
  function plan(reel, d) {
    const pc = PACES[d.pace] || reel.pacing || {};
    const PAUSE = pc.pause_min ?? 0.25, PAD = pc.air ?? 0.06;   // from brand pacing, or this reel's pick
    const W = reel.words, cut = new Set(d.cut || []);
    const fillerBack = new Set(d.restoredFillers || []), pauseBack = new Set(d.restoredPauses || []);
    const removed = i => !W[i] || cut.has(i) || (W[i].filler && !fillerBack.has(i));   // 0.52.2: a word number past the end counts as cut (a bad end word on 1 graphic used to stop the page loading)
    const kept = []; for (let i = 0; i < W.length; i++) if (!removed(i)) kept.push(i);
    const spans = [], pauses = [];
    let a = null;
    for (let k = 0; k < kept.length; k++) {
      const i = kept[k], w = W[i];
      if (a === null) a = Math.max(0, w.s - PAD);
      const j = kept[k + 1];
      if (j === undefined) { spans.push([a, Math.min(reel.srcDur, w.e + 0.1)]); break; }
      const nxt = W[j], gap = nxt.s - w.e, adjacent = j === i + 1;
      const isPause = adjacent && gap > PAUSE;
      if (isPause) pauses.push({ after: i, s: w.e, e: nxt.s, len: gap, kept: pauseBack.has(i) || (reel.keepPauses || []).includes(i) && !(d.trimmedPauses || []).includes(i) });
      const pauseKept = isPause && pauses[pauses.length - 1].kept;
      if (!adjacent || (isPause && !pauseKept)) { spans.push([a, w.e + PAD]); a = Math.max(w.e + PAD, nxt.s - PAD); }
    }
    // cut-timeline map (speed applied)
    const speed = speedPick(d) || reel.speed || 1.1, starts = []; let acc = 0;
    for (const [s, e] of spans) { starts.push(acc); acc += (e - s) / speed; }
    const cutDur = acc;
    function toCut(t) {   // source time -> cut time; a time inside a removed stretch snaps to the next kept moment
      for (let k = 0; k < spans.length; k++) {
        const [s, e] = spans[k];
        if (t < s) return starts[k];
        if (t <= e) return starts[k] + (t - s) / speed;
      }
      return cutDur;
    }
    function toSrc(c) {   // cut time -> source time (for rough-cut playback seeking)
      for (let k = 0; k < spans.length; k++) {
        const len = (spans[k][1] - spans[k][0]) / speed;
        if (c <= starts[k] + len) return spans[k][0] + (c - starts[k]) * speed;
      }
      return spans.length ? spans[spans.length - 1][1] : 0;
    }
    return { spans, pauses, kept, removed, toCut, toSrc, cutDur, speed };
  }

  // captions: [{w:[idx...], acc:[idx...], text?:"override", nudge?:sec}] in source words -> cut-time captions
  function captions(reel, d, P) {
    const caps = d.captions || reel.captions, out = [];
    caps.forEach((c, ci) => {
      const live = c.w.filter(i => !P.removed(i));
      if (!live.length) { out.push({ ci, gone: true }); return; }
      const t0 = P.toCut(reel.words[live[0]].s) + (c.nudge || 0);
      const last = reel.words[live[live.length - 1]];
      let words;
      if (c.text) {   // reworded: spread the new words across the caption's span
        const toks = c.text.split(/\s+/).filter(Boolean), span = Math.max(P.toCut(last.e) - t0, 0.12);
        words = toks.map((t, k) => ({ text: t, t: t0 + span * k / toks.length, accent: (c.accText || []).includes(k) }));
      } else words = live.map(i => ({ text: reel.words[i].text, t: Math.max(t0, P.toCut(reel.words[i].s)), accent: (c.acc || []).includes(i), i }));
      out.push({ ci, start: t0, end: P.toCut(last.e) + 0.2, words, ...(c.pos ? { pos: c.pos } : {}) });   // 0.26.0: where this caption sits
    });
    // overlaps and boundaries: each caption ends where the next begins; never shorter than 0.12 s; clamp to the reel
    const live = out.filter(c => !c.gone).sort((a, b) => a.start - b.start);
    for (let k = 0; k < live.length; k++) {
      const c = live[k], n = live[k + 1];
      c.start = Math.max(0, Math.min(c.start, P.cutDur - 0.12));
      if (n) c.end = Math.min(c.end, Math.max(n.start, c.start + 0.12));
      c.end = Math.min(Math.max(c.end, c.start + 0.12), P.cutDur);
      if (n && n.start < c.start + 0.12) { n.start = c.start + 0.12; c.overlapFixed = true; }
    }
    return out;
  }

  // Added by By Mel Ross (0.49.1): a graphic with no "place" (a reel whose page data was written without one) had no
  // outline to drag and ignored "Where on screen". It now gets a likely box from its own fields: a popup or sticker from
  // its pos, x, y and size, the text kinds from their usual top edge. The build is not told about a guessed box.
  function guessPlace(g) {
    const num = (v, dflt) => (typeof v === "number" && isFinite(v) ? v : dflt), r = (a) => a.map(Math.round);
    if (g.type === "cutaway" || g.type === "statement") return [0, 0, 1080, 1920];   // 0.52.0: a cutaway fills the frame; 0.58.0: so does a statement screen
    if (g.type === "search") return [110, num(g.y, 250), 860, g.note ? 190 : 110];   // 0.58.0
    if (g.type === "formula") return [70, num(g.y, 250), 940, 100];
    if (g.type === "chrome") { const w = Math.max(300, Math.min(1000, num(g.w, 860))); return r([(1080 - w) / 2, num(g.y, 1330) - 190, w, 380]); }   // 0.63.0: a chrome balloon word, centred below the chin
    if (g.type === "popup" || g.type === "sticker") {
      const w = Math.max(80, Math.min(900, num(g.size, g.type === "sticker" ? 260 : 360))), h = w;
      if (typeof g.x === "number" && typeof g.y === "number") return r([g.x - w / 2, g.y - h / 2, w, h]);
      const POS = { "top-left": [60, 240], "top-center": [(1080 - w) / 2, 240], "top-right": [1020 - w, 240], "middle-left": [60, (1920 - h) / 2 - 260], "middle-right": [1020 - w, (1920 - h) / 2 - 260], center: [(1080 - w) / 2, (1920 - h) / 2] };
      return r([...(POS[g.pos] || POS.center), w, h]);
    }
    const TOP = { title: 200, arctitle: 160, tag: 130, quote: 180, note: 210, cta: 1360, card: 1000, xlist: 1050, stat: 1080, tiles: 1050, columns: 1000, chips: 1000 };
    const TALL = { tag: 110, cta: 130, quote: 300, note: 360, arctitle: 520 };
    return r([90, num(g.y, TOP[g.type] ?? 200), 900, TALL[g.type] ?? 420]);
  }
  // Added by By Mel Ross (0.51.0, the Scenes tab): graphics the person added themselves that the build can make without
  // Claude. A "wanted" entry with "self": "picture" (1 picture, GIF or clip of theirs) or "self": "words" (their words in
  // 1 of 5 shapes) becomes a graphic here, anchored to its word like any other, so the page and the build treat it alike.
  // 0.52.1: "done" is for graphics Claude was asked to make. One the person added themselves stays in the reel whatever
  // "done" says: `wanted-done all` used to mark these too, and they vanished.
  // Added by By Mel Ross (0.53.0, the Scenes tab): several pictures on 1 scene. A "self": "picture" entry can carry up to 6
  // files, an arrangement ("arr") and a word for each picture to pop in on ("at"). Each picture becomes its own popup, so
  // the page, the preview and the build need nothing new: the arrangement only decides where each one sits and how long
  // it stays. Every spot starts at or under y 240 (Instagram covers the top 220 px) and ends above the captions.
  const ARRANGE = {
    side: { name: "Side by side", what: "All in 1 row across the top.", min: 2, max: 4 },
    after: { name: "One after the other", what: "Same spot. Each one replaces the last.", min: 2, max: 6 },
    stack: { name: "Stacked in a corner", what: "A loose pile, top left.", min: 2, max: 4 },
    column: { name: "Down the side", what: "A column on the left.", min: 2, max: 5 },
    row: { name: "Small row across the top", what: "Small ones in 1 line.", min: 3, max: 6 },
  };
  const arrFor = (arr, n) => (ARRANGE[arr] && n >= ARRANGE[arr].min && n <= ARRANGE[arr].max ? arr : n <= 4 ? "side" : "row");
  function arrange(arr, k, n) {
    const r = Math.round, line = (max, gap) => { const size = Math.min(max, Math.floor((960 - gap * (n - 1)) / n)), left = (1080 - (n * size + (n - 1) * gap)) / 2; return { x: r(left + size / 2 + k * (size + gap)), y: r(240 + size * 0.67), size, rotate: 0 }; };
    if (arr === "after") return { x: 540, y: 480, size: 360, rotate: 0 };
    if (arr === "stack") return { x: 230 + k * 64, y: 440 + k * 36, size: 300, rotate: [-7, 4, -3, 6][k % 4] };
    if (arr === "column") { const gap = 20, size = Math.min(230, Math.floor((980 - gap * (n - 1)) / n)); return { x: r(60 + size / 2), y: r(240 + size / 2 + k * (size + gap)), size, rotate: 0 }; }
    return arr === "row" ? line(190, 16) : line(320, 24);
  }
  // Added by By Mel Ross (0.57.0): "Try another". A graphic in the draft can carry up to 3 alternates ("alts"): other ways
  // to show the same line, prepared when the draft was made. board[id].alt = 0, 1 or 2 swaps one in. The swap keeps the
  // graphic's id and its words (so its timing, its sound switch and its place in the reel stay), and takes everything
  // else from the alternate. An alternate of another type does not inherit the first one's sound or box.
  function altOf(g, k) {
    const alt = Array.isArray(g.alts) && Number.isInteger(k) ? g.alts[k] : null;
    if (!alt || typeof alt !== "object" || typeof alt.type !== "string") return g;
    const keep = { id: g.id, w0: g.w0, alts: g.alts, alt: k };
    if (g.w1 != null) keep.w1 = g.w1;
    if (alt.type === g.type && g.sfx && !("sfx" in alt)) keep.sfx = g.sfx;
    const { id: _i, w0: _a, w1: _b, alts: _c, anchor: _d, after: _e, end_anchor: _f, why: _w, lookId: _l, ...rest } = alt;   // 0.63.0: "why" and "lookId" are for the page only
    return { ...keep, ...rest };
  }
  const SELF_SHAPES = { title: "Headline", tag: "Label", note: "Note", quote: "Quote box", list: "List" };
  function selfMade(reel, d) {
    const out = [], n = (reel.words || []).length;
    for (const w of Array.isArray(d.wanted) ? d.wanted : []) {
      if (!w || !w.self || typeof w.id !== "string" || !Number.isInteger(w.word) || w.word < 0 || w.word >= n) continue;
      if (w.self === "picture") {
        const fs = (Array.isArray(w.files) ? w.files : []).filter((x) => typeof x === "string" && /^popups\/[\w.\- ]+$/.test(x)).slice(0, 6), f = fs[0]; if (!f) continue;
        const isClip = (x) => /\.(mp4|mov|m4v|webm)$/i.test(x), isGif = (x) => /\.gif$/i.test(x), clip = isClip(f), gif = isGif(f);
        if (fs.length > 1) {   // 0.53.0: several pictures. The 1st keeps the entry's id, the others get "-p2", "-p3"…
          const arr = arrFor(w.arr, fs.length), at = Array.isArray(w.at) ? w.at : [];
          fs.forEach((x, k) => out.push({ id: k ? `${w.id}-p${k + 1}` : w.id, type: "popup", kind: isGif(x) ? "GIF" : isClip(x) ? "Clip" : "Picture", what: `Your picture ${k + 1} of ${fs.length}`, w0: Number.isInteger(at[k]) && at[k] >= 0 && at[k] < n ? at[k] : w.word, src: x, pos: "custom",
            ...arrange(arr, k, fs.length), ...(isGif(x) || isClip(x) ? { loop: true } : {}), ...(k ? { sfx: false } : {}), mine: true, group: w.id, gk: k, gn: fs.length, arr }));
          continue;
        }
        // 0.52.0 (Style Menu L28): "full": true makes it a cutaway, the picture filling the whole frame for 2 s
        if (w.full) out.push({ id: w.id, type: "cutaway", kind: "Full screen", what: "Your " + (gif ? "GIF" : clip ? "clip" : "picture") + ", full screen", w0: w.word, src: f, zoom: 1.08, mine: true });
        else out.push({ id: w.id, type: "popup", kind: gif ? "GIF" : clip ? "Clip" : "Picture", what: "Your " + (gif ? "GIF" : clip ? "clip" : "picture"), w0: w.word, src: f, pos: "top-center", ...(gif || clip ? { loop: true } : {}), mine: true });
      } else if (w.self === "words" && SELF_SHAPES[w.shape]) {
        const lines = String(w.text || "").split("\n").map((x) => x.replace(/[\r\t]+/g, " ").trim()).filter(Boolean); if (!lines.length) continue;
        const base = { id: w.id, kind: SELF_SHAPES[w.shape], what: lines.join(" / ").slice(0, 80), w0: w.word, mine: true };
        if (w.shape === "list") out.push({ ...base, type: "card", title: lines[0].slice(0, 80), rows: lines.slice(1, 7).map((x) => x.slice(0, 40)) });
        else out.push({ ...base, type: w.shape, text: lines.join(w.shape === "title" || w.shape === "quote" ? " / " : " ").slice(0, 80) });
      }
    }
    return out;
  }
  // graphics anchored to source words -> cut-time windows; a card ends with its phrase unless endWord is set
  function graphics(reel, d, P) {
    const W = reel.words, firstKeptFrom = i => { for (let k = i; k < W.length; k++) if (!P.removed(k)) return k; return null; };
    const all = reel.board.concat(selfMade(reel, d)).map(g00 => {
      const g0 = altOf(g00, ((d.board || {})[g00.id] || {}).alt);
      const g = Array.isArray(g0.place) && g0.place.length === 4 ? g0 : { ...g0, place: guessPlace(g0), guessed: true };
      const state = ((d.board || {})[g.id] || {}).state || "k";
      const a = firstKeptFrom(g.w0);
      if (a === null) return { ...g, state, gone: true };
      let endSrc;
      if (g.w1 != null && !P.removed(g.w1)) endSrc = W[g.w1].e;
      else { let k = a; while (k < W.length - 1 && !/[.,!?;:]$/.test(W[k].text) && W[k + 1].s - W[k].e < 0.35 && P.toCut(W[k].e) - P.toCut(W[a].s) < 4) k++; endSrc = W[k].e; }
      let start = P.toCut(W[a].s), end = Math.min(Math.max(start + 1, P.toCut(endSrc) + 0.15), P.cutDur);
      if (g.type === "cutaway" && g.w1 == null) end = Math.min(start + 2, P.cutDur);   // 0.52.0: a cutaway holds 2 s unless it has an end word or was dragged longer
      // Added by By Mel Ross (0.44.0): a graphic dragged on the new Edit page. "shift" moves it in time from where its word
      // puts it (so it still follows the word when cuts change), "len" sets how long it stays, and "xy" is where it sits
      // on the 1080x1920 frame: the centre for a popup or sticker, the top edge for the kinds that only move up and down.
      const b = (d.board || {})[g.id] || {}, out = { ...g, state, moved: a !== g.w0, wk: a };   // Modified by By Mel Ross: wk = the word it landed on (a differs from w0 when its own word was cut)
      const planned = { start, end };
      if (typeof b.shift === "number" && isFinite(b.shift)) start = Math.max(0, Math.min(start + b.shift, P.cutDur - 0.3));
      const len = typeof b.len === "number" && isFinite(b.len) ? Math.max(0.3, Math.min(b.len, 60)) : planned.end - planned.start;
      end = Math.min(start + len, P.cutDur);
      if (typeof b.shift === "number" || typeof b.len === "number") out.dragged = true;
      if (b.xy && isFinite(b.xy.y) && Array.isArray(g.place)) {
        // 0.45.2: a graphic that is becoming the person's own picture or GIF moves like a popup. Text kinds can be dragged
        // sideways too: "x" is then the centre across and "y" stays the top edge.
        const [px, , pw, ph] = g.place, free = g.type === "popup" || g.type === "sticker" || (b.state === "c" && (b.files || []).length > 0);
        out.place = free && isFinite(b.xy.x) ? [Math.round(b.xy.x - pw / 2), Math.round(b.xy.y - ph / 2), pw, ph] : [isFinite(b.xy.x) ? Math.round(b.xy.x - pw / 2) : px, Math.round(b.xy.y), pw, ph];
        out.placed = true;
      }
      return { ...out, start, end };
    });
    // 0.53.0: pictures that share a scene. "One after the other": each stays until the next arrives (with no words picked,
    // they share the line evenly). Every other arrangement: they pop in on their words and all leave together.
    const groups = {};
    for (const g of all) if (g.group && !g.gone) (groups[g.group] = groups[g.group] || []).push(g);
    for (const id in groups) {
      const m = groups[id].sort((a, b) => a.gk - b.gk), own = (g) => typeof ((d.board || {})[g.id] || {}).len === "number", last = Math.max(...m.map((g) => g.end));
      if (m[0].arr === "after") {
        const s0 = Math.min(...m.map((g) => g.start));
        if (m.every((g) => Math.abs(g.start - s0) < 0.01)) { const span = Math.min(Math.max(m.length * 1.2, last - s0), Math.max(0.3, P.cutDur - s0)); m.forEach((g, k) => { g.start = s0 + (k * span) / m.length; g.end = s0 + ((k + 1) * span) / m.length; }); }
        else { m.sort((a, b) => a.start - b.start); m.forEach((g, k) => { const nx = m[k + 1]; if (!own(g)) g.end = nx && nx.start > g.start + 0.2 ? nx.start : Math.min(Math.max(g.end, g.start + 1), P.cutDur); }); }
      } else for (const g of m) if (!own(g)) g.end = Math.max(last, g.start + 0.5);
    }
    return all;
  }

  // Modified by By Mel Ross: "keep this repeat" for the false-start finder. A false start (R.falseStarts, each with w, text, at) whose words
  // are all in the reel is one the person chose to keep; that choice is stored as keepRepeats [{text, at}] with the other decisions, by
  // the words and the time, so it holds when the reel is exported again. Entries for repeats this export did not find are kept as they were.
  function keepRepeats(R, cut, prev) {
    const set = new Set(cut || []), fs = R.falseStarts || [], list = Array.isArray(prev) ? prev : [];
    const same = (k, f) => k && f.text === k.text && Math.abs(f.at - k.at) < 0.35;
    const out = list.filter((k) => !fs.some((f) => same(k, f)));
    for (const f of fs) if (f.w.every((i) => !set.has(i))) out.push({ text: f.text, at: f.at });
    return out;
  }

  // a fingerprint of everything that changes the render, to tell whether a built preview is outdated
  function hash(d) {
    const parts = [d.cut, d.restoredFillers, d.restoredPauses, d.trimmedPauses, d.captions, d.board, d.sfxOff];
    if (d.theme != null) parts.push(d.theme);
    if (d.colors) parts.push(d.colors);
    if (d.highlight) parts.push(d.highlight);
    if (d.capY != null) parts.push({ capY: d.capY });   // this reel's own caption height, dragged on the page (only added when set)
    if (d.layout) parts.push(d.layout);   // Added by By Mel Ross (0.26.0): captions high or low for this reel (only added when set)   // Added by By Mel Ross (0.23.0): the highlighted caption word's colors (only added when set)
    if (d.sfxAll) parts.push(d.sfxAll);   // 0.19.0: sound effects switched on or off for this reel   // Added by By Mel Ross (0.16.0): this reel's own colors change the render too (only added when set)
    if ((d.wanted && d.wanted.length) || d.amount) parts.push(d.wanted || [], d.amount || null);   // Added by By Mel Ross (0.10.1): graphics asked for on the page; only added when present, so older fingerprints still match   // Added by By Mel Ross (0.9.0): a theme picked on the page changes the render too (only added when one is picked, so older fingerprints still match)
    if (d.sfxPick && Object.keys(d.sfxPick).length) parts.push(d.sfxPick);   // Added by By Mel Ross (0.42.0): a sound swapped for another on the Audio tab
    if (PACES[d.pace]) parts.push({ pace: d.pace });   // 0.54.0, only when picked, so older fingerprints still match
    if (speedPick(d)) parts.push({ speed: speedPick(d) });
    if (d.capmode) parts.push({ capmode: d.capmode });   // 0.52.1: how captions highlight changes the render too (only added when set, so older fingerprints still match)
    const s = JSON.stringify(parts);
    let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  // 0.62.0: three-way merge of the page's decisions. base = the version this page last synced with, mine = what is on screen,
  // theirs = what is saved now (Claude edited the file, or another tab saved). A setting this page did not touch takes theirs,
  // so a stale copy can never write over a newer look; a setting only this page changed stays; if both changed the same one,
  // this page's choice wins (the person's own tap) and its name comes back in `conflicts` so the page can say so.
  // Settings that hold a set of keys (board, notes, colors...) merge one level down, so two edits to different graphics both stay.
  function merge3(base, mine, theirs) {
    const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
    const obj = (x) => x && typeof x === "object" && !Array.isArray(x);
    const out = {}, conflicts = [];
    const keys = new Set([...Object.keys(base || {}), ...Object.keys(mine || {}), ...Object.keys(theirs || {})]); keys.delete("updatedAt");
    for (const k of keys) {
      const b = (base || {})[k], m = (mine || {})[k], t = (theirs || {})[k];
      let v;
      if (same(m, b)) v = t;
      else if (same(t, b) || same(m, t)) v = m;
      else if (obj(m) && obj(t) && (obj(b) || b == null)) { const r = merge3(b || {}, m, t); v = r.merged; for (const c of r.conflicts) conflicts.push(k + "." + c); }
      else { v = m; conflicts.push(k); }
      if (v !== undefined) out[k] = v;
    }
    return { merged: out, conflicts };
  }

  const api = { plan, captions, graphics, hash, merge3 };
  api.altOf = altOf; api.PACES = PACES; api.speedPick = speedPick; api.ARRANGE = ARRANGE; api.arrange = arrange; api.arrFor = arrFor;
  api.keepRepeats = keepRepeats;   // Modified by By Mel Ross
  if (typeof module !== "undefined") module.exports = api; else root.ReelCore = api;
})(this);
