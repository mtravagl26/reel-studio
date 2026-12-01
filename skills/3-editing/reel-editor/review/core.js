// Reel review core: turns review decisions into the cut timeline. The review page and the render bridge
// (scripts/review_sync.py, which runs this same file with node) both use it, so what you approve is what renders.
// Times: "src" = seconds in the raw clip; "cut" = seconds in the finished reel (after cuts and speed-up).
(function (root) {
  // defaults (tight pacing) when a reel has no pacing: pause = gap between kept words over 0.25 s, 0.06 s air at every edit

  // decisions: {cut: [wordIdx...], restoredFillers: [wordIdx...], restoredPauses: [wordIdx...]}
  // A pause is keyed by the index of the word BEFORE it.
  function plan(reel, d) {
    const PAUSE = (reel.pacing || {}).pause_min ?? 0.25, PAD = (reel.pacing || {}).air ?? 0.06;   // from brand pacing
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
    const speed = reel.speed || 1.1, starts = []; let acc = 0;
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
    if (g.type === "cutaway") return [0, 0, 1080, 1920];   // 0.52.0: a cutaway fills the frame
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
  const SELF_SHAPES = { title: "Headline", tag: "Label", note: "Note", quote: "Quote box", list: "List" };
  function selfMade(reel, d) {
    const out = [], n = (reel.words || []).length;
    for (const w of Array.isArray(d.wanted) ? d.wanted : []) {
      if (!w || !w.self || typeof w.id !== "string" || !Number.isInteger(w.word) || w.word < 0 || w.word >= n) continue;
      if (w.self === "picture") {
        const f = (Array.isArray(w.files) ? w.files : []).find((x) => typeof x === "string" && /^popups\/[\w.\- ]+$/.test(x)); if (!f) continue;
        const clip = /\.(mp4|mov|m4v|webm)$/i.test(f), gif = /\.gif$/i.test(f);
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
    return reel.board.concat(selfMade(reel, d)).map(g0 => {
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
      const b = (d.board || {})[g.id] || {}, out = { ...g, state, moved: a !== g.w0 };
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
  }

  // a fingerprint of everything that changes the render, to tell whether a built preview is outdated
  function hash(d) {
    const parts = [d.cut, d.restoredFillers, d.restoredPauses, d.trimmedPauses, d.captions, d.board, d.sfxOff];
    if (d.theme != null) parts.push(d.theme);
    if (d.colors) parts.push(d.colors);
    if (d.highlight) parts.push(d.highlight);
    if (d.layout) parts.push(d.layout);   // Added by By Mel Ross (0.26.0): captions high or low for this reel (only added when set)   // Added by By Mel Ross (0.23.0): the highlighted caption word's colors (only added when set)
    if (d.sfxAll) parts.push(d.sfxAll);   // 0.19.0: sound effects switched on or off for this reel   // Added by By Mel Ross (0.16.0): this reel's own colors change the render too (only added when set)
    if ((d.wanted && d.wanted.length) || d.amount) parts.push(d.wanted || [], d.amount || null);   // Added by By Mel Ross (0.10.1): graphics asked for on the page; only added when present, so older fingerprints still match   // Added by By Mel Ross (0.9.0): a theme picked on the page changes the render too (only added when one is picked, so older fingerprints still match)
    if (d.sfxPick && Object.keys(d.sfxPick).length) parts.push(d.sfxPick);   // Added by By Mel Ross (0.42.0): a sound swapped for another on the Audio tab
    if (d.capmode) parts.push({ capmode: d.capmode });   // 0.52.1: how captions highlight changes the render too (only added when set, so older fingerprints still match)
    const s = JSON.stringify(parts);
    let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  const api = { plan, captions, graphics, hash };
  if (typeof module !== "undefined") module.exports = api; else root.ReelCore = api;
})(this);
