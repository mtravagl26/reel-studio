// Added by By Mel Ross (0.39.0). The new Edit page (studio.html), step 1 of 5: the preview, the 4 tabs, and the Trim tab.
// It reads and writes the same decisions as the review page (review/current through the page's db), and uses the same
// core.js to turn them into a cut, so a cut made here is the cut that renders. Small fixes after a build are still on Touch-ups.
(() => {
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const fmt = (t) => { t = Math.max(0, +t || 0); return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`; };
  const blank = () => ({ theme: null, colors: null, highlight: null, capmode: null, layout: null, capY: null, sfxAll: null, sfxPick: {}, cut: null, restoredFillers: [], restoredPauses: [], trimmedPauses: [], captions: null, board: {}, wanted: [], amount: null, sfxOff: {}, notes: {}, brandRequest: "", revisions: [], buildRequest: null });
  const v = $("#v"), ov = $("#ov");
  let R = null, B = null, S = blank(), P = null, CAPS = [], GFX = [], ref = null;
  let tab = "trim", mode = "idle", loop = null, pos = 0, timer = null, dirty = false, mine = null, saving = Promise.resolve();

  function pill(msg, bad) { const p = $("#pill"); p.textContent = msg; p.className = bad ? "bad" : ""; p.style.display = "block"; clearTimeout(pill.h); pill.h = setTimeout(() => (p.style.display = "none"), bad ? 7000 : 2400); }

  // ---------- saving, Undo and Redo (60 steps each way, kept across a reload, shared with the review page) ----------
  function queueSave() { clearTimeout(timer); dirty = true; timer = setTimeout(saveNow, 600); }
  // 0.62.0: baseTag/baseDoc = the saved version this page last synced with. A save names it (If-Match); when the file has moved on
  // the save is refused and the page merges (ReelCore.merge3) instead of writing its older copy over the newer choices.
  let baseTag = null, baseDoc = null;
  const sayMerge = (conf) => pill(conf.length ? "Merged with changes made elsewhere. Kept your own for: " + conf.join(", ") : "Merged with changes made elsewhere", false);
  function takeRemote(rd, etag) {
    const theirs = JSON.parse(JSON.stringify(rd)), { updatedAt, ...mineNow } = S;
    const r = ReelCore.merge3(baseDoc || {}, mineNow, theirs);
    S = { ...blank(), ...r.merged }; baseDoc = theirs; baseTag = etag || baseTag;
    undo = []; redo = []; syncUndo(); recompute(); renderAll(); setPos(pos);
    return r.conflicts;
  }
  function saveNow() {
    if (!ref) return; dirty = false;
    const body = JSON.parse(JSON.stringify({ ...S, updatedAt: new Date().toISOString() })); mine = body.updatedAt; sent.add(mine);
    // 0.52.1: a save that fails is tried again every 4 s until it goes through (it used to be dropped after 1 message),
    // and Build waits for it, so a build can't run on older choices without saying so.
    saving = saving.then(() => ref.set(body, { ifMatch: baseTag || "none" })).then((w) => { if (w && w.etag) baseTag = w.etag; baseDoc = body; saveFailed = false; $("#savedat").textContent = "Saved " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); quickSoon(); },
      (e) => {
        if (e && e.code === "conflict") {   // the saved choices changed since this page last looked: merge, then save the merge
          const c = e.remote && e.remote.exists !== false ? takeRemote(e.remote.data(), e.remote.etag) : [];
          sayMerge(c); queueSave(); return;
        }
        if (!saveFailed) pill("Couldn't save (" + (e?.code || "error") + "). Check the Unmess Reels link is still running.", true); saveFailed = true; dirty = true; $("#savedat").textContent = "Not saved. Trying again…"; clearTimeout(timer); timer = setTimeout(saveNow, 4000); });
  }
  // every stamp this page has saved under. The page looks for outside changes every 2 s, and a look that started before a
  // save landed comes back with this page's own earlier save: that is not an outside change (0.52.1; it used to be loaded
  // over the newer choices on screen and emptied Undo).
  const sent = new Set(); let saveFailed = false;
  let undo = [], redo = [];
  const STEPS = 60, strip = (x) => { const { updatedAt, ...rest } = x || {}; return JSON.stringify(rest); };
  const undoKey = () => (R ? `reelstudio-undo:${R.title || ""}:${(R.words || []).length}` : null);
  function syncUndo() {
    $("#undo").disabled = !undo.length; $("#redo").disabled = !redo.length;
    const k = undoKey(); if (!k) return;
    let u = undo.slice(-STEPS), d = redo.slice(-STEPS);
    for (;;) {
      try { localStorage.setItem(k, JSON.stringify({ cur: strip(S), undo: u, redo: d })); return; }
      catch { if (!u.length && !d.length) { try { localStorage.removeItem(k); } catch { /* storage off */ } return; } u = u.slice(Math.ceil(u.length / 2)); d = d.slice(Math.ceil(d.length / 2)); }
    }
  }
  function restoreUndo() { const k = undoKey(); if (!k) return; try { const h = JSON.parse(localStorage.getItem(k) || "null"); if (h && h.cur === strip(S)) { undo = h.undo || []; redo = h.redo || []; } } catch { /* none kept */ } syncUndo(); }
  function pushUndo() { undo.push(JSON.stringify(S)); if (undo.length > STEPS) undo.shift(); redo = []; }
  function mutate(fn) { pushUndo(); fn(); recompute(); renderAll(); setPos(pos); refreshOv(); queueSave(); syncUndo(); }
  function step(from, to) { if (!from.length) return; to.push(JSON.stringify(S)); if (to.length > STEPS) to.shift(); S = JSON.parse(from.pop()); recompute(); renderAll(); setPos(pos); refreshOv(); queueSave(); syncUndo(); }
  $("#undo").addEventListener("click", () => step(undo, redo));
  $("#redo").addEventListener("click", () => step(redo, undo));
  document.addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey) || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) { e.preventDefault(); step(undo, redo); } else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); step(redo, undo); }
  });

  // ---------- the cut, worked out from the decisions ----------
  const decisions = () => ({ ...S, cut: S.cut || R.proposedCut, captions: S.captions || R.captions });
  // 0.45.2: "Where on screen" moves the outline (and the rough preview's box) to that spot, so the choice can be seen
  const SPOT = { center: (w, h) => [(1080 - w) / 2, (1920 - h) / 2], "top-center": (w) => [(1080 - w) / 2, 240], "top-left": () => [60, 240], "top-right": (w) => [1080 - w - 60, 240],
    "middle-left": (w, h) => [60, (1920 - h) / 2], "middle-right": (w, h) => [1080 - w - 60, (1920 - h) / 2], lower: (w, h) => [(1080 - w) / 2, 1920 - h - 440] };
  // 0.52.2: the caption an asked-for graphic sits on. When that line has since been cut, the next line still in the reel
  // (or the last one), so the strip and the timing line get a real time instead of none.
  function askedCap(w) { const live = CAPS.filter((x) => !x.gone); return live.find((x) => x.ci === w.ci) || live.find((x) => x.ci > w.ci) || live[live.length - 1] || null; }
  // 0.52.2: a picture's outline takes the picture's own shape, the way the build draws it (the outline was always square).
  // The shape is read from the file once; a top spot keeps its top edge, every other spot keeps its centre.
  const RATIO = {};
  function ratioOf(url) { if (url in RATIO) return RATIO[url]; RATIO[url] = null; const im = new Image(); im.onload = () => { if (!im.naturalWidth) return; RATIO[url] = im.naturalHeight / im.naturalWidth; if (R && P) { recompute(); renderAll(); } }; im.src = url; return null; }
  function shaped(g, b) { if (g.type !== "popup" || !g.imgUrl || !Array.isArray(g.place)) return g; const k = ratioOf(g.imgUrl); if (!k) return g;
    const [x, y, w, h] = g.place, nh = Math.round(w * k); if (nh === h) return g; const top = !b.xy && y === 240; return { ...g, place: [x, top ? y : Math.round(y + (h - nh) / 2), w, nh] }; }
  function syncKeep() { if (!R || !(R.falseStarts || []).length) return; const k = ReelCore.keepRepeats(R, S.cut || R.proposedCut, S.keepRepeats); if (JSON.stringify(k) !== JSON.stringify(S.keepRepeats || [])) S.keepRepeats = k; }
  function recompute() {
    syncKeep();   // Modified by By Mel Ross: a false start left in the reel is remembered as keepRepeats
    const d = decisions(); P = ReelCore.plan(R, d); CAPS = ReelCore.captions(R, d, P);
    GFX = ReelCore.graphics(R, d, P).map((g0) => { const b = (S.board || {})[g0.id] || {}; let g = g0;
      if (b.scale && Array.isArray(g.place)) { const [x, y, w, h] = g.place, k = b.scale; g = { ...g, place: [Math.round(x - (w * (k - 1)) / 2), Math.round(y - (h * (k - 1)) / 2), Math.round(w * k), Math.round(h * k)], sized: true }; }   // the outline grows or shrinks about its centre
      { const f = g.mine && g.src ? g.src : b.state === "c" && (b.files || []).length === 1 ? b.files[0] : null; if (f && !/\.(mp4|mov|m4v|webm)$/i.test(f)) g = { ...g, imgUrl: "/files/" + f, pending: true }; }   // 0.51.0: their picture or GIF, shown as it is
      if (!b.where || b.xy || !SPOT[b.where] || !Array.isArray(g.place)) return shaped(g, b); const [, , w, h] = g.place, [x, y] = SPOT[b.where](w, h); return shaped({ ...g, place: [Math.round(x), Math.round(y), w, h], spotted: true }, b); });
  }
  const capsEditable = () => { if (!S.captions) S.captions = JSON.parse(JSON.stringify(R.captions)); return S.captions; };
  const hasBuild = () => !!(B && B.url) || !!(TU && TU.built !== false && Array.isArray(TU.renders) && TU.renders.some((x) => !x.baseline));   // 0.46.2: a build made from the chat counts
  const fresh = () => !!(B && B.url && B.hash === ReelCore.hash(decisions()));

  // ---------- tabs ----------
  function showTab(t) {
    tab = t; { const po = document.getElementById("playon"); if (po) po.hidden = t !== "style"; }   // 0.61.2: on the Scenes tab only
    $$(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === t)));
    $$("section[data-p]").forEach((s) => (s.hidden = s.dataset.p !== t));
    history.replaceState(null, "", "#" + t);
    if (t === "style" && P) renderLine();
    if (P) drawSel();
    if (t === "wrap") sbLoad(); else { clearTimeout(sbTimer); sceneOff(); }
    if ((t === "audio" || t === "wrap") && R) tuState();   // the line needs its real width, which a hidden tab doesn't have
    syncSource(); renderBuild();
  }
  $$(".tab").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  document.addEventListener("click", (e) => { const n = e.target.closest("[data-next]"); if (n) { showTab(n.dataset.next); window.scrollTo({ top: 0, behavior: "smooth" }); } });

  // ---------- the preview: the best picture there is for your choices as they stand ----------
  // built: the finished reel, when the last build matches your choices. live: the cut video with the reel's own page laid over
  // it (real fonts, colors, graphics and motion), made in seconds by the quick preview. rough: the raw clip with the cuts
  // skipped and graphics as outlines, always there and always instant. pos is the time in the cut reel in all 3.
  const live = $("#live");
  let SB = null;   // the scenes of the last build (the Finish tab); the player below plays them
  let kind = "rough", Q = { state: "idle" }, lineHold = false, sceneHold = false, sceneEnd = null, seekOnLoad = null, quickT = null, quickPollT = null, oldEngine = false, clockSkew = 0;
  const hashNow = () => ReelCore.hash(decisions());
  const quickBusy = () => ["reading", "cutting", "drawing"].includes(Q.state);
  const quickOk = () => Q.state === "ready" && !!Q.hash && Q.hash === hashNow();
  const wantKind = () => (lineHold ? "rough" : sceneHold && SB ? "scene" : fresh() ? "built" : quickOk() ? "live" : "rough");
  const srcTime = () => (kind === "rough" ? P.toSrc(pos) : pos);
  function syncSource() {
    if (!R || !P) return;
    const k = wantKind(), url = k === "scene" ? SB.video : k === "built" ? B.url : k === "live" ? "/files/master.mp4?v=" + encodeURIComponent(Q.at || "") : R.srcUrl;
    if (v.getAttribute("src") !== url) { stop(); kind = k; seekOnLoad = srcTime(); v.setAttribute("src", url); v.load(); }
    else if (kind !== k) { kind = k; }
    if (k === "live") { const want = "/live/index.html?at=" + encodeURIComponent(Q.at || ""); if (live.getAttribute("src") !== want) live.setAttribute("src", want); }
    live.style.display = k === "live" ? "" : "none";
    setPos(pos); if (k === "rough") overlay(pos); else { ovKey = null; pendingOv(pos); marks(pos); }
    const note = $("#pnote"), btn = $("#quickbtn"); note.className = "";
    btn.hidden = !(k === "rough" && !quickBusy() && !build.busy && !lineHold && !oldEngine);
    btn.textContent = Q.state === "needs-cut" || B || Q.hash ? "Show my cuts with real graphics" : "Show real graphics";
    // 0.40.3: every state says what is happening and what to do. A build that is running, an editor that needs a restart and
    // a long cut all used to look like "it doesn't work".
    const took = Q.started ? " " + fmt(Math.max(0, (Date.now() + clockSkew - Date.parse(Q.started)) / 1000)) + " so far." : "";
    if (oldEngine) { note.textContent = "The editor needs a restart before it can show real graphics. In your Claude chat, say: restart the editor. Then reload this page."; note.className = "bad"; }
    else if (build.busy) note.textContent = "Building your reel. " + (build.text || "") + " The finished reel shows here when it's done.";
    else if (Q.state === "cutting") note.textContent = "Cutting the video for the preview." + took + " A short clip takes about a minute, a long one a few.";
    else if (Q.state === "drawing") note.textContent = "Drawing your graphics…";
    else if (Q.state === "reading") note.textContent = "Updating the preview…";
    else if (k === "scene") note.textContent = "Your last build, scene by scene." + (fresh() ? "" : " Changes you've made since then show after the next build.");
    else if (k === "built") note.textContent = "Your built reel. It matches your choices.";
    else if (k === "live") note.textContent = "Live preview: your real fonts, colors and graphics. Sound effects and music come with Build.";
    else if (Q.state === "failed") { note.textContent = "The live preview didn't update: " + (Q.error || "unknown reason") + " The rough preview still works. To get it fixed, tell Claude: the live preview failed."; note.className = "bad"; }
    else note.textContent = "Rough preview: your cuts and captions, with graphics as outlines.";
  }
  const clock = (a, b) => { $("#clock").textContent = `${fmt(a)} / ${fmt(b)}`; };
  function stop() { cancelAnimationFrame(loop); v.pause(); v.playbackRate = 1; mode = "paused"; $("#playbtn").textContent = "▶"; $("#playbtn").setAttribute("aria-label", "Play"); }
  function setPos(c) { if (!P) return; pos = Math.max(0, Math.min(c, P.cutDur - 0.05)); $("#scrub").max = P.cutDur.toFixed(1); $("#scrub").value = pos.toFixed(1); clock(pos, P.cutDur); const ph = $("#tlhead"); if (ph) ph.style.left = (pos / Math.max(1, P.cutDur)) * 100 + "%"; if (typeof drawSel === "function") drawSel(); }
  function seekCut(c) { sceneOff(); if (mode !== "paused") stop(); setPos(c); try { v.currentTime = srcTime(); } catch { seekOnLoad = srcTime(); } if (kind === "rough") overlay(pos); else { pendingOv(pos); marks(pos); } }
  function playing() { $("#playbtn").textContent = "❚❚"; $("#playbtn").setAttribute("aria-label", "Pause"); }
  // 0.61.1: the scenes on the Finish tab play here, in the one player, and nowhere else. playScene plays the last build from
  // a to b (b null: to the end) and calls onTime as it goes; sceneOff hands the player back to the preview.
  function sceneClock(t) { const d = v.duration || P.cutDur; $("#scrub").max = d.toFixed(1); $("#scrub").value = t.toFixed(1); clock(t, d); }
  function playScene(a, b, onTime, onEnd) {
    const go = () => {
      stop(); mode = "scene"; sceneEnd = onEnd || null; try { v.currentTime = a; } catch { /* plays from where it is */ } playing(); ov.textContent = "";
      v.play().catch(() => { sceneStop(); pill("Playback was blocked. Tap the scene again.", true); });
      const tick = () => { if (mode !== "scene") return; const t = v.currentTime; if (v.ended || (b != null && t >= b)) { sceneStop(); return; } sceneClock(t); if (onTime) onTime(t); loop = requestAnimationFrame(tick); };
      loop = requestAnimationFrame(tick);
    };
    if (mode === "scene") sceneStop();
    if (kind === "scene" && v.readyState >= 1) return go();
    sceneHold = true; syncSource(); seekOnLoad = null;
    if (v.readyState >= 1 && !v.seeking && v.getAttribute("src") === SB.video && v.duration) go(); else v.addEventListener("loadedmetadata", go, { once: true });
  }
  function sceneStop() { const done = sceneEnd; sceneEnd = null; stop(); if (kind === "scene") sceneClock(v.currentTime); if (done) done(); }   // paused on the build, still the scenes' player
  function sceneOff() { if (!sceneHold) return; const done = sceneEnd; sceneEnd = null; if (mode === "scene") stop(); sceneHold = false; if (done) done(); syncSource(); }
  // 0.61.1: `until` stops playback there and puts the player back on `back` (the Scenes tab plays 1 scene, then returns to
  // it, so the place being worked on is never lost). Without `until` it plays to the end as before.
  let stopAt = null, stopBack = null;
  const atStop = () => { if (stopAt == null || pos < stopAt) return false; const b = stopBack; stopAt = stopBack = null; stop(); if (b != null) seekCut(b); else if (kind === "rough") overlay(pos); return true; };
  function playFrom(from = pos, until = null, back = null) {
    sceneOff(); stopAt = until; stopBack = back;
    if (from >= P.cutDur - 0.1) from = 0;
    if (kind === "rough") return playRough(from);
    stop(); mode = "final"; setPos(from); v.currentTime = pos; playing();
    v.play().catch(() => { stop(); pill("Playback was blocked. Tap play again.", true); });
    const tick = () => { if (mode !== "final") return; if (v.ended) { stop(); return; } setPos(v.currentTime); if (atStop()) return; pendingOv(pos); marks(pos); loop = requestAnimationFrame(tick); };
    loop = requestAnimationFrame(tick);
  }
  // 0.63.0: click a time and the player plays about 3 s around it (half a second before, 2.5 s after), then rests on that moment.
  // Added for the Sound tab's effect list; the sound itself is played at its moment when it is switched on.
  function peek(t, sfx) {
    if (!P) return;
    const from = Math.max(0, t - 0.5), until = Math.min(P.cutDur - 0.05, t + 2.5);
    playFrom(from, until, Math.min(P.cutDur - 0.05, t));
    if (sfx) setTimeout(() => { if (mode !== "paused") playSfx(sfx.name, sfx.db, {}); }, Math.round((t - from) * 1000));
  }
  function playRough(from = pos) {
    stop(); mode = "rough"; v.playbackRate = P.speed; setPos(from); v.currentTime = P.toSrc(pos); playing();
    v.play().catch(() => { stop(); pill("Playback was blocked. Tap play again.", true); });
    const tick = () => {
      if (mode !== "rough") return;
      const t = v.currentTime, sp = P.spans, k = sp.findIndex(([, b]) => t < b);
      if (k === -1) { stop(); setPos(P.cutDur); return; }
      if (t < sp[k][0] - 0.02) v.currentTime = sp[k][0];   // inside a cut: jump to the next kept stretch
      const c = P.toCut(Math.max(t, sp[k][0])); setPos(c); if (atStop()) return; overlay(c); loop = requestAnimationFrame(tick);
    };
    loop = requestAnimationFrame(tick);
  }
  function playLine(s, e) {   // one line from the raw clip, cuts and all, so you can hear what a cut word sounds like
    const go = () => {
      stop(); mode = "line"; v.currentTime = s; playing(); ov.textContent = "";
      v.play().catch(() => { endLine(); pill("Playback was blocked. Tap the time again.", true); });
      const tick = () => { if (mode !== "line") return; if (v.currentTime >= e) { endLine(); return; } nowWord(v.currentTime); loop = requestAnimationFrame(tick); };
      loop = requestAnimationFrame(tick);
    };
    const endLine = () => { stop(); lineHold = false; syncSource(); };
    if (kind === "rough") return go();
    lineHold = true; syncSource(); seekOnLoad = null; v.addEventListener("loadedmetadata", go, { once: true });   // the raw clip has to load first
  }
  $("#playbtn").addEventListener("click", () => {
    if (!R) return;
    if (mode === "line") { stop(); lineHold = false; syncSource(); return; }
    if (mode === "scene") return sceneStop();
    if (mode === "rough" || mode === "final") { const b = stopBack; stopAt = stopBack = null; stop(); if (b != null) seekCut(b); else if (kind === "rough") overlay(pos); return; }
    const sc = tab === "style" ? sceneSel() : null;   // on the Scenes tab, play is the scene being worked on
    if (sc) playScn(sc); else playFrom(pos);
  });
  $("#scrub").addEventListener("input", (e) => { if (R) seekCut(+e.target.value); });
  v.addEventListener("loadedmetadata", () => { if (seekOnLoad != null) { try { v.currentTime = seekOnLoad; } catch { /* the first frame shows */ } seekOnLoad = null; } });
  v.addEventListener("error", () => pill("The video didn't load. Reload the page.", true));
  (function liveLoop() {   // the reel's page has no clock of its own: it follows the player
    if (kind === "live" && live.style.display !== "none") {
      live.style.transform = `scale(${$("#player").clientWidth / 1080})`;
      try { const w = live.contentWindow; if (w && w.reelLive && w.reelLive.ready()) w.reelLive.sync(v.currentTime || 0, !v.paused && !v.seeking && !v.ended); } catch { /* the frame is loading */ }
    }
    requestAnimationFrame(liveLoop);
  })();
  // the quick preview: after a save it redraws by itself when the cuts are the same (seconds); a new cut waits for the button
  // the editor's answer: its state, whether a build is running, and its clock. An editor started before this page existed
  // answers 404 or a web page, which means it needs a restart.
  async function quickAsk(body) {
    const r = await fetch("/api/quick-preview", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
    if (r.status === 404 || !/json/.test(r.headers.get("content-type") || "")) { oldEngine = true; return; }
    const j = await r.json(); oldEngine = false;
    if (!j.ok) throw new Error(j.error || "failed");
    if (j.now) clockSkew = Date.parse(j.now) - Date.now();
    Q = j.quick || Q;
    if (j.building && !build.busy) pollBuild();   // a build started somewhere else: show it, then the built reel
  }
  async function quickPoll() {
    try { await quickAsk(); } catch { /* try again */ }
    syncSource(); clearTimeout(quickPollT); if (quickBusy()) quickPollT = setTimeout(quickPoll, 700);
  }
  async function quickStart(cut) {
    if (build.busy) return;
    try { await quickAsk({ cut: !!cut }); }
    catch (e) { Q = { ...Q, state: "failed", error: /Failed to fetch|NetworkError/.test(String(e.message)) ? "this page can't reach the editor. Check the link is still running." : e.message }; }
    syncSource(); clearTimeout(quickPollT); if (quickBusy()) quickPollT = setTimeout(quickPoll, 700);
  }
  // 0.52.0: real graphics by default, once this reel has been built or previewed from this page. Opening the page then
  // draws the real graphics by itself when the cut video on hand matches the cuts (seconds). It does not start on a reel
  // that has never been previewed here: drawing them reads the page's choices into the reel's plan, and cutting a new
  // video takes minutes, so the first time stays a button press.
  function autoReal() { if (!R || !P || !(B || Q.hash) || build.busy || lineHold || oldEngine || fresh() || quickOk() || quickBusy() || ["needs-cut", "failed"].includes(Q.state)) return; quickStart(false); }
  function quickSoon() { if (!(B || Q.hash) || fresh() || quickOk()) return; clearTimeout(quickT); quickT = setTimeout(() => { if (!dirty && !fresh() && !quickOk()) quickStart(false); }, 900); }
  $("#quickbtn").addEventListener("click", async () => { clearTimeout(timer); if (dirty) saveNow(); await saving; quickStart(true); });

  // what's drawn on the rough preview at a cut time: outlines for graphics, and the caption in your caption style
  // 0.46.1: the Captions box starts from the look that is picked (so it shows what the reel will really do), and a choice
  // made there is kept whatever is picked above it afterwards. A look's color that is 1 of the brand's 3 follows the
  // colors picked for this reel.
  let CAPLOOKS = null;
  const lookCaps = () => {
    const id = S.theme ?? R.theme ?? "", t = (R.themes || []).find((x) => x.id === id);
    const base = (id ? (t && t.caps) || (CAPLOOKS && CAPLOOKS.looks && CAPLOOKS.looks[id]) : R.capsBase || (CAPLOOKS && CAPLOOKS.base)) ||
      { words: R.style.cap, text: R.style.acc, bg: R.style.accBg || "none", box: R.style.capBox || "none", size: R.style.capSize, mode: R.style.mode };
    const was = R.colors || {}, now = { ...was, ...(S.colors || {}) };
    const follow = (c) => { for (const k of ["main", "pop", "light"]) if (c && was[k] && String(c).toLowerCase() === String(was[k]).toLowerCase()) return now[k]; return c; };
    return { ...base, words: follow(base.words), text: follow(base.text), bg: follow(base.bg), box: follow(base.box) };
  };
  const hlNow = () => { const { mode: _m, ...look } = lookCaps(); return { ...look, ...(S.highlight || {}) }; };
  const capMode = () => S.capmode || lookCaps().mode || "phrase";
  function capTop(cap) {
    if (S.capY != null && (S.layout || R.style.layout || "captions-low") !== "split") return S.capY;   // 0.63.0: dragged to an exact height
    const z = (R.style && R.style.zones) || { top: 290, middle: 900, bottom: R.style.capY || 1250 };
    const lay = S.layout || R.style.layout || "captions-low";
    if (lay === "split") return z.seam || 923;   // 0.61.0: on the seam of the split screen
    if (cap && z[cap.pos] != null) return z[cap.pos];
    return lay === "captions-high" ? z.top : z.bottom;
  }
  // 0.61.0: the Split screen style. The rough preview moves the clip down so the face sits in the bottom half, and lays a
  // plain panel over the top half; the live and built previews draw the real one.
  const splitOn = () => (S.layout || (R && R.style && R.style.layout) || "captions-low") === "split";
  function splitView() {
    const pl = $("#player"); if (!pl) return;
    const on = kind === "rough" && splitOn(); pl.classList.toggle("splitv", on);
    let pn = $("#splitpanel"); if (!on) { if (pn) pn.remove(); return; }
    if (!pn) { pn = document.createElement("div"); pn.id = "splitpanel"; pn.textContent = "Top half: the graphic, picture or recording for each idea"; pl.insertBefore(pn, $("#live")); }
    const col = { ...(R.colors || {}), ...(S.colors || {}) }; pn.style.background = col.light || "#F4F1E8"; pn.style.color = col.main || "#141414";
  }
  function shown(cap, t) {   // the caption as the chosen highlight mode shows it at time t
    const m = capMode(), ws = cap.words, at = (l) => { let k = 0; for (let j = 0; j < l.length; j++) if (l[j].t <= t + 0.001) k = j; return k; };
    if (m === "word") return { ...cap, words: [ws[at(ws)]] };
    if (m === "spoken") { const k = at(ws); return { ...cap, words: ws.map((w, j) => ({ ...w, accent: j === k })) }; }
    return cap;
  }
  function capEl(cap, plain) {
    const st = R.style, W = $("#player").clientWidth, one = cap.words.length === 1, hl = hlNow();
    if (splitOn()) {   // 0.61.0: a small label of 2 or 3 words in the pop colour, as the build draws it
      const col = { ...(R.colors || {}), ...(S.colors || {}) }, e = document.createElement("div"), b = document.createElement("span"); e.className = "capov seam";
      const ws = cap.words.slice(0, 3).map((w) => w.text.replace(/[.,!?;:]+$/, "")); b.textContent = st.case === "lower" ? ws.join(" ").toLowerCase() : ws.join(" ");
      Object.assign(e.style, { top: capTop(cap) / 19.2 + "%", fontSize: (50 / 1080) * W + "px" }); Object.assign(b.style, { background: col.pop || "#C9663D", color: col.main || "#141414" });
      e.append(b); return e;
    }
    const el = document.createElement("div"); el.className = "capov" + (st.editorial && !one ? " ed" : "");
    Object.assign(el.style, { top: capTop(cap) / 19.2 + "%", fontFamily: "rb, inherit", fontWeight: "600", fontSize: ((hl.size || st.capSize) / 1080) * W * (one ? 1.35 : 1) + "px", color: hl.words || st.cap });
    for (const w of cap.words) {
      const s = document.createElement("span");
      if (w.accent) {
        s.className = "a"; s.style.color = hl.text;
        if (!plain) Object.assign(s.style, { fontFamily: "ra, Georgia, serif", fontStyle: "italic", fontSize: (st.editorial ? 1.7 : 1.12) + "em" });
        if (hl.bg !== "none") Object.assign(s.style, { background: hl.bg, padding: ".02em .18em .08em", borderRadius: ".16em", textShadow: "none" });
      }
      const t = w.text.replace(/[.,!?;:]+$/, ""); s.textContent = (st.case === "lower" ? t.toLowerCase() : t) + " "; el.appendChild(s);
    }
    if (hl.box && hl.box !== "none") { const wrap = document.createElement("span"); Object.assign(wrap.style, { background: hl.box, padding: ".05em .25em", borderRadius: ".2em", lineHeight: "1.5", textShadow: "none" }); wrap.append(...el.childNodes); el.appendChild(wrap); }
    return el;
  }
  function marks(c) { const cap = CAPS.find((x) => !x.gone && c >= x.start && c < x.end); nowWord(P.toSrc(c)); $$(".caprow").forEach((r) => r.classList.toggle("now", !!cap && +r.dataset.ci === cap.ci)); return cap; }
  // over a built or live preview, only the pictures the build hasn't drawn yet are laid on; redrawn only when the set changes
  let ovKey = null;
  function pendingOv(c) { const key = GFX.filter((g) => g.pending && !g.gone && g.state !== "d" && c >= g.start && c < g.end).map((g) => g.id + ":" + g.place.join(",") + g.imgUrl).join("|"); if (key === ovKey) return; ovKey = key; overlay(c); }
  function refreshOv() { if (!R || !P) return; if (kind === "rough") { if (mode === "paused") overlay(pos); } else { ovKey = null; pendingOv(pos); } }
  function overlay(c) {
    ov.textContent = ""; splitView();
    if (!R || mode === "line" || c == null) return;
    // 0.51.0: a picture or GIF the person just picked plays in the preview right away, over a built or live preview too,
    // since the build hasn't drawn it yet. The dashed boxes for everything else are for the rough preview only.
    for (const g of GFX) if (!g.gone && g.state !== "d" && c >= g.start && c < g.end && (kind === "rough" || g.pending)) {
      const [x, y, w, h] = g.place || [90, 200, 900, 500], b = document.createElement("div"); b.className = "gbox"; b.textContent = g.kind;
      Object.assign(b.style, { left: x / 10.8 + "%", top: y / 19.2 + "%", width: w / 10.8 + "%", height: h / 19.2 + "%" });
      if (g.imgUrl) { b.style.backgroundImage = `url(${JSON.stringify(g.imgUrl)})`; b.textContent = ""; b.classList.add("pic"); if (g.type === "cutaway") b.classList.add("full"); }
      if (g.group && g.rotate) b.style.transform = `rotate(${g.rotate}deg)`;
      ov.appendChild(b);
    }
    if (kind !== "rough") return;
    const cap = marks(c);
    if (cap && cap.pos !== "hide") { const el = capEl(shown(cap, c), capMode() === "spoken"); ov.appendChild(el); let fs = parseFloat(el.style.fontSize); for (let i = 0; i < 25 && el.scrollWidth > el.clientWidth + 1; i++) { fs *= 0.92; el.style.fontSize = fs + "px"; } }
  }
  function nowWord(src) { $$("#tx .w.now").forEach((e) => e.classList.remove("now")); const i = R.words.findIndex((w) => src >= w.s && src < w.e); if (i >= 0) $(`#tx .w[data-i="${i}"]`)?.classList.add("now"); }

  // ---------- Trim: what you say ----------
  const FSNAME = { doubled: "doubled word", restart: "false start", "cut-off": "broken-off word", retake: "said twice" };
  // 0.54.0: pacing and speed for this reel, on the Cut tab. Both change the rough preview as soon as they are tapped (the
  // plan is recomputed in the page); the finished reel takes them at the next build, which makes a new cut. The reel
  // starts on what its draft was made with; tapping that option again clears the pick.
  const PACE_NAMES = [["natural", "Relaxed", "Only long pauses are shortened."], ["tight", "Tight", "Most pauses are shortened."], ["fast", "Quick", "Every pause is cut short."]];
  function renderPace() {
    const box = $("#pace"); if (!box || !R || !P) return; box.textContent = "";
    const pm = (R.pacing || {}).pause_min, base = (Object.entries(ReelCore.PACES).find(([, v]) => v.pause_min === pm) || [""])[0], cur = ReelCore.PACES[S.pace] ? S.pace : base;
    const rs = Math.round((R.speed || 1.1) * 100) / 100, sp = ReelCore.speedPick(S) || rs, speeds = [[1, "As you spoke"], [1.1, "A little faster"], [1.2, "Faster"]]; if (!speeds.some(([v]) => v === rs)) speeds.push([rs, "This reel's draft"]); speeds.sort((a, b) => a[0] - b[0]);
    const tag = () => el("span", { className: "who", textContent: "Plays in the rough preview now" });
    const row = (name, opts, on, pick) => { const three = el("div", { className: "three" }); three.setAttribute("role", "group"); three.setAttribute("aria-label", name);
      for (const [v, title, what] of opts) { const b = el("button", { type: "button" }, el("b", { textContent: title }), el("small", { textContent: what })); b.dataset[name === "Pauses" ? "pace" : "speed"] = String(v); b.setAttribute("aria-pressed", String(v === on)); b.addEventListener("click", () => mutate(() => pick(v))); three.append(b); }
      box.append(el("h3", {}, name, tag()), three); };
    box.append(el("h2", { textContent: "Pace" }), el("p", { className: "lede", textContent: "How much quiet is trimmed and how fast you play. This reel only." }));
    row("Pauses", PACE_NAMES, cur, (v) => { if (v === base) delete S.pace; else S.pace = v; });
    row("Speed", speeds.map(([v, what]) => [v, (Math.round(v * 100) % 10 ? v.toFixed(2) : v.toFixed(1)) + "×", what]), sp, (v) => { if (v === rs) delete S.speed; else S.speed = v; });
    const changed = !!ReelCore.PACES[S.pace] || !!ReelCore.speedPick(S), note = el("p", { className: "hint", textContent: `Your reel runs ${fmt(P.cutDur)} this way. ` + (changed ? "Your finished reel changes at the next build, which makes a new cut and takes a few minutes. " : "") });
    if (changed) { const back = el("button", { type: "button", className: "b sm", textContent: "Back to how the draft was made" }); back.dataset.paceback = "1"; back.addEventListener("click", () => mutate(() => { delete S.pace; delete S.speed; })); note.append(back); }
    box.append(note);
  }
  function renderWords() {
    const tx = $("#tx"); tx.textContent = "";
    const cut = new Set(S.cut || R.proposedCut), fb = new Set(S.restoredFillers), pz = new Map(P.pauses.map((p) => [p.after, p]));
    const FS = new Map(); for (const f of R.falseStarts || []) f.w.forEach((i, k) => FS.set(i, { f, last: k === f.w.length - 1 }));
    const sents = []; let cur = [];
    R.words.forEach((w, i) => { cur.push(i); if (/[.?!]$/.test(w.text) || i === R.words.length - 1) { sents.push(cur); cur = []; } });
    for (const idx of sents) {
      const row = document.createElement("div"); row.className = "sent";
      const ts = document.createElement("button"); ts.className = "ts"; ts.type = "button"; ts.textContent = fmt(R.words[idx[0]].s); ts.title = "Hear this line from your raw clip";
      ts.addEventListener("click", () => playLine(R.words[idx[0]].s, R.words[idx[idx.length - 1]].e + 0.2));
      const ws = document.createElement("div"); ws.className = "words";
      for (const i of idx) {
        const w = R.words[i], s = document.createElement("span");
        s.className = "w" + (w.filler ? " filler" + (fb.has(i) ? " back" : "") : cut.has(i) ? " cut" : "");
        s.tabIndex = 0; s.setAttribute("role", "button"); s.dataset.i = i; s.textContent = w.text;
        s.title = w.filler ? (fb.has(i) ? "Kept. Tap to remove it again" : (w.stumble ? "Repeated word" : "Filler") + " removed for you. Tap to keep it") : cut.has(i) ? "Cut. Tap to bring it back" : "Tap to cut";
        const fs = FS.get(i);
        if (fs) { s.classList.add("fs"); s.title = `${FSNAME[fs.f.kind] || "false start"}: ${fs.f.why}. ${cut.has(i) ? "Tap to keep it" : "Kept. Tap to cut it"}`; }
        ws.appendChild(s);
        if (fs && fs.last) {   // Modified by By Mel Ross: a keep/cut toggle for the whole repeat; the choice is remembered across exports
          const l = document.createElement("button"), isCut = fs.f.w.some((x) => cut.has(x)); l.type = "button"; l.className = "fsl" + (isCut ? "" : " kept");
          l.textContent = `${isCut ? "Cut" : "Kept"}: ${FSNAME[fs.f.kind] || "false start"}`; l.title = isCut ? "Tap to keep this repeat. It stays kept when the reel is exported again" : "Kept. Tap to cut it";
          l.addEventListener("click", () => mutate(() => { const set = new Set(S.cut || R.proposedCut); fs.f.w.forEach((x) => (isCut ? set.delete(x) : set.add(x))); S.cut = [...set].sort((a, b) => a - b); }));
          ws.appendChild(l);
        }
        const p = pz.get(i);
        if (p) {
          const b = document.createElement("button"); b.type = "button"; b.className = "pz" + (p.kept ? " kept" : "");
          b.textContent = `pause ${p.len.toFixed(1)} s ${p.kept ? "kept" : "trimmed"}`; b.title = p.kept ? "Pause kept. Tap to trim it" : "Pause trimmed to about 0.1 s. Tap to keep it";
          b.addEventListener("click", () => mutate(() => {
            const keepDefault = (R.keepPauses || []).includes(i);
            S.restoredPauses = S.restoredPauses.filter((x) => x !== i); S.trimmedPauses = S.trimmedPauses.filter((x) => x !== i);
            if (p.kept) { if (keepDefault) S.trimmedPauses.push(i); } else if (!keepDefault) S.restoredPauses.push(i);
          }));
          ws.appendChild(b);
        }
      }
      row.append(ts, ws); tx.appendChild(row);
    }
    $("#reelname").textContent = `${R.title} · ${fmt(R.srcDur)} raw, ${fmt(P.cutDur)} as a reel`;
  }
  (function wireWords() {
    const tx = $("#tx"); let drag = null;
    const toggle = (i, val) => { const set = new Set(S.cut || R.proposedCut); val ? set.add(i) : set.delete(i); S.cut = [...set].sort((a, b) => a - b); };
    const filler = (i) => { const fb = new Set(S.restoredFillers); fb.has(i) ? fb.delete(i) : fb.add(i); S.restoredFillers = [...fb]; };
    tx.addEventListener("pointerdown", (e) => {
      const w = e.target.closest(".w"); if (!w) return; e.preventDefault(); const i = +w.dataset.i;
      if (R.words[i].filler) { mutate(() => filler(i)); return; }
      pushUndo(); drag = { start: i, val: !(S.cut || R.proposedCut).includes(i), base: JSON.stringify(S.cut || R.proposedCut) };
      toggle(i, drag.val); recompute(); renderWords();
    });
    tx.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const w = document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".w"); if (!w) return;
      S.cut = JSON.parse(drag.base); const j = +w.dataset.i, [lo, hi] = drag.start < j ? [drag.start, j] : [j, drag.start];
      for (let i = lo; i <= hi; i++) if (!R.words[i].filler) toggle(i, drag.val);
      recompute(); renderWords();
    });
    window.addEventListener("pointerup", () => { if (!drag) return; drag = null; renderAll(); setPos(pos); queueSave(); syncUndo(); });
    tx.addEventListener("keydown", (e) => {
      const w = e.target.closest(".w"); if (!w || (e.key !== "Enter" && e.key !== " ")) return; e.preventDefault(); const i = +w.dataset.i;
      mutate(() => { if (R.words[i].filler) filler(i); else toggle(i, !(S.cut || R.proposedCut).includes(i)); });
    });
  })();

  // ---------- Trim: captions ----------
  function renderCaps() {
    const box = $("#caps"); box.textContent = "";
    const live = CAPS.filter((c) => !c.gone);
    for (const c of CAPS) {
      const src = (S.captions || R.captions)[c.ci];
      const row = document.createElement("div"); row.className = "caprow" + (c.gone ? " gone" : ""); row.dataset.ci = c.ci;
      const ts = document.createElement("button"); ts.className = "ts"; ts.type = "button";
      const cw = document.createElement("div"); cw.className = "cw";
      if (c.gone) { ts.textContent = "cut"; ts.disabled = true; cw.textContent = src.text || src.w.map((i) => R.words[i].text).join(" "); row.append(ts, cw, document.createElement("span")); box.appendChild(row); continue; }
      ts.textContent = fmt(c.start); ts.title = "Play from this caption"; ts.addEventListener("click", () => playFrom(c.start));
      c.words.forEach((w, k) => {
        const b = document.createElement("button"); b.type = "button"; b.className = "x" + (w.accent ? " acc" : ""); b.textContent = w.text; b.setAttribute("aria-pressed", String(!!w.accent));
        b.title = w.accent ? "Highlighted. Tap for plain" : "Tap to highlight this word";
        b.addEventListener("click", () => mutate(() => {
          const cc = capsEditable()[c.ci];
          if (cc.text) { const a = new Set(cc.accText || []); a.has(k) ? a.delete(k) : a.add(k); cc.accText = [...a]; }
          else { const a = new Set(cc.acc || []); a.has(w.i) ? a.delete(w.i) : a.add(w.i); cc.acc = [...a]; }
        }));
        cw.appendChild(b);
      });
      if (c.overlapFixed) { const f = document.createElement("span"); f.className = "flag"; f.textContent = "shortened so it doesn't overlap the next"; cw.appendChild(f); }
      const tools = document.createElement("div"); tools.className = "tools";
      const tool = (label, title, fn) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.title = title; b.dataset.tool = label; b.addEventListener("click", fn); tools.appendChild(b); };
      tool("edit", "Fix the wording", () => {
        const inp = document.createElement("input"); inp.type = "text"; inp.value = c.words.map((w) => w.text).join(" "); inp.setAttribute("aria-label", "Caption wording");
        let done = false;
        const finish = (keep) => { if (done) return; done = true; if (!keep) { renderCaps(); return; }
          if (inp.value.trim() === c.words.map((w) => w.text).join(" ")) { renderCaps(); return; }   // 0.52.2: nothing was retyped, so nothing changes (it used to clear the highlighted words and add an Undo step)
          const val = inp.value.trim(), orig = src.w.filter((i) => !P.removed(i)).map((i) => R.words[i].text).join(" ");
          mutate(() => { const cc = capsEditable()[c.ci]; if (!val || val === orig) { delete cc.text; delete cc.accText; } else { cc.text = val; cc.accText = []; } }); };
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); });
        inp.addEventListener("blur", () => finish(true));
        cw.replaceWith(inp); tools.remove(); inp.focus();
      });
      tool("−0.1", "Start 0.1 s earlier", () => mutate(() => { const cc = capsEditable()[c.ci]; cc.nudge = +Math.max(-1, (cc.nudge || 0) - 0.1).toFixed(2); }));
      tool("+0.1", "Start 0.1 s later", () => mutate(() => { const cc = capsEditable()[c.ci]; cc.nudge = +Math.min(1, (cc.nudge || 0) + 0.1).toFixed(2); }));
      const next = live[live.indexOf(c) + 1];
      if (next) tool("merge", "Join with the next caption", () => mutate(() => {
        const arr = capsEditable(), a = arr[c.ci], b = arr[next.ci], words = (x) => x.text || x.w.map((i) => R.words[i].text).join(" ");
        if (a.text || b.text) { a.text = [words(a), words(b)].join(" "); a.accText = []; }
        a.w = a.w.concat(b.w); a.acc = (a.acc || []).concat(b.acc || []); arr.splice(next.ci, 1);
      }));
      row.append(ts, cw, tools); box.appendChild(row);
    }
  }

  // ---------- Style: look, captions, and the graphics laid out on the reel's own line (Added by By Mel Ross, 0.41.0) ----------
  // Every control writes the same choices the current Edit page writes (theme, colors, capmode, layout, highlight, board,
  // wanted, amount), so the import and the build need nothing new. The live preview redraws after each one.
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); for (const k of kids) if (k != null) e.append(k); return e; };
  const HEX = /^#[0-9a-f]{6}$/i;
  // 0.50.0: the look is picked once, on the My style page. This tab only says which style the reel is in. A reel that had
  // its own look picked before keeps it, with 1 button to go back to My style.
  let MYSTYLE = null;
  function renderStyleLine() {
    const own = S.theme != null && S.theme !== "" ? (R.themes || []).find((t) => t.id === S.theme) : null, mine = MYSTYLE ? (MYSTYLE.themes || []).find((t) => t.id === MYSTYLE.theme) : null;
    $("#styleline").textContent = own ? `This reel has its own look, ${own.name}, picked before My style existed.` : MYSTYLE ? `This reel is in your style: ${mine ? mine.name : "your brand as it is"}. You set it once, for every reel.` : "Your look, colors and captions come from My style. You set them once, for every reel.";
    $("#styleback").hidden = !own;
  }
  $("#styleback").addEventListener("click", () => mutate(() => { S.theme = null; }));
  fetch("/api/my-style").then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.ok) { MYSTYLE = j; if (R) renderStyleLine(); } }).catch(() => {});
  function renderLooks() {
    renderStyleLine();
    const box = $("#looks"), cur = S.theme ?? R.theme ?? ""; box.textContent = "";
    for (const t of [{ id: "", name: "My brand", summary: "Your brand's own fonts and shapes, with no look laid over them." }, ...(Array.isArray(R.themes) ? R.themes : [])]) {
      const b = el("button", { type: "button", className: "lookcard" }, el("b", { textContent: t.name }), el("span", { textContent: t.summary || "" }));
      b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(t.id === cur)); b.dataset.look = t.id;
      b.addEventListener("click", () => mutate(() => { S.theme = t.id === (R.theme ?? "") ? null : t.id; }));
      box.append(b);
    }
    const base = R.colors || {}, now = { ...base, ...(S.colors || {}) }, sw = $("#swatches"); sw.textContent = ""; $("#colorreset").textContent = "";
    for (const [k, name, what] of [["main", "Main", "text and dark shapes"], ["pop", "Pop", "highlights and accents"], ["light", "Light", "card backgrounds"]]) {
      if (!HEX.test(now[k] || "")) continue;
      const inp = el("input", { type: "color", value: now[k] }); inp.setAttribute("aria-label", name + " color"); inp.dataset.color = k;
      inp.addEventListener("change", () => mutate(() => { S.colors = { ...base, ...(S.colors || {}), [k]: inp.value.toUpperCase() }; }));
      sw.append(el("label", {}, inp, el("span", { innerHTML: `<b>${name}</b>: ${what}` })));
    }
    if (S.colors) { const r = el("button", { type: "button", className: "b sm", textContent: "Reset" }); r.addEventListener("click", () => mutate(() => { S.colors = null; })); $("#colorreset").append(r); }
    $("#colornote").textContent = S.colors ? "This reel has its own colors." : "Your brand colors. Every look uses these 3.";
    renderTitleEnd();
  }
  // 0.63.1: the color of the last line of a two-line title, for this reel. One tap writes it to the reel's own look settings
  // (edit.json "look"), which a build keeps. It colors the words themselves: no box behind them (a box comes from *stars* in a title's text).
  const TITLE_END = [["#F6E27A", "Butter yellow"], ["#F08A4B", "Bright orange"], ["#99C5C4", "Pastel Turquoise"], ["#DBE5A9", "Grossular Green"], ["#FFCDB6", "Peach Mousse"], ["#D8A0C3", "Pastel Lavender"], ["#B7D1EA", "Nantucket Breeze"], ["#FFFFFF", "White"]];
  function renderTitleEnd() {
    const box = $("#titleend"); if (!box) return;
    const now = TU && TU.highlightColor ? TU.highlightColor.title : null; box.textContent = "";
    const set = async (hex) => {
      try { const j = await (await fetch("/api/highlight-color", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ color: hex, part: "title" }) })).json(); if (!j.ok) throw new Error(j.error || "that didn't save"); TU = j.state; renderTitleEnd(); $("#titleendnote").textContent = hex ? "Saved for this reel. It shows in your next build." : "Back to the look's own color. It shows in your next build."; }
      catch (e) { $("#titleendnote").textContent = e.message; }
    };
    const none = el("button", { type: "button", className: "b sm", textContent: "As the look has it" }); none.setAttribute("role", "radio"); none.setAttribute("aria-checked", String(!now)); none.addEventListener("click", () => set(""));
    box.append(none);
    for (const [hex, name] of TITLE_END) {
      const b = el("button", { type: "button", className: "hldot" }); b.setAttribute("role", "radio"); b.setAttribute("aria-label", name); b.title = name; b.setAttribute("aria-checked", String(now === hex)); b.style.setProperty("--sw", hex); b.dataset.titleend = hex;
      b.addEventListener("click", () => set(hex)); box.append(b);
    }
    if (now && !TITLE_END.some(([h]) => h === now)) { const b = el("button", { type: "button", className: "hldot" }); b.setAttribute("role", "radio"); b.setAttribute("aria-label", "Your color " + now); b.title = now; b.setAttribute("aria-checked", "true"); b.style.setProperty("--sw", now); box.append(b); }
  }
  const CAPMODES = [["phrase", "Only words I mark", "The words you tap on the Cut tab get the highlight color."], ["spoken", "Each word as I say it", "Every word lights up while you say it."], ["word", "One word at a time", "Captions show 1 word at a time, big."]];
  const layoutNow = () => S.layout || (R.style && R.style.layout) || "captions-low";
  function renderCapStyle() {
    const modes = $("#capmodes"), cur = capMode(); modes.textContent = "";
    for (const [id, name] of CAPMODES) {
      const b = el("button", { type: "button", textContent: name }); b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(id === cur)); b.dataset.capmode = id;
      b.addEventListener("click", () => mutate(() => { S.capmode = id; })); modes.append(b);   // a pick here is kept, whatever look is chosen later
    }
    $("#capmodenote").textContent = (CAPMODES.find((m) => m[0] === cur) || CAPMODES[0])[2];
    const lay = $("#caplay"); lay.textContent = "";
    for (const [id, name] of [["captions-low", "Low, under my face"], ["captions-high", "High, above my head"], ["split", "Split screen: me in the bottom half"]].filter(([id]) => id !== "split" || layoutNow() === "split")) {   // split is a different reel layout, so it only shows when the reel is already in it (so it can be switched away from)
        // 0.61.0: the Split screen style
      const b = el("button", { type: "button", textContent: name }); b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(S.capY == null && id === layoutNow())); b.dataset.lay = id;
      b.addEventListener("click", () => mutate(() => { S.layout = id === ((R.style && R.style.layout) || "captions-low") ? null : id; S.capY = null; })); lay.append(b);   // a preset replaces a dragged height
    }
    const hl = hlNow(), row = $("#capstyle"), rst = $("#capreset"), set0 = (rst.textContent = ""), set = (patch) => mutate(() => { S.highlight = { ...hlNow(), ...patch }; }); row.textContent = "";
    const main = () => ((S.colors || {}).main || (R.colors || {}).main || "#141414").toUpperCase();
    const pick = (name, key, val, off) => { const inp = el("input", { type: "color", value: HEX.test(val || "") ? val : "#FFFFFF", disabled: !!off }); inp.setAttribute("aria-label", name); inp.dataset.hl = key;
      inp.addEventListener("change", () => set({ [key]: inp.value.toUpperCase() })); row.append(el("label", {}, inp, el("b", { textContent: name }))); };
    const size = el("input", { type: "range", min: 36, max: 160, step: 2, value: hl.size || 96, id: "csize" });   // 0.61.1: down to 36 (was 60)
    size.setAttribute("aria-label", "Caption size");
    const sizeLab = el("b", { textContent: "Size " + size.value });
    size.addEventListener("input", () => { sizeLab.textContent = "Size " + size.value; }); size.addEventListener("change", () => set({ size: +size.value }));
    row.append(el("label", {}, sizeLab, size));
    if (HEX.test(hl.words || "")) pick("Caption color", "words", hl.words);
    if (HEX.test(hl.text || "")) pick("Highlight color", "text", hl.text);
    const boxOn = hl.bg && hl.bg !== "none", allOn = hl.box && hl.box !== "none";
    const c1 = el("input", { type: "checkbox", checked: !!boxOn, id: "hlon" }); c1.addEventListener("change", () => set(c1.checked ? { bg: (hl.text || "#FFFFFF").toUpperCase(), text: main(), textWas: hl.text } : { bg: "none", ...(hl.textWas ? { text: hl.textWas } : {}) }));   // unticking gives the word its color back
    row.append(el("label", {}, c1, el("b", { textContent: "Box behind the highlighted word" })));
    if (boxOn) pick("Its color", "bg", hl.bg);
    const c2 = el("input", { type: "checkbox", checked: !!allOn, id: "cbon" }); c2.addEventListener("change", () => set(c2.checked ? { box: "#FFFFFF", ...(/^#fff/i.test(hl.words || "") ? { words: main() } : {}) } : { box: "none" }));
    row.append(el("label", {}, c2, el("b", { textContent: "Box behind all the words" })));
    if (allOn) pick("Its color", "box", hl.box);
    if (S.highlight || S.capmode || S.layout || S.capY != null) { const r = el("button", { type: "button", className: "b sm", textContent: "Reset" }); r.addEventListener("click", () => mutate(() => { S.highlight = null; S.capmode = null; S.layout = null; S.capY = null; })); rst.append(r); }
    { const sm = $("#capsample"); sm.textContent = ""; const px = Math.round((hl.size || 96) * 0.3), boxA = hl.box && hl.box !== "none", boxH = hl.bg && hl.bg !== "none"; sm.style.fontSize = px + "px";   // the sample shows the words, the highlight and the boxes as set
      const w = (t) => { const s = el("span", { textContent: t }); s.style.color = HEX.test(hl.words || "") ? hl.words : "#FFFFFF"; if (boxA) { s.className = "sw"; s.style.background = hl.box; } return s; };
      const a = el("span", { className: "sa", textContent: "simple" }); a.style.color = HEX.test(hl.text || "") ? hl.text : "#FFFFFF"; if (boxH) a.style.background = hl.bg;
      sm.append(w("make it "), a, w(" clear")); }
    // 0.61.4: say so when the words can't be read on their box, and what the build does about it (build_reel.py _readable)
    { const lum = (h) => { const c = [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
      const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }, ok = (a, b) => !(HEX.test(a || "") && HEX.test(b || "")) || ratio(a, b) >= 2.5;
      const bad = []; if (allOn && !ok(hl.words, hl.box)) bad.push("the words on their box"); if (!ok(hl.text, boxOn ? hl.bg : allOn ? hl.box : "")) bad.push("the highlighted word on its box");
      if (bad.length) row.append(el("p", { className: "hint warn", id: "capwarn", textContent: `These colors are too close to read: ${bad.join(" and ")}. Pick a darker or lighter color, or the build picks one that reads.` })); }
    $("#capnote").textContent = S.highlight || S.capmode || S.layout || S.capY != null ? "Changed for this reel only. They stay as you set them." : "These follow your style until you change one.";
  }
  // --- graphics on the line ---
  const KEEP = { k: "Keep", c: "Change", d: "Remove" };
  const KINDS = [["choose", "You choose what fits", ""], ["title", "Big headline", ""], ["list", "List that builds row by row", ""], ["checks", "Check or X list", ""], ["label", "Small label", ""], ["note", "Handwritten note on taped paper", ""], ["number", "Number or stat card", ""],
    ["photo", "My photo or screenshot", "Add the picture after, with the button on its card."], ["clip", "My video clip or screen recording", "Add the clip after, with the button on its card. It plays without sound."], ["gif", "GIF", "Say what the GIF should be."],
    ["carousel", "Animation: picture carousel", "Needs 3 or more pictures from you."], ["chart", "Animation: chart that draws itself", "Say the numbers."], ["counter", "Animation: number that counts up", "Say the number."], ["follow", "Animation: words written across the screen", ""], ["social", "Animation: comment, message or notification", "Say what it should read."], ["orbit", "Photos circling my head", "Needs 1 to 6 pictures from you. Mac only."]];
  const WORD_FIELDS = { title: [["text", "Words"]], tag: [["text", "Words"]], cta: [["text", "Words"]], note: [["text", "Words"]], quote: [["text", "Words"]], arctitle: [["text", "Arched words"], ["sub", "Line under it"]], card: [["title", "List title"], ["rows", "Rows, one per line"]], chips: [["title", "Title"]],
    stat: [["value", "The number"], ["label", "Words above it"], ["delta", "The change"]], xlist: [["items", "Lines, one per line"]], shot: [["label", "Label"]] };
  const WHERE = [["", "As planned"], ["center", "Middle (covers part of my face)"], ["top-center", "Top, above my head"], ["top-left", "Top left"], ["top-right", "Top right"], ["middle-left", "Left of my face"], ["middle-right", "Right of my face"], ["lower", "Bottom (lower third)"]];
  const LAYER = [["", "As planned"], ["front", "In front of my face"], ["behind", "Behind my head (Mac only)"]];
  const AMOUNT = { few: ["Few", "about 1 every 10 seconds"], some: ["Some", "about 1 every 5 seconds"], lots: ["Lots", "about 1 every 3 seconds"] };
  let selG = null;
  const boardOf = (id) => S.board[id] || {};
  const capText = (c) => c.words.map((w) => w.text).join(" ");
  const capAt = (t) => { const live = CAPS.filter((c) => !c.gone); return live.find((c) => t >= c.start && t < c.end) || live.filter((c) => c.start <= t).pop() || live[0] || null; };
  // --- the line: blocks you can drag in time, and zoom (0.44.0, moved here from the Touch-ups timeline) ---
  const SIZABLE = new Set(["title", "arctitle", "note", "quote", "sticker", "popup", "polaroids", "xlist", "stat"]);   // the kinds build_reel.py can size by itself
  const FREE = new Set(["popup", "sticker"]), UPDOWN = new Set(["tag", "title", "cta", "quote", "chips", "columns", "note", "shot", "stat"]);
  let tlZoom = 1, tlDragging = false;
  const snapTime = (t) => { let best = t, d = 0.18; for (const c of CAPS) if (!c.gone) for (const w of c.words) if (Math.abs(w.t - t) < d) { d = Math.abs(w.t - t); best = w.t; } return best; };   // snaps to the start of a word when close
  function renderLine() {
    if (tlDragging) return;
    const tl = $("#tl"), D = Math.max(1, P.cutDur); tl.textContent = ""; tl.style.width = tlZoom * 100 + "%";
    // 0.61.2: zoom is a slider from the whole reel (1x) to 6x, in place of the Whole reel / Closer / Closest buttons. It is
    // made once so a redraw in the middle of a drag doesn't take it out from under the finger.
    const zb = $("#tlzoom");
    if (!zb.querySelector("input")) {
      const r = el("input", { type: "range", min: 1, max: 6, step: 0.5, id: "tlz" }), out = el("span", { id: "tlzout" }); r.setAttribute("aria-label", "Timeline zoom, from the whole reel to 6 times closer");
      r.addEventListener("input", () => { tlZoom = +r.value; renderLine(); const w = $("#tlwrap"), t2 = $("#tl"); w.scrollLeft = Math.max(0, (pos / Math.max(1, P.cutDur)) * t2.scrollWidth - w.clientWidth / 2); });
      zb.textContent = ""; zb.append(el("label", {}, el("span", { textContent: "Zoom" }), r), out);
    }
    zb.querySelector("input").value = String(tlZoom); $("#tlzout").textContent = tlZoom === 1 ? "Whole reel" : `${tlZoom}x closer`;
    const W = Math.max(200, tl.clientWidth || 600 * tlZoom);
    for (let t = 0; t < D; t += D / tlZoom > 90 ? 20 : D / tlZoom > 25 ? 10 : D / tlZoom > 8 ? 2 : 1) tl.append(el("span", { className: "tick", textContent: fmt(t), style: `left:${(t / D) * 100}%` }));
    const lanes = [], items = [];
    for (const g of GFX) items.push({ id: g.id, g, start: g.gone ? 0 : g.start, end: g.gone ? 0.1 : g.end, label: g.kind, cls: (boardOf(g.id).state || "k") + (g.gone ? " gone" : "") + (g.dragged ? " dragged" : ""), title: `${g.kind}: ${g.what}` });
    for (const w of S.wanted || []) if (!w.done && !w.self) { const c = askedCap(w); items.push({ id: w.id, start: c ? c.start : 0, end: (c ? c.start : 0) + 2, label: "New: " + (KINDS.find((k) => k[0] === w.kind) || KINDS[0])[1], cls: "w", title: "A graphic you asked for" }); }
    items.sort((a, b) => a.start - b.start);
    const minW = (D * 60) / W;   // a block is never thinner than a finger
    for (const it of items) {
      let lane = lanes.findIndex((end) => end <= it.start); if (lane < 0) { lane = lanes.length; lanes.push(0); }
      lanes[lane] = Math.max(it.end, it.start + minW) + D * 0.004;
      const b = el("button", { type: "button", className: "tlb " + it.cls, textContent: it.label, title: it.title, style: `left:${(it.start / D) * 100}%;width:${(Math.max(it.end - it.start, minW) / D) * 100}%;top:${20 + lane * 36}px` });
      b.dataset.g = it.id; b.setAttribute("aria-pressed", String(it.id === selG));
      const pick = () => { selG = it.id; selYou = null; seekCut(Math.min(D - 0.1, it.start + 0.4)); renderScenes(); renderLine(); renderDetail(); drawSel(); };
      b.addEventListener("click", (e) => { e.stopPropagation(); if (b.dataset.moved) { delete b.dataset.moved; return; } pick(); });
      if (it.g && !it.g.gone && boardOf(it.id).state !== "d") {
        const grip = el("i", { className: "grip", title: "Drag to change how long it stays" }); b.append(grip);
        b.addEventListener("pointerdown", (e) => {
          if (e.button) return; const resize = e.target === grip, x0 = e.clientX, per = D / tl.getBoundingClientRect().width, s0 = it.start, len0 = it.end - it.start; let moved = false, ns = s0, nl = len0;
          try { b.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer has nothing to capture */ }
          const move = (ev) => { const dt = (ev.clientX - x0) * per; if (Math.abs(ev.clientX - x0) < 4 && !moved) return; moved = true; tlDragging = true; b.classList.add("drag");
            if (resize) { nl = Math.max(0.3, Math.min(len0 + dt, D - s0)); b.style.width = (Math.max(nl, minW) / D) * 100 + "%"; }
            else { ns = snapTime(Math.max(0, Math.min(s0 + dt, D - 0.3))); b.style.left = (ns / D) * 100 + "%"; } };
          const up = () => { b.removeEventListener("pointermove", move); b.classList.remove("drag"); tlDragging = false; if (!moved) return; b.dataset.moved = "1"; selG = it.id;
            mutate(() => { const cur = { ...boardOf(it.id) }; if (resize) cur.len = +nl.toFixed(2); else cur.shift = +((cur.shift || 0) + (ns - s0)).toFixed(2); S.board[it.id] = cur; }); seekCut(Math.min(D - 0.1, (resize ? s0 : ns) + 0.4)); drawSel(); };
          b.addEventListener("pointermove", move); b.addEventListener("pointerup", up, { once: true }); b.addEventListener("pointercancel", up, { once: true });
        });
        b.addEventListener("keydown", (e) => { if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return; e.preventDefault(); selG = it.id; const step = e.key === "ArrowLeft" ? -0.1 : 0.1;
          mutate(() => { const cur = { ...boardOf(it.id) }; if (e.shiftKey) cur.len = +Math.max(0.3, (cur.len ?? it.end - it.start) + step).toFixed(2); else cur.shift = +((cur.shift || 0) + step).toFixed(2); S.board[it.id] = cur; }); $(`#tl .tlb[data-g="${it.id}"]`)?.focus(); });
      }
      tl.append(b);
    }
    tl.style.height = 26 + Math.max(1, lanes.length) * 36 + "px";
    tl.append(el("i", { id: "tlhead", style: `left:${(pos / D) * 100}%` }));
    const amt = $("#amount"), curA = S.amount || R.graphicsAmount || "some"; amt.textContent = ""; amt.append("How many: ");
    for (const k of ["few", "some", "lots"]) { const b = el("button", { type: "button", textContent: AMOUNT[k][0], title: AMOUNT[k][1] }); b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(k === curA)); b.dataset.amt = k;
      b.addEventListener("click", () => mutate(() => { S.amount = k === (R.graphicsAmount || "some") ? null : k; })); amt.append(b); }
    if (!items.length) tl.append(el("span", { className: "hint", textContent: "No graphics on this reel yet. Add one below.", style: "position:absolute;left:12px;top:26px" }));
  }
  $("#tl").addEventListener("click", (e) => { if (!P || e.target.closest(".tlb")) return; const r = $("#tl").getBoundingClientRect(); seekCut(((e.clientX - r.left) / r.width) * P.cutDur); drawSel(); });
  // --- on the video: the picked graphic's outline. A popup goes anywhere and snaps to the centre line; text moves up and down.
  // 0.63.0: drag the captions up or down on the video. The box sits where the captions are; the height is kept as S.capY.
  const CAPH = 190;
  function drawCapSel() {
    const box = $("#csel"), show = tab === "style" && mode === "paused" && !splitOn();
    box.hidden = !show; if (!show) return;
    Object.assign(box.style, { top: capTop(null) / 19.2 + "%", height: CAPH / 19.2 + "%" });
  }
  $("#csel").addEventListener("pointerdown", (e) => {
    const box = $("#csel"); if (e.button) return; e.preventDefault();
    const k = 1920 / $("#player").clientHeight, y0 = e.clientY, top0 = capTop(null); let ny = top0, moved = false;
    try { box.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer has nothing to capture */ }
    const move = (ev) => { moved = true; ny = Math.round(Math.max(100, Math.min(top0 + (ev.clientY - y0) * k, 1800))); box.style.top = ny / 19.2 + "%"; };
    const up = () => { box.removeEventListener("pointermove", move); if (!moved || Math.abs(ny - top0) < 4) return; mutate(() => { S.capY = ny; }); };
    box.addEventListener("pointermove", move); box.addEventListener("pointerup", up, { once: true }); box.addEventListener("pointercancel", up, { once: true });
  });
  function drawSel() {
    drawCapSel();
    const box = $("#gsel"), g = GFX.find((x) => x.id === selG);
    const show = tab === "style" && g && !g.gone && boardOf(g.id).state !== "d" && Array.isArray(g.place) && g.type !== "cutaway" && pos >= g.start - 0.05 && pos < g.end;   // a cutaway fills the frame: nothing to drag
    box.hidden = !show; $("#gguide").hidden = true; if (!show) return;
    const pic = boardOf(g.id).state === "c" && (boardOf(g.id).files || []).length > 0;   // becoming their own picture or GIF
    const [x, y, w, h] = g.place, can = FREE.has(g.type) || pic ? "any" : UPDOWN.has(g.type) ? "text" : "";
    Object.assign(box.style, { left: x / 10.8 + "%", top: y / 19.2 + "%", width: w / 10.8 + "%", height: h / 19.2 + "%" });
    box.className = can ? "" : "fixed"; box.dataset.can = can; box.dataset.g = g.id; box.textContent = "";
    box.append(el("span", { textContent: can ? "Drag to move" : g.kind }));
    box.title = can ? "" : "This kind keeps its place. Use Where on screen on its card.";
  }
  // 0.61.1: tap a graphic on the video to select it (the smallest one under the finger), so each of several pictures can be
  // picked where it sits and then dragged.
  $("#player").addEventListener("pointerdown", (e) => {
    if (tab !== "style" || mode !== "paused" || e.button || e.target.closest("#gsel")) return;
    const r = $("#player").getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 1080, y = ((e.clientY - r.top) / r.height) * 1920;
    const hit = GFX.filter((g) => !g.gone && boardOf(g.id).state !== "d" && Array.isArray(g.place) && g.type !== "cutaway" && pos >= g.start - 0.05 && pos < g.end && x >= g.place[0] && x <= g.place[0] + g.place[2] && y >= g.place[1] && y <= g.place[1] + g.place[3])
      .sort((a, b) => a.place[2] * a.place[3] - b.place[2] * b.place[3])[0];
    if (!hit || hit.id === selG) return;
    selG = hit.id; selYou = null; renderScenes(); renderDetail(); drawSel();
  });
  $("#gsel").addEventListener("pointerdown", (e) => {
    const box = $("#gsel"), can = box.dataset.can, g = GFX.find((x) => x.id === box.dataset.g); if (!can || !g || e.button) return;
    e.preventDefault(); if (mode !== "paused") stop();
    const k = 1080 / $("#player").clientWidth, x0 = e.clientX, y0 = e.clientY, [px, py, pw, ph] = g.place; let nx = px, ny = py, moved = false;
    try { box.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer has nothing to capture */ } box.style.cursor = "grabbing";
    const move = (ev) => { moved = true; ny = Math.max(0, Math.min(py + (ev.clientY - y0) * k, 1920 - ph));
      { nx = Math.max(-200, Math.min(px + (ev.clientX - x0) * k, 1280 - pw)); const centred = Math.abs(nx + pw / 2 - 540) < 24; if (centred) nx = 540 - pw / 2; $("#gguide").hidden = !centred; }
      box.style.left = nx / 10.8 + "%"; box.style.top = ny / 19.2 + "%"; };
    const up = () => { box.removeEventListener("pointermove", move); box.style.cursor = ""; $("#gguide").hidden = true; if (!moved || Math.abs(nx - px) + Math.abs(ny - py) < 4) return;
      mutate(() => { const cur = { ...boardOf(g.id) }; delete cur.where; cur.xy = can === "any" ? { x: Math.round(nx + pw / 2), y: Math.round(ny + ph / 2) } : { x: Math.round(nx + pw / 2), y: Math.round(ny) }; S.board[g.id] = cur; }); drawSel(); };
    box.addEventListener("pointermove", move); box.addEventListener("pointerup", up, { once: true }); box.addEventListener("pointercancel", up, { once: true });
  });
  // Their own picture, clip or GIF for a graphic. The file is saved in the reel folder and its path travels with the choice.
  // GIPHY search (0.43.0, moved here from the earlier Edit page): off until the person turns it on with their own key, with the
  // same warning words as Touch-ups (license review 2026-11-17). The key stays on their computer.
  const GIPHY_WARN = "Before you turn GIPHY on: GIPHY's rules say apps should not store copies of GIPHY content. To build your video, Unmess Reels has to keep a copy of each GIF you pick in your reel folder, so a reel you post with one may go against GIPHY's rules. Many GIFs are also clips from films, TV or sport that you may not have the right to use in a reel for your business. GIPHY is off unless you turn it on, and you use it at your own risk.";
  const GIPHY_SHORT = "GIPHY's rules say not to store copies of its GIFs, and a reel you post with one may conflict with them. Many GIFs are film or TV clips. Use at your own risk.";
  let giphyOpen = false;
  function uploadBtn(files, onChange) {
    const wrap = el("div", { className: "upl" });
    if (!window.REEL_STUDIO_LINKS) return wrap;
    const inp = el("input", { type: "file", accept: "image/*,video/mp4,video/quicktime,.gif,.heic,.heif,.svg,.mp4,.mov,.m4v", multiple: true, hidden: true });
    const btn = el("button", { type: "button", className: "b sm", textContent: files.length ? "Add another picture or clip" : "Use my own picture, GIF or video clip" }), msg = el("span", { className: "hint" });
    btn.addEventListener("click", () => inp.click());
    inp.addEventListener("change", async () => {
      const got = [...files];
      for (const f of inp.files) { msg.textContent = ` Uploading ${f.name}…`;
        try { const j = await (await fetch("/api/review-upload?name=" + encodeURIComponent(f.name), { method: "POST", body: f })).json(); if (!j.ok) throw new Error(j.error || "upload failed"); got.push(j.upload.src); }
        catch (e) { msg.textContent = ` ${f.name}: ${e.message}`; return; } }
      onChange(got.slice(0, 6));
    });
    const gbtn = el("button", { type: "button", className: "b sm", textContent: "Search online" }); gbtn.dataset.giphy = "1"; gbtn.title = "Search GIFs and stickers";
    const gbox = el("div", { className: "giphy", hidden: !giphyOpen }), gq = el("input", { type: "search", placeholder: "Search GIFs and stickers, for example: mind blown" }); gq.setAttribute("aria-label", "Search GIFs and stickers");
    const kind = el("select"); kind.setAttribute("aria-label", "GIFs or stickers"); kind.append(new Option("GIFs", "gifs"), new Option("Stickers (see-through)", "stickers"));
    const go = el("button", { type: "button", className: "b sm", textContent: "Search" }), grid = el("div", { className: "ggrid" }), gnote = el("p", { className: "hint" });
    const keyForm = () => {
      if (gbox.querySelector(".gkey")) return gbox.querySelector(".gkey input").focus();
      const kin = el("input", { type: "password", placeholder: "Paste your GIPHY key", autocomplete: "off" }); kin.setAttribute("aria-label", "Your GIPHY key");
      const agree = el("input", { type: "checkbox" }), save = el("button", { type: "button", className: "b sm", textContent: "Save key" }), out = el("p", { className: "hint" });
      const link = el("a", { href: "https://developers.giphy.com/dashboard/", target: "_blank", rel: "noopener", textContent: "Get one at developers.giphy.com" });
      const box = el("div", { className: "gkey" }, el("p", { className: "giphy-warn" }, el("b", { textContent: "Off until you turn it on. " }), GIPHY_WARN),
        el("p", { className: "hint" }, "To turn it on you need a free key, once. ", link, ". Choose API (not SDK), copy the key, and paste it here."), el("div", { className: "row" }, kin, save),
        el("label", { className: "hint" }, agree, " I have read the warning and want GIPHY search on"), out);
      const doSave = async () => { out.textContent = "Checking the key…";
        try { const j = await (await fetch("/api/giphy-key-save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: kin.value, agree: agree.checked }) })).json(); if (!j.ok) throw new Error(j.error || "couldn't save it");
          box.remove(); gnote.textContent = j.tested ? "GIPHY is connected." : "Key saved. This computer couldn't reach GIPHY to test it yet."; if (gq.value.trim()) search(); else gq.focus(); }
        catch (e) { out.textContent = e.message; } };
      save.addEventListener("click", doSave); kin.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doSave(); } });
      gbox.prepend(box); kin.focus();
    };
    const search = async () => {
      const q = gq.value.trim(); if (!q) return gq.focus();
      gnote.textContent = "Searching…"; grid.textContent = "";
      try {
        const { key } = await (await fetch("/api/review-giphy-key")).json(); if (!key) { gnote.textContent = ""; keyForm(); return; }
        const u = new URL(`https://api.giphy.com/v1/${kind.value}/search`); u.search = new URLSearchParams({ api_key: key, q, limit: "12", rating: "g", bundle: "messaging_non_clips" });
        const r = await fetch(u); if (r.status === 429) throw new Error("GIPHY's hourly limit is used up for this key. Try again later."); if (!r.ok) throw new Error(`GIPHY said no (${r.status}). Ask Claude to check the key.`);
        const items = ((await r.json()).data || []).map((d) => ({ id: d.id, title: d.title || "GIF", preview: d.images?.fixed_width_small?.url || d.images?.fixed_width?.url || "" })).filter((g) => /^https:\/\/[\w-]+\.giphy\.com\//.test(g.preview));
        gnote.textContent = items.length ? "Tap one to use it for this graphic." : "Nothing found. Try other words.";
        for (const g of items) { const b = el("button", { type: "button", title: g.title }, el("img", { src: g.preview, alt: g.title, loading: "lazy" }));
          b.addEventListener("click", async () => { gnote.textContent = "Adding it…";
            try { const j = await (await fetch("/api/review-giphy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: g.id }) })).json(); if (!j.ok) throw new Error(j.error || "couldn't add it"); onChange([...files, j.upload.src].slice(0, 6)); }
            catch (e) { gnote.textContent = e.message; } });
          grid.append(b); }
      } catch (e) { gnote.textContent = e.message; }
    };
    go.addEventListener("click", search); gq.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); search(); } });
    gbtn.addEventListener("click", async () => { giphyOpen = gbox.hidden; gbox.hidden = !giphyOpen; if (!giphyOpen) return; gq.focus(); try { const { key } = await (await fetch("/api/review-giphy-key")).json(); if (!key) keyForm(); } catch { /* the search says what's wrong */ } });
    const credit = el("p", { className: "giphy-mark" }, el("span", { textContent: "Powered By" }), " ", el("b", { textContent: "GIPHY" })); credit.setAttribute("aria-label", "Powered By GIPHY");
    gbox.append(el("div", { className: "row" }, gq, kind, go), gnote, grid, el("p", { className: "giphy-warn", textContent: GIPHY_SHORT }), credit);
    wrap.append(el("div", { className: "row" }, btn, gbtn, inp, msg), gbox);
    files.forEach((src, k) => {
      const clip = /\.(mp4|mov|m4v|webm)$/i.test(src), im = el(clip ? "video" : "img", { src: "/files/" + src + (clip ? "#t=0.5" : "") }); if (clip) { im.muted = true; im.playsInline = true; im.preload = "metadata"; } else im.alt = "";
      const rm = el("button", { type: "button", textContent: "×", title: "Remove this picture" }); rm.setAttribute("aria-label", "Remove this picture"); rm.addEventListener("click", () => onChange(files.filter((_, i) => i !== k)));
      wrap.append(el("span", { className: "upchip" }, im, rm));
    });
    return wrap;
  }
  function renderDetail() {
    const box = $("#gdetail"); box.textContent = "";
    if (selYou != null && P) { const sc = scenesNow().find((x) => x.id === selYou) || (plusSc && plusSc.id === selYou ? plusSc : null); if (sc) return renderAdd(box, sc); }
    const w = (S.wanted || []).find((x) => x.id === selG && !x.done && !x.self);
    if (w) {
      const rm = el("button", { type: "button", className: "b sm", textContent: "Take it back" }); rm.addEventListener("click", () => { selG = null; mutate(() => { S.wanted = S.wanted.filter((x) => x.id !== w.id); }); });
      box.append(el("div", { className: "gd" }, el("h3", { textContent: "You asked for: " + (KINDS.find((k) => k[0] === w.kind) || KINDS[0])[1] }), el("p", { className: "what", textContent: (w.note || "No details given. Claude picks.") + ` At "${w.line}".` }),
        uploadBtn(w.files || [], (files) => mutate(() => { S.wanted = S.wanted.map((x) => (x.id === w.id ? { ...x, files } : x)); })), el("p", { className: "hint" }, el("span", { className: "who c", textContent: "Needs Claude" }), " Claude makes it at your next build from your chat."), rm));
      return;
    }
    const g = GFX.find((x) => x.id === selG); if (!g) return;
    if (g.group) return renderGroup(box, g);
    const st = boardOf(g.id).state || "k", card = el("div", { className: "gd" });
    card.dataset.g = g.id;
    card.append(el("h3", { textContent: `${plainName(g)} at ${fmt(g.start)}` }), el("p", { className: "what", textContent: /^popups\//.test(g.what || "") || (g.mine && g.src) ? "" : g.what }));
    if (g.gone) card.append(el("p", { className: "warn", textContent: "Its line is cut, so this graphic won't appear." }));
    else if (g.moved) card.append(el("p", { className: "warn", textContent: "Its first word is cut, so it moved to the next kept word." }));
    const seg = el("div", { className: "seg" }); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "What to do with this graphic");
    for (const k of ["k", "c", "d"]) { const b = el("button", { type: "button", textContent: KEEP[k] }); b.dataset.state = k; b.setAttribute("aria-pressed", String(st === k));
      b.addEventListener("click", () => mutate(() => { S.board[g.id] = { ...boardOf(g.id), state: k }; })); seg.append(b); }
    if (g.mine && (g.type === "popup" || g.type === "cutaway")) {   // 0.52.0: switch their picture between a corner and the full frame
      const setFit = (v) => mutate(() => { S.wanted = (S.wanted || []).map((x) => (x.id === g.id ? (v ? { ...x, full: true } : (({ full, ...rest }) => rest)(x)) : x)); if (S.board[g.id]) { const cur = { ...S.board[g.id] }; for (const k of ["xy", "where", "scale", "layer"]) delete cur[k]; S.board[g.id] = cur; } });
      const swap = uploadBtn([], (files) => { if (files.length) mutate(() => { S.wanted = (S.wanted || []).map((x) => (x.id === g.id ? { ...x, files: [files[0]] } : x)); }); });
      card.append(el("label", { textContent: "How it shows" }), fitTiles(g.type === "cutaway" ? "full" : "", g.start, g.imgUrl || null, setFit), el("label", { textContent: "Swap the picture" }), swap, el("p", { className: "hint" }, el("span", { className: "who", textContent: "Builds from the button" })));
      if (g.type === "popup") { const more = uploadBtn([], (files) => { if (files.length) mutate(() => { S.wanted = (S.wanted || []).map((x) => (x.id === g.id ? { ...x, files: [g.src, ...files].slice(0, 6) } : x)); }); }); more.dataset.more = "1"; const mb = more.querySelector("button"); if (mb) mb.textContent = "Add another picture, GIF or clip";
        card.append(el("label", { textContent: "More pictures on this scene" }), more, el("p", { className: "hint", textContent: "Up to 6. You pick how they're arranged next." })); }
    }
    if (!g.mine && st !== "d" && Array.isArray(g.alts) && g.alts.length) card.append(tryAnother(g));   // 0.57.0
    if (!g.mine && st !== "d") { const ml = moreLooks(g); if (ml) card.append(ml); }   // 0.63.0
    if (!g.mine) card.append(seg);   // 0.52.0: on something they added themselves, Keep means nothing and Remove is "Take it out of my reel"
    if (st === "c" && !g.mine) {
      const inp = el("input", { type: "text", placeholder: "For example: make it a list of 3", value: boardOf(g.id).note || "" }); inp.id = "gnote";
      inp.addEventListener("input", () => { S.board[g.id] = { ...boardOf(g.id), state: "c", note: inp.value }; queueSave(); });
      card.append(el("label", { textContent: "What should change?" }, inp), uploadBtn(boardOf(g.id).files || [], (files) => mutate(() => {
        // 0.61.1: 2 or more of their own pictures with no note used to go to Claude, with no way to place or time each one.
        // They now take the graphic's place as a "several pictures" scene on the same word, which the card arranges.
        const cap = CAPS.find((c) => !c.gone && c.words.some((x) => x.i === g.w0));
        if (files.length >= 2 && !String(boardOf(g.id).note || "").trim() && Number.isInteger(g.w0) && !g.mine) {
          const id = "w" + Date.now().toString(36); S.board[g.id] = { state: "d" };
          S.wanted = [...(S.wanted || []), { id, ci: cap ? cap.ci : null, word: g.w0, line: cap ? capText(cap).slice(0, 80) : "", self: "picture", kind: "photo", files: files.slice(0, 6), note: "" }]; selG = id; selYou = null;
        } else S.board[g.id] = { ...boardOf(g.id), state: "c", files };
      })),
        el("p", { className: "hint" }, el("span", { className: "who" + (selfSwap(boardOf(g.id)) ? "" : " c"), textContent: selfSwap(boardOf(g.id)) ? "Builds from the button" : "Needs Claude" }), selfSwap(boardOf(g.id)) ? " Your picture takes this graphic's place. Add a 2nd picture and you arrange them yourself. Add a note and Claude makes it instead." : " Pick 1 picture and it builds from the button. Pick 2 or more and you place and time each one yourself. A note goes to Claude."));
    }
    if (st !== "d" && !g.gone) {
      const set = boardOf(g.id).set || {};
      const picked = st === "c" && (boardOf(g.id).files || []).length > 0;   // 0.45.2: a picture replaces the graphic, so its words have nowhere to go
      for (const [f, name] of picked ? [] : WORD_FIELDS[g.type] || []) {
        const list = f === "rows" || f === "items", now = f in set ? set[f] : g[f]; if (now == null && f === "delta") continue;
        const inp = el(list ? "textarea" : "input", { value: list ? (now || []).join("\n") : now ?? "" }); if (!list) inp.type = "text"; else inp.rows = Math.max(3, (now || []).length); inp.maxLength = list ? 300 : 80; inp.dataset.wf = f;
        inp.addEventListener("change", () => mutate(() => {
          const cur = { ...boardOf(g.id) }, s2 = { ...(cur.set || {}) }, v = list ? inp.value.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 6) : inp.value.trim();
          if (JSON.stringify(v) === JSON.stringify(g[f]) || (!list && !v && f !== "sub" && f !== "delta")) delete s2[f]; else s2[f] = v;
          if (Object.keys(s2).length) cur.set = s2; else delete cur.set; S.board[g.id] = cur;
        }));
        card.append(el("label", { textContent: name }, inp));
        if (f === "text" && (g.type === "title" || g.type === "arctitle")) card.append(el("p", { className: "hint", textContent: "Plain words only. A word between stars (*word*) gets a colored box behind it. To color the last line, use Title ending color under Scenes, Colors." }));
      }
      const pickSel = (key, name, opts) => { const sel = el("select"); sel.append(...opts.map(([v, t]) => new Option(t, v))); sel.value = boardOf(g.id)[key] || ""; sel.dataset.place = key;
        sel.addEventListener("change", () => mutate(() => { const cur = { ...boardOf(g.id) }; if (sel.value) cur[key] = sel.value; else delete cur[key]; if (key === "where") delete cur.xy; S.board[g.id] = cur; })); return el("label", { textContent: name }, sel); };
      if (g.type !== "cutaway") card.append(el("div", { className: "two" }, pickSel("where", "Where on screen", WHERE), pickSel("layer", "In front or behind", LAYER)));
      if (FREE.has(g.type)) card.append(pickSel("badge", "Plate behind the picture", [["", "None"], ["white", "White rounded plate"], ["brand", "Brand light plate"]]));   // Added by By Mel Ross (frame safety): "badge" on a popup or sticker, so a small or pale picture reads on busy footage
      if (g.type !== "cutaway") { // 0.46.2: bigger or smaller. Kinds the build can size take it at once; for the rest the card says Claude does it.
        const sc = boardOf(g.id).scale || 1;
        card.append(sizeSlider(g.id));   // 0.61.1: a slider from 75% to 200%, in place of the Smaller and Bigger buttons
        if (sc !== 1 && !SIZABLE.has(g.type)) card.append(el("p", { className: "hint", textContent: "Claude resizes this kind at your next build from your chat. The dashed outline shows the new size." }));
      }
      if (g.type === "title") card.append(pickSel("align", "Line up", [["", "As planned"], ["left", "Left"], ["center", "Centred"], ["right", "Right"]]));
      if (g.type === "title" || g.type === "note" || g.type === "arctitle") {   // Modified by By Mel Ross (0.62.0): text color and a shadow for the words
        const inp = el("input", { type: "color", value: /^#[0-9a-f]{6}$/i.test(boardOf(g.id).color || "") ? boardOf(g.id).color : "#ffffff" }); inp.dataset.place = "color"; inp.setAttribute("aria-label", "Text color");
        inp.addEventListener("change", () => mutate(() => { S.board[g.id] = { ...boardOf(g.id), color: inp.value.toUpperCase() }; }));
        const rs = el("button", { type: "button", className: "b sm", textContent: "As planned" }); rs.dataset.place = "color-reset";
        rs.addEventListener("click", () => mutate(() => { const cur = { ...boardOf(g.id) }; delete cur.color; S.board[g.id] = cur; }));
        card.append(el("div", { className: "two" }, el("label", { textContent: "Text color" }, inp, rs), pickSel("shadow", "Shadow behind the words", [["", "As planned"], ["#000000", "Dark shadow"], ["#FFFFFF", "Light glow"], ["none", "No shadow"]])));
      }
      if (g.dragged || g.placed || g.spotted || g.sized) { const back = el("button", { type: "button", className: "b sm", textContent: "Back to its planned time, place and size" }); back.dataset.back = "1";
        back.addEventListener("click", () => mutate(() => { const cur = { ...boardOf(g.id) }; delete cur.shift; delete cur.len; delete cur.xy; delete cur.where; delete cur.scale; S.board[g.id] = cur; })); card.append(el("p", { className: "hint" }, back)); }
            const bx = boardOf(g.id), sideways = bx.xy && typeof bx.xy.x === "number" && Math.abs(bx.xy.x - 540) > 24 && UPDOWN.has(g.type) && !picked;
      if (picked) card.append(el("p", { className: "hint", textContent: "Your picture replaces this graphic. Drag the dashed outline on the video to where you want it, and Claude puts it there at your next build from your chat." }));
      else if (bx.where && g.type !== "popup") card.append(el("p", { className: "hint", textContent: "The dashed outline shows the spot. Claude moves it there at your next build from your chat." }));
      else if (sideways) card.append(el("p", { className: "hint", textContent: "Up and down shows in the live preview right away. Claude moves it sideways at your next build from your chat." }));
    }
    if (g.mine) { const rm = el("button", { type: "button", className: "b sm", textContent: "Take it out of my reel" }); rm.dataset.takeout = "1"; rm.addEventListener("click", () => { selG = null; mutate(() => { S.wanted = (S.wanted || []).filter((x) => x.id !== g.id); delete S.board[g.id]; }); }); card.append(el("p", { className: "hint" }, rm)); }
    { const cs = capSeg(g); if (cs && !g.gone) card.append(cs); }
    box.append(card);
  }
  // ---------- The Scenes tab (0.51.0) ----------
  // The reel as a row of scenes: each graphic is a scene, and each stretch of only talking between them is a "Just you"
  // scene. A scene's picture is a frame of the clip with the graphic's box (or its picture) laid on it. Tapping a graphic
  // opens its card; tapping a "Just you" scene offers 3 ways to add something. The 61-look catalog is not here: looks are
  // picked once, on the My style page.
  let selYou = null, addMode = "", addFull = false, thumbQ = [], thumbBusy = false; const THUMBS = new Map();
  // 0.61.4: plusSc is the spot a "+" between 2 scenes opened (there is no "Just you" tile there to tap); addWord is the word
  // picked for the new scene to start on, in a "Just you" stretch or at a "+".
  let plusSc = null, addWord = null;
  const thumbV = document.createElement("video"); thumbV.muted = true; thumbV.playsInline = true; thumbV.preload = "auto"; thumbV.crossOrigin = "anonymous";
  function thumbNext() {
    if (thumbBusy || !thumbQ.length || !R || !R.srcUrl) return; const job = thumbQ.shift();
    if (THUMBS.has(job.key)) return thumbNext();
    thumbBusy = true; if (!thumbV.src) thumbV.src = R.srcUrl;
    let over = false;
    const done = (ok) => { if (over) return; over = true; thumbV.removeEventListener("seeked", onSeek); clearTimeout(t);
      if (ok) { try { const c = document.createElement("canvas"); c.width = 176; c.height = 312; c.getContext("2d").drawImage(thumbV, 0, 0, 176, 312); THUMBS.set(job.key, c); for (const cv of $$(`canvas[data-key="${job.key}"]`)) paint(cv, c); } catch { /* no frame: the tile keeps its plain backdrop */ } }
      thumbBusy = false; thumbNext(); };
    const onSeek = () => done(true), t = setTimeout(() => done(false), 9000);   // a big clip can take seconds to seek; a miss leaves a plain tile
    thumbV.addEventListener("seeked", onSeek);
    const go = () => { try { thumbV.currentTime = job.src; } catch { done(false); } }; if (thumbV.readyState >= 1) go(); else thumbV.addEventListener("loadedmetadata", go, { once: true });
  }
  const paint = (cv, from) => { try { cv.getContext("2d").drawImage(from, 0, 0, cv.width, cv.height); } catch { /* ignore */ } };
  // plain names for what a scene shows, by what the graphic is (a reel's own "kind" words are often shorthand)
  const NAME = { chrome: "Chrome word", statement: "Statement screen", search: "Search bar", formula: "Formula row", title: "Title", arctitle: "Arched title", tag: "Label", note: "Note", card: "List", xlist: "Checklist", cta: "Button", sticker: "Sticker", stat: "Number", quote: "Quote box", polaroids: "Pictures", orbit: "Circling pictures", stickers: "Stickers", strip: "Clip strip", shot: "Screenshot", image: "Picture", columns: "Columns", chips: "Numbered row", tiles: "Tiles", page: "Slide", follow: "Animation", motion: "Animation", arrow: "Arrow" };
  const plainName = (g) => (g.type === "cutaway" ? "Full screen" : g.type === "popup" ? (/\.gif$/i.test(g.src || "") ? "GIF" : /\.(mp4|mov|m4v|webm)$/i.test(g.src || "") ? "Clip" : "Picture") : NAME[g.type] || g.kind || "Graphic");
  function scenesNow() {
    const D = P.cutDur, out = [], gs = GFX.filter((g) => !g.gone).slice().sort((a, b) => a.start - b.start); let t = 0;
    for (const g of gs) {
      if (g.group && g.gk) continue;   // 0.53.0: pictures that share a scene are 1 scene, listed under the 1st of them
      const all = g.group ? gs.filter((x) => x.group === g.group) : [g], s0 = Math.min(...all.map((x) => x.start)), e0 = Math.max(...all.map((x) => x.end));
      if (s0 - t > 1.2) out.push({ id: "you@" + t.toFixed(2), you: true, start: t, end: s0 }); out.push({ id: g.id, g, all, start: s0, end: e0 }); t = Math.max(t, e0); }
    if (D - t > 1.2 || !out.length) out.push({ id: "you@" + t.toFixed(2), you: true, start: t, end: D });
    for (const w of S.wanted || []) if (!w.done && !w.self) { const c = askedCap(w); out.push({ id: w.id, w, start: c ? c.start : 0, end: (c ? c.start : 0) + 2 }); }
    return out.sort((a, b) => a.start - b.start);
  }
  // 0.61.1: tapping a scene plays that scene and nothing more, then the player goes back to it.
  const scnPose = (sc) => Math.min(P.cutDur - 0.1, sc.start + 0.4);
  const sceneSel = () => (P ? scenesNow().find((x) => (x.you ? selYou === x.id : selG === x.id || (x.all || []).some((y) => y.id === selG))) : null) || null;
  function playScn(sc) { if (sc.end - sc.start < 0.3) return; playFrom(sc.start, Math.min(P.cutDur - 0.06, sc.end), scnPose(sc)); }
  // 0.61.2: on the Scenes tab the play button plays the selected scene, so this button plays on through the rest of the reel
  const showPlayOn = () => { const b = $("#playon"); if (b) b.disabled = !(P && sceneSel()); };   // always there on this tab, so picking a scene never shifts the page
  $("#playon").addEventListener("click", () => { if (mode !== "paused") { stopAt = stopBack = null; stop(); } playFrom(pos); });
  // The scenes strip is wider than the screen. Arrows and a visible scrollbar show that it moves, and a mouse wheel over it moves it
  // sideways (a plain wheel only goes up and down, so nobody would guess to hold Shift). At either end the wheel goes back to the page.
  function scnNav() {
    const box = $("#scenes"), a = $("#scnprev"), b = $("#scnnext"), hint = $("#scnhint"); if (!box || !a || !b) return;
    const max = box.scrollWidth - box.clientWidth, over = max > 2;
    a.disabled = !over || box.scrollLeft <= 2; b.disabled = !over || box.scrollLeft >= max - 2; a.hidden = b.hidden = !over;
    if (hint) { const n = box.querySelectorAll(".scn").length; hint.textContent = over ? `${n} scenes. Use the arrows, drag the bar under them, or scroll the mouse wheel over the pictures.` : ""; hint.hidden = !over; }
  }
  { const box = $("#scenes");
    if (box) {
      $("#scnprev").addEventListener("click", () => box.scrollBy({ left: -Math.max(160, box.clientWidth * 0.8), behavior: "smooth" }));
      $("#scnnext").addEventListener("click", () => box.scrollBy({ left: Math.max(160, box.clientWidth * 0.8), behavior: "smooth" }));
      box.addEventListener("scroll", scnNav, { passive: true });
      box.addEventListener("wheel", (e) => {
        if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;   // a trackpad's sideways swipe already works
        const max = box.scrollWidth - box.clientWidth; if (max <= 2) return;
        if ((e.deltaY < 0 && box.scrollLeft <= 0) || (e.deltaY > 0 && box.scrollLeft >= max - 1)) return;   // at an end: let the page scroll
        e.preventDefault(); box.scrollLeft += e.deltaY;
      }, { passive: false });
      window.addEventListener("resize", scnNav);
    } }
  function renderScenes() {
    showPlayOn();
    const box = $("#scenes"); if (!box || !P) return; const keep = box.scrollLeft; box.textContent = ""; thumbQ = [];
    const list = scenesNow(); if (selYou != null && !list.some((x) => x.id === selYou) && !(plusSc && plusSc.id === selYou)) selYou = null;
    let prev = null;
    for (const sc of list) {
      const cv = el("canvas"); cv.width = 176; cv.height = 312; const fr = el("span", { className: "fr" }, cv), mid = Math.min(P.cutDur - 0.05, sc.start + Math.min(0.6, (sc.end - sc.start) / 2));
      { const key = P.toSrc(mid).toFixed(1); cv.dataset.key = key; if (THUMBS.has(key)) paint(cv, THUMBS.get(key)); else thumbQ.push({ src: +key, key }); }
      let name = "Just you";
      if (sc.g) { for (const g of sc.all) { const [x, y, w, h] = g.place, b = el("span", { className: "gbox", textContent: g.imgUrl ? "" : plainName(g) }); Object.assign(b.style, { left: x / 10.8 + "%", top: y / 19.2 + "%", width: w / 10.8 + "%", height: h / 19.2 + "%" }); if (g.imgUrl) { b.style.backgroundImage = `url(${JSON.stringify(g.imgUrl)})`; b.classList.add("pic"); if (g.type === "cutaway") b.classList.add("full"); } if (g.group && g.rotate) b.style.transform = `rotate(${g.rotate}deg)`; fr.append(b); } name = sc.all.length > 1 ? sc.all.length + " pictures" : plainName(sc.g); }
      else if (sc.w) { fr.append(el("span", { className: "gbox", textContent: "Asked Claude", style: "left:8%;top:10%;width:84%;height:22%" })); name = "Asked Claude"; }
      else fr.append(el("span", { className: "plus", textContent: "+" }));
      const b = el("button", { type: "button", className: "scn" + (sc.g && boardOf(sc.g.id).state === "d" ? " off" : "") }, fr, el("em", { textContent: sc.g && boardOf(sc.g.id).state === "d" ? "Removed" : sc.you ? "+ Add here" : name }), fmt(sc.start));
      b.dataset.scene = sc.id; b.setAttribute("role", "listitem"); b.setAttribute("aria-pressed", String(sc.you ? selYou === sc.id : selG === sc.id || (sc.all || []).some((x) => x.id === selG))); b.title = sc.you ? "Just you talking. Tap to add something here." : "Tap to change this scene";
      b.addEventListener("click", () => {
        const again = b.getAttribute("aria-pressed") === "true" && (mode === "rough" || mode === "final") && stopAt != null;   // a 2nd tap stops it
        if (sc.you) { if (selYou !== sc.id) addWord = null; selYou = sc.id; selG = null; addMode = ""; plusSc = null; } else { selG = sc.id; selYou = null; plusSc = null; } seekCut(scnPose(sc)); renderScenes(); renderLine(); renderDetail(); drawSel();
        if (!again) playScn(sc);
      });
      // 0.61.4: a "+" between 2 scenes that sit back to back, where no "Just you" tile gives a place to add. It opens the
      // same add card, aimed at the start of the scene after it.
      if (prev && !prev.you && !sc.you) {
        const id = "plus@" + sc.start.toFixed(2), p = el("button", { type: "button", className: "scnplus", textContent: "+" }); p.dataset.plus = id; p.title = "Add a scene here";
        p.setAttribute("aria-label", `Add a scene at ${fmt(sc.start)}`); p.setAttribute("aria-pressed", String(selYou === id));
        p.addEventListener("click", () => { plusSc = { id, you: true, plus: true, start: sc.start, end: sc.end }; selYou = id; selG = null; addMode = ""; addWord = null; if (mode !== "paused") { stopAt = stopBack = null; stop(); } seekCut(scnPose(sc)); renderScenes(); renderLine(); renderDetail(); drawSel(); });
        box.append(p);
      }
      prev = sc;
      box.append(b);
    }
    box.scrollLeft = keep; thumbNext(); scnNav();
  }
  // 0.52.0: "How it shows" as 2 small pictures of the frame, so the choice is seen before it is made: the picture small
  // with the speaker still on screen, or filling the whole frame. `img` is the picked picture when there is one.
  function fitTiles(cur, at, img, onPick) {
    const row = el("div", { className: "fits" }), key = P.toSrc(Math.min(P.cutDur - 0.05, at + 0.4)).toFixed(1);
    for (const [v, name, what] of [["", "Small, with me on screen", "You stay on screen. Drag it anywhere after."], ["full", "Full screen", "Fills the frame for 2 seconds, then cuts back to you."]]) {
      const cv = el("canvas"); cv.width = 176; cv.height = 312; cv.dataset.key = key; if (THUMBS.has(key)) paint(cv, THUMBS.get(key)); else { thumbQ.push({ src: +key, key }); }
      const pic = el("i", { className: v ? "full" : "" }); if (img) pic.style.backgroundImage = `url(${JSON.stringify(img)})`;
      const b = el("button", { type: "button", className: "fit" }, el("span", { className: "fr" }, cv, pic), el("b", { textContent: name }), el("small", { textContent: what }));
      b.dataset.fit = v; b.setAttribute("aria-pressed", String(cur === v)); b.addEventListener("click", () => onPick(v)); row.append(b);
    }
    setTimeout(thumbNext, 0); return row;
  }
  // 0.57.0: "Try another". Other ways to show the same line, prepared when the draft was made (the draft's "alts"). Each
  // tile is a frame of the clip with that option's outline where it would sit, its kind and its words. Picking one swaps
  // it in at once, at the same moment in the reel, and it builds from the button. Settings that belong to the option
  // they are leaving (its own look, spot, size, reworded text) are cleared, since they don't carry over to another kind.
  // 0.63.0: the looks a scene can switch to. Only the looks for the kind of scene it is: an opening gets hooks, a scene in the middle
  // gets layouts, the last line gets endings. A look that works with the scene's own words is listed plainly; a look that needs a
  // picture, a GIF or clips from the person says so, in words, and is never hidden. Picking one queues it for Claude to build.
  let SCENELOOKS = null;
  fetch("/api/scene-looks").then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.ok) { SCENELOOKS = j.looks; if (R) renderDetail(); } }).catch(() => {});
  function sceneKind(g) {
    if (g.type === "cta") return "ending";
    const line = GFX.filter((x) => !x.gone && !x.mine && !x.group).sort((a, b) => a.start - b.start);
    if ((line[0] && line[0].id === g.id) || g.start < 4) return "hook";
    return "layout";
  }
  const SCENE_WORDS = { hook: "an opening", layout: "a scene in the middle of the reel", ending: "the ending" };
  // 0.64.0: thin rows, a tiny picture each. Tap a row and the example frame of that look shows in the player (#lookex), tagged "Example".
  const lookEx = (l) => { const x = $("#lookex"); if (!x) return; if (!l) { x.hidden = true; return; } x.querySelector("img").src = `/look-thumbs/${l.id}.jpg`; x.hidden = false; };
  { const x = $("#lookex"); if (x) x.querySelector(".lxx").addEventListener("click", () => { x.hidden = true; document.querySelectorAll(".mlook.open").forEach((r) => r.classList.remove("open")); }); }
  const hasNumber = (g) => { const t = [capsIn(g), g.text, g.title, g.value, g.label].filter((v) => typeof v === "string").join(" "); return /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|hundred|thousand|million|billion|half|double|triple)\b/i.test(t); };
  const capsIn = (g) => CAPS.filter((c) => !c.gone && c.start < (g.end || g.start + 3) && c.end > g.start).map(capText).join(" ");
  const oneLine = (t) => { const s = String(t || "").replace(/^card type[^:]*:\s*/i, ""); const m = /^(.{12,110}?[.!?])(\s|$)/.exec(s); return (m ? m[1] : s.slice(0, 110)); };
  function moreLooks(g) {
    lookEx(null);
    if (!SCENELOOKS || g.mine || g.group) return null;
    const kind = sceneKind(g), have = new Set((g.alts || []).map((a) => a && a.lookId).filter(Boolean));
    const fits = SCENELOOKS.filter((l) => l.scenes.includes(kind) && !have.has(l.id));
    if (!fits.length) return null;
    // a look built around a real number needs one from the person when this scene's words don't have one
    const need = (l) => l.needs || (l.number && !hasNumber(g) ? { text: "a real number from you (this scene's words don't have one)" } : null);
    const picked = boardOf(g.id).lookPick, pick = (l) => mutate(() => { const n = need(l); S.board[g.id] = { ...boardOf(g.id), state: "c", lookPick: l.id, note: `Use the "${l.name}" look (${l.id}) for this scene.${n ? ` It needs: ${n.text}.` : ""}` }; });
    const d = el("details", { className: "morelooks" }); d.dataset.kind = kind; d.open = !!picked;
    d.addEventListener("toggle", () => { if (!d.open) lookEx(null); });
    d.append(el("summary", { textContent: `More looks for ${SCENE_WORDS[kind]} (${fits.length})` }));
    const row = (l) => {
      const n = need(l), r = el("div", { className: "mlook" + (picked === l.id ? " on" : "") }); r.dataset.look = l.id;
      const face = el("img", { src: `/look-thumbs/${l.id}.jpg`, alt: "", loading: "lazy" }); face.addEventListener("error", () => face.replaceWith(el("i")));
      const head = el("button", { type: "button", className: "ml", "aria-expanded": "false" }, face, el("span", {}, el("b", { textContent: l.name }), el("small", { textContent: n ? `Needs ${n.text.split(/ \(|, | since /)[0]}` : oneLine(l.when) })), el("span", { className: "hint", textContent: picked === l.id ? "Picked" : "" }));
      const more = el("div", { className: "more" }); more.hidden = true;
      if (n) more.append(el("p", { className: "hint", textContent: oneLine(l.when) }));
      if (n) more.append(el("p", { className: "warn need", textContent: `Not recommended without this. If you still want it, you'd need: ${n.text}.` }));
      const b = el("button", { type: "button", className: "b sm", textContent: n ? "Use it anyway" : "Use this look" }); b.dataset.pick = l.id; b.addEventListener("click", () => pick(l)); more.append(b);
      head.addEventListener("click", () => {
        const open = more.hidden; d.querySelectorAll(".mlook").forEach((x) => { x.classList.remove("open"); x.querySelector(".more").hidden = true; x.querySelector(".ml").setAttribute("aria-expanded", "false"); });
        if (open) { more.hidden = false; r.classList.add("open"); head.setAttribute("aria-expanded", "true"); lookEx(l); } else lookEx(null);
      });
      r.append(head, more); return r;
    };
    const ready = fits.filter((l) => !need(l)), needy = fits.filter((l) => need(l));
    if (ready.length) { d.append(el("h4", { textContent: "Work with this scene's own words" })); ready.forEach((l) => d.append(row(l))); }
    if (needy.length) { d.append(el("h4", { textContent: "Need something from you" })); needy.forEach((l) => d.append(row(l))); }
    if (picked) { const l = fits.find((x) => x.id === picked); if (l) d.append(el("p", { className: "hint", textContent: need(l) ? `You picked ${l.name}. Add what it needs with the button under "What should change?" below, then Claude builds it at your next build.` : `You picked ${l.name}. Claude builds it at your next build, with this scene's words.` })); }
    return d;
  }
  function tryAnother(g) {
    const wrap = el("div", { className: "tryrow" }), tiles = el("div", { className: "fits arrs" }), cur = Number.isInteger(boardOf(g.id).alt) && g.alts[boardOf(g.id).alt] ? boardOf(g.id).alt : -1;
    const key = P.toSrc(Math.min(P.cutDur - 0.05, g.start + 0.4)).toFixed(1), base = decisions();
    const as = (k) => { const b = { ...boardOf(g.id) }; for (const f of ["alt", "set", "look", "align", "where", "xy", "scale", "layer", "files", "note"]) delete b[f]; if (k >= 0) b.alt = k; b.state = "k"; return b; };
    const words = (x) => { const v = [x.text, x.title, x.sub, x.value, x.label, x.quote].find((t) => typeof t === "string" && t.trim()) || (Array.isArray(x.items) ? x.items.map((i) => (typeof i === "string" ? i : (i && (i.text || i.label)) || "")).filter(Boolean).join(", ") : ""); return String(v).replace(/[*/]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60); };
    for (let k = -1; k < g.alts.length; k++) {
      const o = ReelCore.graphics(R, { ...base, board: { ...S.board, [g.id]: as(k) } }, P).find((x) => x.id === g.id); if (!o) continue;
      const cv = el("canvas"); cv.width = 176; cv.height = 312; cv.dataset.key = key; if (THUMBS.has(key)) paint(cv, THUMBS.get(key)); else thumbQ.push({ src: +key, key });
      const [x, y, w, h] = o.place, box = el("i", { className: "opt", textContent: plainName(o) }); Object.assign(box.style, { left: x / 10.8 + "%", top: y / 19.2 + "%", width: w / 10.8 + "%", height: h / 19.2 + "%" });
      const b = el("button", { type: "button", className: "fit" }, el("span", { className: "fr" }, cv, box), el("b", { textContent: k < 0 ? "As drafted" : (g.alts[k].name && String(g.alts[k].name).slice(0, 40)) || plainName(o) }), el("small", { textContent: words(o) || plainName(o) }));
      if (k >= 0 && g.alts[k].why) b.append(el("small", { className: "why", textContent: String(g.alts[k].why).slice(0, 90) }));   // 0.63.0: why this one is recommended
      b.dataset.alt = String(k); b.setAttribute("aria-pressed", String(k === cur));
      b.addEventListener("click", () => mutate(() => { S.board[g.id] = as(k); })); tiles.append(b);
    }
    wrap.append(el("h3", { className: "stp", textContent: "Try another" }), el("p", { className: "hint" }, "Other ways to show this line. Tap one and it takes this graphic's place. ", el("span", { className: "who", textContent: "Builds from the button" })), tiles);
    setTimeout(thumbNext, 0); return wrap;
  }
  // 0.53.0: several pictures on 1 scene. 3 numbered steps: the pictures and their order, how they're arranged (each tile is
  // their own pictures laid out that way on a frame of the clip), and the word each one pops in on.
  // 0.61.1: one graphic's size as a slider, 75% to 200% of the planned size (past the edge of the frame if that is what is
  // wanted). The label follows the thumb; the change is saved when the thumb is let go.
  function sizeSlider(id, name = "Size") {
    const sc = boardOf(id).scale || 1, r = el("input", { type: "range", min: 75, max: 200, step: 5, value: Math.round(sc * 100) }), lab = el("b", { textContent: `${name} ${Math.round(sc * 100)}%` });
    r.dataset.size = id; r.setAttribute("aria-label", `${name}, 75% to 200%`);
    const setScale = (v) => mutate(() => { const cur = { ...boardOf(id) }; if (Math.abs(v - 1) < 0.01) delete cur.scale; else cur.scale = +v.toFixed(2); S.board[id] = cur; });
    r.addEventListener("input", () => { lab.textContent = `${name} ${r.value}%`; }); r.addEventListener("change", () => setScale(+r.value / 100));
    const back = el("button", { type: "button", className: "b sm", textContent: "100%", disabled: sc === 1 }); back.dataset.size100 = id; back.setAttribute("aria-label", "Back to the planned size"); back.addEventListener("click", () => setScale(1));
    return el("div", { className: "sizer" }, el("label", {}, lab, r), back);
  }
  function renderGroup(box, g) {
    const w = (S.wanted || []).find((x) => x.id === g.group), all = GFX.filter((x) => x.group === g.group).sort((a, b) => a.gk - b.gk); if (!w || !all.length) return;
    const n = all.length, sel = Math.max(0, all.findIndex((x) => x.id === selG)), ids = (k) => (k ? `${w.id}-p${k + 1}` : w.id), files = all.map((x) => x.src), s0 = Math.min(...all.map((x) => x.start)), e0 = Math.max(...all.map((x) => x.end));
    const setW = (fn, keepSpots) => mutate(() => { S.wanted = (S.wanted || []).map((x) => (x.id === w.id ? fn({ ...x, files: [...files] }) : x)); if (!keepSpots) for (let k = 0; k < 6; k++) { const cur = S.board[ids(k)]; if (cur) { const c2 = { ...cur }; for (const f of ["xy", "where", "scale", "shift", "len"]) delete c2[f]; S.board[ids(k)] = c2; } } });
    const card = el("div", { className: "gd" }, el("h3", { textContent: `${n} pictures at ${fmt(s0)}` })); card.dataset.g = w.id;
    const step = (num, name, hint) => { card.append(el("h3", { className: "stp" }, el("span", { className: "num", textContent: String(num) }), name), el("p", { className: "hint", textContent: hint })); };
    // 1
    step(1, "Your pictures", "Up to 6. Tap one to select it. The arrows change which comes 1st.");
    const row = el("div", { className: "pics" });
    all.forEach((m, k) => {
      const th = el("button", { type: "button", className: "pth", title: `Picture ${k + 1}` }, el("span", { textContent: String(k + 1) })); th.dataset.pic = String(k); th.setAttribute("aria-pressed", String(k === sel)); if (m.imgUrl) th.style.backgroundImage = `url(${JSON.stringify(m.imgUrl)})`; else th.append(el("em", { textContent: "Clip" }));
      th.addEventListener("click", () => { selG = m.id; seekCut(Math.min(P.cutDur - 0.1, m.start + 0.1)); renderScenes(); renderDetail(); drawSel(); });
      const mv = (to, label, name) => { const b = el("button", { type: "button", className: "b sm", textContent: label, disabled: to < 0 || to >= n }); b.setAttribute("aria-label", name); b.dataset.mv = k + ">" + to;
        b.addEventListener("click", () => { selG = ids(to); setW((x) => { const f = x.files; [f[k], f[to]] = [f[to], f[k]]; return x; }); }); return b; };
      const rm = el("button", { type: "button", className: "b sm", textContent: "✕" }); rm.setAttribute("aria-label", `Remove picture ${k + 1}`); rm.dataset.rm = String(k);
      rm.addEventListener("click", () => { selG = w.id; setW((x) => { x.files.splice(k, 1); if (Array.isArray(x.at)) x.at.splice(k, 1); if (x.files.length < 2) { delete x.arr; delete x.at; } return x; }); });
      row.append(el("div", { className: "pic1" }, th, el("div", {}, mv(k - 1, "←", `Move picture ${k + 1} earlier`), mv(k + 1, "→", `Move picture ${k + 1} later`), rm)));
    });
    card.append(row);
    if (n < 6) { const more = uploadBtn([], (got) => { if (got.length) setW((x) => { x.files = [...x.files, ...got].slice(0, 6); return x; }, true); }); more.dataset.more = "1"; const mb = more.querySelector("button"); if (mb) mb.textContent = "Add another picture, GIF or clip"; card.append(more); }
    // 2
    step(2, "How they show", "Each tile is your own pictures, arranged that way. Tap one.");
    const tiles = el("div", { className: "fits arrs" }), key = P.toSrc(Math.min(P.cutDur - 0.05, s0 + 0.4)).toFixed(1), cur = ReelCore.arrFor(w.arr, n);
    for (const [a, A] of Object.entries(ReelCore.ARRANGE)) { if (n < A.min || n > A.max) continue;
      const cv = el("canvas"); cv.width = 176; cv.height = 312; cv.dataset.key = key; if (THUMBS.has(key)) paint(cv, THUMBS.get(key)); else thumbQ.push({ src: +key, key });
      const fr = el("span", { className: "fr" }, cv);
      all.forEach((m, k) => { if (a === "after" && k) return; const p = ReelCore.arrange(a, k, n), i = el("i"); Object.assign(i.style, { left: (p.x - p.size / 2) / 10.8 + "%", top: (p.y - p.size / 2) / 19.2 + "%", width: p.size / 10.8 + "%", height: p.size / 19.2 + "%", transform: p.rotate ? `rotate(${p.rotate}deg)` : "" }); if (m.imgUrl) i.style.backgroundImage = `url(${JSON.stringify(m.imgUrl)})`; fr.append(i); });
      if (a === "after") fr.append(el("u", { textContent: all.map((_, k) => k + 1).join(" → ") }));
      const b = el("button", { type: "button", className: "fit" }, fr, el("b", { textContent: A.name }), el("small", { textContent: A.what })); b.dataset.arr = a; b.setAttribute("aria-pressed", String(cur === a));
      b.addEventListener("click", () => setW((x) => { x.arr = a; return x; })); tiles.append(b); }
    card.append(tiles); setTimeout(thumbNext, 0);
    // 3
    const live = CAPS.filter((c) => !c.gone), c0 = Math.max(live.findIndex((c) => c.words.some((x) => x.i === w.word)), -1) >= 0 ? live.findIndex((c) => c.words.some((x) => x.i === w.word)) : live.findIndex((c) => c.ci === w.ci), lines = c0 < 0 ? [] : live.slice(c0, c0 + 2), at = all.map((m) => m.w0), picked = Array.isArray(w.at);
    // 0.61.2: this step was easy to miss. It is named Timing, and a line under it says where each picture stands now.
    step(3, "Timing: when each picture pops in", cur === "after" && !picked ? `They share the line evenly now. To set it yourself: picture ${sel + 1} is selected, so tap the word it should arrive on.` : `Picture ${sel + 1} is selected. Tap the word it should pop in on. Tap another picture above to set its word.`);
    const words = el("div", { className: "popw" }), can = [];
    for (const c of lines) for (const x of c.words) { const i = x.i; if (!Number.isInteger(i)) { words.append(el("span", { textContent: x.text + " " })); continue; } can.push(i);
      const b = el("button", { type: "button", textContent: x.text }); b.dataset.pw = String(i); const on = at.map((v, k) => (v === i ? k + 1 : 0)).filter(Boolean); if (on.length) { b.append(el("sup", { textContent: on.join(",") })); b.classList.add("on"); }
      b.addEventListener("click", () => setW((y) => { const cur2 = all.map((m) => m.w0); cur2[sel] = i; y.at = cur2; return y; }, true)); words.append(b); }
    card.append(words);
    { const wordAt = (i) => { for (const c of live) for (const x of c.words) if (x.i === i) return x.text; return ""; };
      const now = el("p", { className: "hint", id: "popnow", textContent: all.map((m, k) => `Picture ${k + 1}: "${wordAt(m.w0) || "the start of the line"}"`).join(" · ") }); card.append(now); }
    const even = el("button", { type: "button", className: "b sm", textContent: "Space them evenly" }); even.dataset.even = "1"; even.disabled = can.length < n;
    even.addEventListener("click", () => setW((y) => { y.at = all.map((_, k) => can[Math.floor((k * can.length) / n)]); return y; }, true));
    const once = el("button", { type: "button", className: "b sm", textContent: cur === "after" ? "Share the line evenly" : "All at once" }); once.dataset.once = "1"; once.disabled = !picked; once.addEventListener("click", () => setW((y) => { delete y.at; return y; }, true));
    card.append(el("p", { style: "margin-top:8px" }, even, " ", once));
    if (all.some((m) => m.placed || m.dragged || m.sized)) { const back = el("button", { type: "button", className: "b sm", textContent: "Back to the arrangement's spots" }); back.dataset.back = "1"; back.addEventListener("click", () => setW((y) => y)); card.append(el("p", { className: "hint" }, back)); }
    // 0.61.1: the selected picture's own place and size, said where it is done
    step(4, `Move or resize picture ${sel + 1}`, `Picture ${sel + 1} is selected (tap another above to switch). Drag it on the video to move just that one.`);
    card.append(sizeSlider(all[sel].id, `Picture ${sel + 1} size`));
    card.append(el("p", { className: "hint" }, el("span", { className: "who", textContent: "Builds from the button" })));
    const out = el("button", { type: "button", className: "b sm", textContent: "Take them out of my reel" }); out.dataset.takeout = "1"; out.addEventListener("click", () => { selG = null; mutate(() => { S.wanted = (S.wanted || []).filter((x) => x.id !== w.id); for (let k = 0; k < 6; k++) delete S.board[ids(k)]; }); }); card.append(el("p", { className: "hint" }, out));
    { const cs = capSeg({ start: s0, end: e0 }); if (cs) card.append(cs); }
    box.append(card);
  }
  // "Captions in this scene": top, middle, hidden, or back to the usual spot, for the caption lines that start in it
  function capSeg(sc) {
    const mine = CAPS.filter((c) => !c.gone && c.start >= sc.start - 0.05 && c.start < sc.end); if (!mine.length) return null;
    const vals = new Set(mine.map((c) => c.pos || "")), cur = vals.size === 1 ? [...vals][0] : "mixed", seg = el("div", { className: "seg" });
    for (const [v, name] of [["", "Where my style puts them"], ["top", "Top"], ["middle", "Middle"], ["hide", "Hidden"]]) { const b = el("button", { type: "button", textContent: name }); b.dataset.cappos = v; b.setAttribute("aria-pressed", String(cur === v));
      b.addEventListener("click", () => mutate(() => { const E = capsEditable(); for (const c of mine) { const e = E[c.ci]; if (!e) continue; if (v) e.pos = v; else delete e.pos; } })); seg.append(b); }
    return el("div", {}, el("h3", { textContent: "Captions in this scene", style: "margin-top:16px" }), seg, el("p", { className: "hint" }, el("span", { className: "who", textContent: "Builds from the button" })));
  }
  // A "Just you" scene: 3 ways to add something at its first line
  function renderAdd(box, sc) {
    // 0.61.4: the new scene starts on a word the person picks from this stretch (the first word unless they tap another),
    // where it used to land on the first line and wait to be dragged.
    const liveC = CAPS.filter((x) => !x.gone), mine = liveC.filter((x) => x.end > sc.start + 0.05 && x.start < sc.end - 0.05).slice(0, 6);
    const c0 = capAt(sc.start + 0.05), words = (mine.length ? mine : c0 ? [c0] : []).flatMap((x) => x.words.filter((w) => Number.isInteger(w.i)).map((w) => ({ w, c: x })));
    if (addWord != null && !words.some((x) => x.w.i === addWord)) addWord = null;
    const hit = words.find((x) => x.w.i === addWord) || null, c = hit ? hit.c : c0, srcCap = c ? (S.captions || R.captions)[c.ci] : null,
      w0 = hit ? hit.w.i : c ? c.words[0].i ?? ((srcCap && srcCap.w) || []).find((i) => !P.removed(i)) ?? null : null,   // a reworded caption carries no word numbers: take its first kept word
      at = c ? { ci: c.ci, word: w0, line: capText(c).slice(0, 80) } : { ci: null, word: null, line: "the start of the reel" };
    const add = (w) => { const id = "w" + Date.now().toString(36); selG = w.self ? id : id; selYou = null; plusSc = null; addWord = null; mutate(() => { S.wanted = [...(S.wanted || []), { id, ...at, ...w }]; }); };
    const card = el("div", { className: "gd" }, el("h3", { textContent: sc.plus ? `Add a scene at ${fmt(sc.start)}` : `Just you at ${fmt(sc.start)}` }), el("p", { className: "what", textContent: c ? `"${capText(c)}"` : "" }),
      el("p", { className: "hint", textContent: sc.plus ? "This goes on screen along with the scene after it. Add something, then move either one on the timeline:" : "Nothing is on screen here but you and your captions. Add something:" }));
    if (words.length > 1) {
      const row = el("div", { className: "words", id: "addwords" });
      for (const x of words) { const b = el("button", { type: "button", className: "wd", textContent: x.w.text }); b.dataset.aw = x.w.i; b.setAttribute("aria-pressed", String(x.w.i === w0)); b.addEventListener("click", () => { addWord = x.w.i; seekCut(Math.min(P.cutDur - 0.1, (x.w.t ?? x.c.start) + 0.05)); renderDetail(); }); row.append(b); }
      card.append(el("h3", { className: "stp", textContent: "Where it starts" }), el("p", { className: "hint", textContent: "It starts on the 1st word. Tap another word to start it there." }), row);
    }
    const three = el("div", { className: "three" });
    for (const [id, name, what, who] of [["picture", "A picture, GIF or clip", "Upload yours or search online.", ""], ["words", "Words on screen", "Type them and pick a shape.", ""], ["claude", "Describe it to Claude", "For anything else.", "c"]]) {
      const b = el("button", { type: "button" }, el("b", { textContent: name }), what, el("br"), el("span", { className: "who " + who, textContent: who ? "Needs Claude" : "Builds from the button" })); b.dataset.add = id; b.setAttribute("aria-pressed", String(addMode === id));
      b.addEventListener("click", () => { addMode = id; renderDetail(); }); three.append(b); }
    card.append(three);
    if (addMode === "picture") {
      // 0.52.0 (Style Menu L28): in a corner, or filling the whole frame for 2 s while the voice keeps going
      card.append(el("h3", { textContent: "How it shows" }), fitTiles(addFull ? "full" : "", sc.start, null, (v) => { addFull = v === "full"; renderDetail(); }), el("p", { className: "hint", textContent: "Now pick the picture:" }));
    }
    if (addMode === "picture") card.append(uploadBtn([], (files) => { if (files.length) add({ self: "picture", ...(addFull ? { full: true } : {}), kind: /\.gif$/i.test(files[0]) ? "gif" : /\.(mp4|mov|m4v|webm)$/i.test(files[0]) ? "clip" : "photo", files: addFull ? [files[0]] : files.slice(0, 6), note: "" }); }));
    if (addMode === "words") {
      const ta = el("textarea", { id: "addtext", maxLength: 300, placeholder: "Your words. For a list: the title on line 1, then 1 row per line." }), seg = el("div", { className: "seg" }); let shape = "title";
      for (const [v, name] of [["title", "Headline"], ["tag", "Small label"], ["note", "Note on paper"], ["quote", "Quote box"], ["list", "List"]]) { const b = el("button", { type: "button", textContent: name }); b.dataset.shape = v; b.setAttribute("aria-pressed", String(v === shape)); b.addEventListener("click", () => { shape = v; for (const x of seg.children) x.setAttribute("aria-pressed", String(x === b)); }); seg.append(b); }
      const go = el("button", { type: "button", className: "b pri", textContent: "Add it" }); go.dataset.addgo = "1"; go.addEventListener("click", () => { const text = ta.value.trim(); if (!text) return ta.focus(); add({ self: "words", kind: shape === "list" ? "list" : shape === "tag" ? "label" : shape, shape, text, note: "" }); });
      card.append(ta, seg, el("p", { style: "margin-top:10px" }, go));
    }
    if (addMode === "claude") {
      const inp = el("input", { type: "text", maxLength: 300, placeholder: "For example: a chart of the 3 numbers I say" }); inp.id = "addask"; const go = el("button", { type: "button", className: "b pri", textContent: "Ask Claude" }); go.dataset.addgo = "1";
      go.addEventListener("click", () => { const note = inp.value.trim(); if (!note) return inp.focus(); add({ kind: "choose", note }); });
      card.append(el("label", { textContent: "What should it be?" }, inp), el("p", { className: "hint", textContent: "Claude makes it at your next build from your chat." }), el("p", {}, go));
    }
    const cs = capSeg(sc); if (cs) card.append(cs);
    box.append(card);
  }
  function renderStyle() { renderLooks(); renderCapStyle(); renderScenes(); renderLine(); renderDetail(); drawSel(); }
  $("#finetime").addEventListener("toggle", () => { if (P) renderLine(); });

  // ---------- Audio: sound effects, music, your voice (Added by By Mel Ross, 0.42.0) ----------
  // Sound effects are choices like the rest (sfxAll, sfxOff, and sfxPick for a swapped sound). Music and loudness are the
  // reel's own settings, written by the same calls Touch-ups uses, so they need the reel's plan to exist (after the first
  // build or live preview).
  let LIB = null, TU = null, tuAsked = false;
  const sfxStart = () => { const look = S.theme ?? R.theme ?? "", quiet = !!(R.themes || []).find((t) => t.id === look)?.quiet; return R.sfxChoice !== undefined ? (R.sfxChoice ? R.sfxChoice !== "none" : !quiet) : R.sfxOn !== false; };
  const sfxOnNow = () => (S.sfxAll ? S.sfxAll === "on" : sfxStart());
  const sfxUrl = (name) => (R.assets && R.assets.sfx && R.assets.sfx[name]) || `/sfx/${encodeURIComponent(name)}.wav`;
  function playSfx(name, db, btn) { const a = new Audio(sfxUrl(name)); a.volume = Math.min(1, Math.pow(10, ((db ?? -12) + 8) / 20)); const fail = () => { btn.textContent = "Can't play"; }; a.addEventListener("error", fail); a.play().catch(fail); }
  // 0.63.1: what the last build did to the effects, in plain words: how far they were turned down for a quiet voice, and how many hit the ceiling
  const sfxMixLine = () => { const m = TU && TU.sfxMixed; if (!m) return ""; const down = Math.abs(Math.round(m.shift)); return ` Last build: ${m.count} effects, ${down >= 1 ? `turned down ${down} dB to match your voice${m.voiceLufs != null ? ` (it records at ${Math.round(m.voiceLufs)} LUFS)` : ""}, and ` : ""}${m.capped} of them held to ${m.underPeak} dB under your voice's loudest peaks. "Quieter" lowers that ceiling to 10 dB.`; };
  async function tuState() { try { const r = await fetch("/api/state"); TU = r.ok ? await r.json() : null; } catch { TU = null; } tuAsked = true; if (R) { renderAudio(); renderWrap(); renderTitleEnd(); } }
  async function tuPost(path, body) {
    try { const j = await (await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json(); if (!j.ok) throw new Error(j.error || "that didn't save"); TU = j.state || TU; soundChanged = true; pill("Saved"); }
    catch (e) { pill(e.message, true); }
    renderAudio();
  }
  let soundChanged = false;
  function renderAudio() {
    const on = sfxOnNow(), bar = $("#sfxall"); bar.textContent = "";
    for (const [v, label] of [["on", "Sound effects on"], ["off", "Sound effects off"]]) { const b = el("button", { type: "button", textContent: label }); b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String((v === "on") === on)); b.dataset.sfx = v;
      b.addEventListener("click", () => mutate(() => { S.sfxAll = (v === "on") === sfxStart() ? null : v; })); bar.append(b); }
    const look = S.theme ?? R.theme ?? "", quiet = !!(R.themes || []).find((t) => t.id === look)?.quiet;
    $("#sfxnote").textContent = on ? "You'll hear them in the built reel. The live preview plays your voice only." : !S.sfxAll && quiet && !R.sfxChoice ? "This look starts with no sound effects. Tap Sound effects on to add them to this reel." : "Graphics come on silently in this reel.";
    const cues = $("#cues"); cues.textContent = "";
    const list = GFX.filter((g) => g.sfx && !g.gone && boardOf(g.id).state !== "d");
    if (on && !list.length) cues.append(el("p", { className: "hint", textContent: GFX.length ? "No sounds are set for this reel's graphics yet." : "Sounds are added with graphics, and this reel has none." }));
    if (on) for (const g of list) {
      const off = !!S.sfxOff[g.id], name = (S.sfxPick || {})[g.id] || g.sfx.name, row = el("div", { className: "cue" + (off ? " off" : "") }); row.dataset.g = g.id;
      const play = el("button", { type: "button", className: "b sm", textContent: "Play" }); play.addEventListener("click", () => playSfx(name, g.sfx.db, play));
      const tg = el("button", { type: "button", className: "b sm", textContent: off ? "Switch on" : "Switch off" }); tg.dataset.toggle = "1";
      tg.addEventListener("click", () => mutate(() => { if (off) delete S.sfxOff[g.id]; else S.sfxOff[g.id] = true; }));
      const ctl = el("span", { className: "cctl" }, play);
      if (LIB && LIB.length && !off) {
        const sel = el("select"); sel.setAttribute("aria-label", `Sound for ${g.kind}`); sel.dataset.swap = "1";
        for (const cat of [...new Set(LIB.map((x) => x.category))]) { const og = el("optgroup", { label: cat }); for (const x of LIB.filter((y) => y.category === cat)) og.append(new Option(x.name, x.name)); sel.append(og); }
        if (!LIB.some((x) => x.name === name)) sel.prepend(new Option(name, name)); sel.value = name;
        sel.addEventListener("change", () => { const pickd = sel.value; mutate(() => { const p2 = { ...(S.sfxPick || {}) }; if (pickd === g.sfx.name) delete p2[g.id]; else p2[g.id] = pickd; S.sfxPick = p2; }); playSfx(pickd, g.sfx.db, play); });
        ctl.append(sel);
      }
      ctl.append(tg);
      const tbtn = el("button", { type: "button", className: "ct", textContent: fmt(g.start) }); tbtn.title = "Play about 3 seconds from here"; tbtn.setAttribute("aria-label", `Play 3 seconds from ${fmt(g.start)}`); tbtn.dataset.peek = String(g.start);
      tbtn.addEventListener("click", () => peek(g.start, off ? null : { name, db: g.sfx.db }));   // 0.63.0: a short look at this moment, with its sound
      row.append(tbtn, el("span", { className: "cname" }, name, el("small", { textContent: g.kind })), ctl); cues.append(row);
    }
    // how loud, and music: the reel's own settings
    const vol = $("#sfxvol"), has = !!(TU && TU.built !== false && TU.music); vol.textContent = "";
    if (has) for (const k of ["quieter", "normal", "louder"]) { const b = el("button", { type: "button", textContent: k[0].toUpperCase() + k.slice(1) }); b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(TU.sfxVol === k)); b.dataset.vol = k; b.addEventListener("click", () => tuPost("/api/sfx-volume", { level: k, scope: "reel" })); vol.append(b); }
    $("#sfxvolnote").textContent = has ? "Your voice and the sounds are balanced for you on every build. Change this only if the effects feel off." + sfxMixLine() : tuAsked ? "Opens after your first build or live preview." : "";
    const mb = $("#musicbox"); mb.textContent = "";
    if (!has) { mb.append(el("p", { className: "hint", textContent: tuAsked ? "Music opens after your first build or live preview. Press \"Show real graphics\" under the preview, or build on the Finish tab." : "Loading…" })); }
    else {
      const MU = TU.music, sel = el("select"); sel.setAttribute("aria-label", "Background music"); sel.id = "mtrack"; sel.append(new Option("No music", ""));
      for (const mood of [...new Set((MU.tracks || []).map((t) => t.mood))]) { const og = el("optgroup", { label: mood || "My tracks" }); for (const t of MU.tracks.filter((x) => x.mood === mood)) og.append(new Option(t.name.replace(/^[^/]*\//, "").replace(/\.[^.]+$/, ""), t.name)); sel.append(og); }
      sel.value = MU.track || ""; sel.addEventListener("change", () => tuPost("/api/music", { track: sel.value }));
      mb.append(sel);
      if (!(MU.tracks || []).length) mb.append(el("p", { className: "hint", textContent: "Your music folder is empty. Add a track below, or ask Claude: help me add background music." }));
      if (MU.missing) mb.append(el("p", { className: "hint", textContent: `The track "${MU.track}" isn't in your music folder any more, so the reel plays without music. Pick another.`, style: "color:#a33a22" }));
      if (MU.track) {
        const au = el("audio", { controls: true, src: "/music/" + encodeURIComponent(MU.track) }); au.id = "mplayer"; au.style.marginTop = "8px"; mb.append(au);
        const seg = el("div", { className: "seg" }); seg.style.marginTop = "8px";
        for (const k of ["softer", "normal", "louder"]) { const b = el("button", { type: "button", textContent: k[0].toUpperCase() + k.slice(1) }); b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(MU.level === k)); b.addEventListener("click", () => tuPost("/api/music", { level: k })); seg.append(b); }
        const st = el("input", { type: "number", min: 0, max: 600, step: 0.5, value: MU.start || 0 }); st.setAttribute("aria-label", "Start the track at, in seconds"); st.style.width = "90px";
        const save = el("button", { type: "button", className: "b sm", textContent: "Save" }); save.addEventListener("click", () => tuPost("/api/music", { start: +st.value || 0 }));
        const here = el("button", { type: "button", className: "b sm", textContent: "Where the track above is paused" }); here.addEventListener("click", () => tuPost("/api/music", { start: +(au.currentTime || 0).toFixed(1) }));
        mb.append(seg, el("div", { className: "row" }, el("b", { textContent: "Start the track at (seconds)" }), st, save, here), el("p", { className: "hint", textContent: "Skip a slow intro: play the track, pause where it gets good, then press the button." }));
      }
      const add = el("input", { type: "file", accept: ".mp3,.m4a,.wav,.aac,.ogg,.flac,audio/*", hidden: true }), addBtn = el("button", { type: "button", className: "b sm", textContent: "Add a track from my computer" });
      addBtn.addEventListener("click", () => add.click());
      add.addEventListener("change", async () => { const f = add.files[0]; if (!f) return; try { const j = await (await fetch("/api/music-upload?name=" + encodeURIComponent(f.name), { method: "POST", body: f })).json(); if (!j.ok) throw new Error(j.error || "upload failed"); await tuState(); await tuPost("/api/music", { track: j.name }); } catch (e) { pill(e.message, true); } });
      mb.append(el("div", { className: "row" }, addBtn, add), el("p", { className: "hint", textContent: `The music dips while you talk and under each sound effect. Tracks live in ${MU.dir || "~/reels/music"}. Use music you're allowed to use.` }));
      if (TU.hasFinal && soundChanged) { const rm = el("button", { type: "button", className: "b", textContent: "Update the sound on my built reel (about 20 seconds)" }); rm.id = "remix";
        rm.addEventListener("click", async () => { try { const j = await (await fetch("/api/remix", { method: "POST" })).json(); if (!j.ok) throw new Error(j.error || "that didn't start"); soundChanged = false; pill("Updating the sound…"); build = { ...build, busy: true, text: "Mixing the sound." }; renderBuild(); setTimeout(pollBuild, 1500); } catch (e) { pill(e.message, true); } renderAudio(); });
        mb.append(el("div", { className: "row" }, rm)); }
    }
    const cp = $("#colorpair"), A0 = R.assets || {}; cp.textContent = "";
    if (A0.colourBefore && R.grade) for (const [cap, src] of [["Original", A0.colourBefore], ["With your color", A0.colourAfter]]) cp.append(el("figure", {}, el("figcaption", { textContent: cap }), el("img", { src, alt: cap + " frame", style: "width:100%;border-radius:var(--r);display:block" })));
    else cp.append(el("p", { className: "hint", textContent: "No color change is set for your brand, so the reel keeps its original color." }));
    const A = R.assets || {}, vp = $("#voicepair"); vp.textContent = "";
    if (A.audioOriginal && A.audioCleaned) for (const [cap, src] of [["Original", A.audioOriginal], ["Cleaned", A.audioCleaned]]) vp.append(el("figure", {}, el("figcaption", { textContent: cap }), el("audio", { controls: true, preload: "none", src })));
    else vp.append(el("p", { className: "hint", textContent: "No before and after for this reel. Your voice is still cleaned and set to Instagram's loudness on every build." }));
  }
  // what this page can't make by itself, said before the build, in plain words
  // 0.47.0: 1 picture, GIF or clip picked for a graphic, with no note, is a straight swap. The build does it; no Claude.
  const selfSwap = (e) => !!e && e.state === "c" && (e.files || []).length === 1 && !String(e.note || "").trim();
  function needsClaude() {
    const out = [], b = S.board || {};
    const ch = GFX.filter((g) => !g.gone && (b[g.id] || {}).state === "c" && !selfSwap(b[g.id])).length; if (ch) out.push(`${ch} graphic${ch > 1 ? "s" : ""} set to Change`);
    const w = (S.wanted || []).filter((x) => !x.done && !x.self).length; if (w) out.push(`${w} graphic${w > 1 ? "s" : ""} you added`);
    if (S.amount) out.push("a new answer to \"How many graphics\"");
    const mv = GFX.filter((g) => !g.gone && (b[g.id] || {}).state !== "d" && g.type !== "popup" && (b[g.id] || {}).where).length; if (mv) out.push(`${mv} graphic${mv > 1 ? "s" : ""} moved to a new place`);
    const n = Object.values(S.notes || {}).filter((x) => String(x || "").trim()).length; if (n) out.push(`${n} typed note${n > 1 ? "s" : ""}`);
    if ((S.revisions || []).length) out.push(`${S.revisions.length} note${S.revisions.length > 1 ? "s" : ""} on the draft`);
    if (String(S.brandRequest || "").trim()) out.push("a change to your brand");
    return out;
  }
  function renderRevs() {
    const box = $("#revs"); box.textContent = "";
    (S.revisions || []).forEach((r, k) => {
      const go = el("button", { type: "button", className: "ts", textContent: fmt(r.t), title: "Go to this moment" }); go.addEventListener("click", () => seekCut(r.t));
      const del = el("button", { type: "button", className: "b sm", textContent: "Remove" }); del.addEventListener("click", () => mutate(() => { S.revisions.splice(k, 1); }));
      box.append(el("div", { className: "cue" }, go, el("span", { className: "cname", textContent: r.text }), el("span", { className: "cctl" }, del)));
    });
  }
  function addRev() {
    const text = $("#revtext").value.trim(); if (!text) return $("#revtext").focus();
    const isBuilt = kind === "built";
    mutate(() => { S.revisions = [...(S.revisions || []), { t: +pos.toFixed(2), text, hash: isBuilt ? B.hash : null, ...(isBuilt ? {} : { rough: true }) }].sort((x, y) => x.t - y.t); }); $("#revtext").value = "";
  }
  $("#revadd").addEventListener("click", addRev); $("#revtext").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addRev(); } });
  $("#brandreq").addEventListener("input", (e) => { S.brandRequest = e.target.value; queueSave(); });
  // Versions and the plain list of what was done (0.45.0, moved here from Touch-ups). Both come from the reel's own record.
  function renderRecord() {
    const vs = $("#versions"), list = (TU && TU.built !== false && Array.isArray(TU.renders)) ? TU.renders : []; vs.textContent = "";
    if (!list.length) vs.append(el("p", { className: "hint", textContent: "Each build is kept. They show here after your first build." }));
    const older = el("div");
    list.slice().reverse().forEach((x, k) => {
      const name = x.baseline ? "Before editing" : "Build " + x.v, when = x.at ? new Date(x.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
      const open = el("a", { className: "b sm", href: "/files/" + (x.full || ""), target: "_blank", rel: "noopener", textContent: "Watch" }); open.style.textDecoration = "none"; open.style.display = "inline-flex"; open.style.alignItems = "center";
      const row = el("div", { className: "cue" }, el("span", { className: "ct", textContent: x.len ? fmt(x.len) : "" }), el("span", { className: "cname" }, name + (k === 0 && list.length > 1 ? " (newest)" : ""), el("small", { textContent: [when, ...(x.notes || []).slice(0, 2)].filter(Boolean).join(" · ") })), el("span", { className: "cctl" }, x.full ? open : null));
      row.dataset.v = x.v; (k === 0 ? vs : older).append(row);
    });
    if (list.length > 1) { const d = el("details", { id: "olderbuilds" }, el("summary", { textContent: `Older builds (${list.length - 1})` }), older); d.style.marginTop = "8px"; vs.append(d); }   // 0.46.2: only the newest shows
    const rc = $("#receipt"), lines = (TU && Array.isArray(TU.receipt)) ? TU.receipt : []; rc.textContent = "";
    if (!lines.length) rc.append(el("li", { textContent: "This fills in after your first build: seconds cut, speed, captions, graphics and sounds.", style: "list-style:none;margin-left:-18px" }));
    for (const l of lines) rc.append(el("li", { textContent: l.text }));
  }
  // ---- The storyboard strip (0.47.0). Same data and notes as /storyboard: GET and POST /api/storyboard. ----
  let sbSel = null, sbTimer = null, sbAll = false, sbNoteT = null;
  const sbScene = (n) => SB && SB.scenes.find((x) => x.n == n), sbNotes = () => (SB && SB.notes && SB.notes.scenes) || {};
  async function sbLoad() {
    clearTimeout(sbTimer); let j = null; try { j = await (await fetch("/api/storyboard", { cache: "no-store" })).json(); } catch { /* shown as not ready */ }
    const again = (ms) => { if (tab === "wrap") sbTimer = setTimeout(sbLoad, ms); };
    if (!j || j.none || j.error || j.making) { const had = SB; sceneOff(); SB = null; sbSel = null; if (had || !$("#sbstrip").hidden) renderSB(); $("#sbmsg").hidden = false; $("#sbmsg").textContent = j && j.making ? "Making your scenes. This takes a few seconds." : j && j.error ? "Your scenes couldn't be made: " + j.error : "Your scenes show here after your first build."; return again(j && j.making ? 1500 : 8000); }
    const fresh = !SB || SB.v !== j.v; if (fresh) { sceneOff(); SB = j; sbSel = null; sbAll = false; renderSB(); } else if (document.activeElement !== $("#sbnote")) { SB.notes = j.notes; sbMarks(); }
    again(8000);
  }
  function renderSB() {
    const on = !!SB; for (const id of ["sbstrip", "sbkey", "sbfoot", "sbplayall"]) $("#" + id).hidden = !on; $("#sbmsg").hidden = on; $("#sbbig").hidden = !on || sbSel == null;
    const strip = $("#sbstrip"); strip.textContent = ""; $("#sbhead").textContent = "";
    if (!on) return;
    $("#sbhead").textContent = `${SB.v ? "Build " + SB.v : "First build"} · ${SB.scenes.length} scenes · ${fmt(SB.scenes[SB.scenes.length - 1].end)}`;
    for (const sc of SB.scenes) {
      const fr = el("button", { type: "button", className: "fr", title: "Play this scene" }, el("img", { alt: "Scene " + sc.n, src: SB.base + sc.still + "?v=" + SB.v, loading: "lazy" }), el("span", { className: "pl", textContent: "▶" }));
      fr.setAttribute("aria-label", `Play scene ${sc.n}, ${fmt(sc.start)}`); fr.addEventListener("click", () => sbTap(sc.n));
      const f = el("div", { className: "sbf" }, el("div", { style: "position:relative" }, fr), el("span", { className: "tm", textContent: fmt(sc.start) })); f.dataset.n = sc.n; f.setAttribute("role", "listitem"); strip.append(f);
    }
    sbMarks();
  }
  function sbMarks() {
    if (!SB) return; const N = sbNotes(); let notes = 0, good = 0;
    for (const f of $$("#sbstrip .sbf")) { const x = N[f.dataset.n] || {}, fr = f.querySelector(".fr"); fr.querySelector(".sbdot")?.remove(); f.classList.toggle("sel", f.dataset.n == sbSel);
      if (x.note) { notes++; fr.append(el("span", { className: "sbdot note", title: "Has a note" })); } else if (x.ok) { good++; fr.append(el("span", { className: "sbdot ok", title: "Marked good" })); } }
    const done = SB.notes && SB.notes.done;
    $("#sbtally").textContent = done ? "Sent. Tell Claude: my storyboard notes are ready." : `${notes} note${notes === 1 ? "" : "s"} · ${good} marked good` + (notes ? "" : ". Send anyway if it all looks good.");
    $("#sbsend").textContent = done ? "Sent ✓" : "Send my notes to Claude";
  }
  // 0.61.1: a scene plays in the main player and nowhere else. The strip only shows which one is playing.
  const sbLit = (n) => { for (const x of $$("#sbstrip .sbf")) x.classList.toggle("playing", n != null && x.dataset.n == n); };
  function sbPlay(n) {
    const sc = sbScene(n); if (!sc) return; sbAll = false;
    playScene(sc.start, sc.end, null, () => sbLit(null)); sbLit(sc.n); $("#player")?.scrollIntoView({ block: "nearest" });
  }
  function sbTap(n) { if (mode === "scene" && !sbAll && sbSel == n) { sceneStop(); return; } sbOpen(n, true); }   // a 2nd tap stops it
  function sbFill() {
    const sc = sbScene(sbSel); if (!sc) return; const x = sbNotes()[sc.n] || {};
    $("#sbname").textContent = "Scene " + sc.n; $("#sbtime").textContent = `${fmt(sc.start)} to ${fmt(sc.end)}`; $("#sbsaid").textContent = sc.said || "";
    $("#sbon").textContent = (sc.cards || []).length ? "On screen: " + sc.cards.map((c) => c.label).join(" · ") : ""; const fl = $("#sbflags"); fl.textContent = ""; for (const t of sc.flags || []) fl.append(el("li", { textContent: t }));
    if (document.activeElement !== $("#sbnote")) $("#sbnote").value = x.note || ""; const ok = $("#sbok"); ok.setAttribute("aria-pressed", String(!!x.ok)); ok.textContent = x.ok ? "Good ✓" : "Looks good"; $("#sbsaved").textContent = "";
    $("#sbprev").disabled = sc.n === SB.scenes[0].n; $("#sbnext").disabled = sc.n === SB.scenes[SB.scenes.length - 1].n; sbMarks();
    $(`#sbstrip .sbf[data-n="${sc.n}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  function sbOpen(n, play) {
    const sc = sbScene(n); if (!sc) return; sbFlush(); sbSel = sc.n; $("#sbbig").hidden = false; sbFill();
    if (play) sbPlay(sc.n);
  }
  async function sbSave(body) {
    try { const j = await (await fetch("/api/storyboard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ v: SB.v, ...body }) })).json(); if (!j.ok) throw new Error(j.error || "that didn't save");
      SB.notes = j.notes; sbMarks(); if (body.n != null && body.n == sbSel) $("#sbsaved").textContent = "Saved"; }
    catch (e) { pill(String(e.message || e)); if (/older render/.test(String(e.message))) sbLoad(); }
  }
  function sbFlush() { if (sbNoteT) { clearTimeout(sbNoteT.t); const { n, v } = sbNoteT; sbNoteT = null; sbSave({ n, note: v }); } }
  $("#sbnote").addEventListener("input", (e) => { if (sbSel == null) return; $("#sbsaved").textContent = ""; if (sbNoteT) clearTimeout(sbNoteT.t); const n = +sbSel, v = e.target.value; sbNoteT = { n, v, t: setTimeout(sbFlush, 600) }; });
  $("#sbok").addEventListener("click", () => { if (sbSel == null) return; const on = $("#sbok").getAttribute("aria-pressed") !== "true"; $("#sbok").setAttribute("aria-pressed", String(on)); $("#sbok").textContent = on ? "Good ✓" : "Looks good"; sbSave({ n: +sbSel, ok: on }); });
  const sbStep = (d) => { const i = SB.scenes.findIndex((x) => x.n == sbSel), sc = SB.scenes[i + d]; if (sc) sbOpen(sc.n, true); };
  $("#sbprev").addEventListener("click", () => sbStep(-1)); $("#sbnext").addEventListener("click", () => sbStep(1));
  $("#sbclose").addEventListener("click", () => { sbFlush(); if (mode === "scene") sceneStop(); sbAll = false; $("#sbbig").hidden = true; });
  $("#sbplayall").addEventListener("click", () => {
    if (!SB) return; if (mode === "scene" && sbAll) return sceneStop();
    sbOpen(SB.scenes[0].n, false); $("#player")?.scrollIntoView({ block: "nearest" });
    playScene(0, null, (t) => { const sc = SB.scenes.find((x) => t >= x.start && t < x.end); if (sc && sc.n != sbSel && document.activeElement !== $("#sbnote")) { sbSel = sc.n; sbFill(); } if (sc) sbLit(sc.n); },
      () => { sbAll = false; sbLit(null); $("#sbplayall").textContent = "▶ Play all"; });
    sbAll = true; sbLit(SB.scenes[0].n); $("#sbplayall").textContent = "❚❚ Pause";
  });
  $("#sbedit").addEventListener("click", () => { const sc = sbScene(sbSel); if (!sc) return; sbFlush(); showTab("style"); seekCut(sc.start); window.scrollTo({ top: 0, behavior: "smooth" }); });
  $("#sbsend").addEventListener("click", () => { if (SB) { sbFlush(); sbSave({ done: true }); } });

  const buildLabel = () => { const w = $("#build").dataset.need, again = B && B.url; return w ? `Build ${again ? "again " : ""}without ${w}` : again ? "Build again" : "Build my reel"; };
  function renderWrap() {
    renderRevs(); renderRecord(); const br = $("#brandreq"); if (document.activeElement !== br) br.value = S.brandRequest || "";
    const need = needsClaude(), box = $("#needs"), bb = $("#build");
    if (box.contains(bb)) { box.after(bb); bb.classList.add("pri"); }   // 0.61.2: the build button sits in the box's 2nd choice; take it out before the box is emptied
    box.hidden = !need.length; box.textContent = "";
    // 0.46.2: this box read as a riddle ("Build my reel can't make these"). It now says how many changes are waiting on
    // Claude, why, and the 2 things the person can do, each with its own result.
    if (need.length) {
      const ul = el("ul"); for (const x of need) ul.append(el("li", { textContent: x }));
      // 0.61.2: 2 choices side by side, each with its own button. Copy "build preview" is the filled one, because having
      // Claude make the changes is the usual next step; the build button moves into the 2nd choice while this box shows.
      const n = need.reduce((t, x) => t + (parseInt(x, 10) || 1), 0), these = n === 1 ? "it" : `all ${n}`, them = n === 1 ? "it" : `the ${n}`;
      const copy = el("button", { type: "button", className: "b ink", id: "copybp", textContent: "Copy \"build preview\"" });
      copy.addEventListener("click", async () => { try { await navigator.clipboard.writeText("build preview"); copy.textContent = "Copied. Now paste it in your Claude chat"; } catch { copy.textContent = "Type it in your Claude chat: build preview"; } });
      const one = el("div", { className: "choice" }, el("b", { textContent: `Make ${these}, then build` }), el("p", { textContent: "Claude makes what's new, like a graphic or a rewrite, then builds your reel." }), el("p", { innerHTML: "In your Claude chat, type <b>build preview</b>." }), copy);
      const two = el("div", { className: "choice", id: "choice2" }, el("b", { textContent: `Build now, without ${them}` }), el("p", { textContent: "You get your cuts, captions, sounds, look and the graphics you kept." }), el("p", { textContent: n === 1 ? "That change stays saved for later." : `The ${n} changes stay saved for later.` }));
      const more = el("details", {}, el("summary", { textContent: n === 1 ? "See the change" : `See the ${n} changes` }), ul);
      box.append(el("b", { className: "nh", textContent: n === 1 ? "1 of your changes needs Claude. Pick 1." : `${n} of your changes need Claude. Pick 1.` }), el("div", { className: "choices" }, one, two), more);
      two.append($("#build")); $("#build").classList.remove("pri");
    }
    $("#build").dataset.need = need.length ? (need.reduce((t, x) => t + (parseInt(x, 10) || 1), 0) === 1 ? "it" : "them") : "";
    if (!build.busy) $("#build").textContent = buildLabel();   // 0.61.2: the label follows the box at once
    const wn = $("#wrapnote"); if (document.activeElement !== wn) wn.value = (S.notes || {}).preview || "";
    // Modified by By Mel Ross: Claude's answer to this note and whether it is done (scripts/note_replies.py writes noteReplies.preview); an answer belongs to the wording it was given for
    { const box = $("#wrapreply"), n = (x) => String(x || "").split(/\s+/).filter(Boolean).join(" "), note = n((S.notes || {}).preview), r = (S.noteReplies || {}).preview;
      if (!box) return;
      if (!note || !r || !(r.answer || r.done)) { box.hidden = true; box.textContent = ""; } else { const same = n(r.note) === note; box.hidden = false; box.className = "reply " + (!same ? "old" : r.done ? "done" : "open");
        box.textContent = !same ? `Claude answered an earlier version of this note: ${r.answer}` : `${r.done ? "Done" : "Answered, not done yet"}: ${r.answer}`; } }
  }
  $("#wrapnote").addEventListener("input", (e) => { S.notes = { ...(S.notes || {}), preview: e.target.value }; if (!e.target.value.trim()) delete S.notes.preview; queueSave(); renderWrapNeeds(); });
  const renderWrapNeeds = () => { const keep = $("#wrapnote").value; renderWrap(); $("#wrapnote").value = keep; };

  // ---------- Wrap up: build ----------
  const STEP_TEXT = { queued: "Waiting to start.", cut: "Cutting the video.", render: "Building the video. This is the long part.", sound: "Mixing the sound.", checks: "Checking it.", copies: "Saving this version." };
  let build = { busy: false, text: "", error: "", told: [] };
  // 0.46.0: once a build matches your choices, this box folds to 1 line so the notes and versions are the next thing on screen. It opens
  // again by itself when you change something or a build is running, and the button opens or folds it by hand.
  let wrapOpen = null, wrapWasFresh = false;
  $("#wraptoggle").addEventListener("click", () => { wrapOpen = $("#wrapbody").hidden; renderBuild(); });
  function foldWrap() {
    const done = fresh() && !build.busy && !build.error;
    if (done !== wrapWasFresh) { wrapWasFresh = done; wrapOpen = null; }   // a new build, or a new change: back to automatic
    const open = wrapOpen ?? !done, t = $("#wraptoggle");
    $("#wrapbody").hidden = !open; t.hidden = false; t.textContent = open ? "Hide" : "Show"; t.setAttribute("aria-expanded", String(open));   // 0.46.2: Hide is always there, not only after a matching build
    const sum = $("#wrapsum"); sum.hidden = open; if (!done) sum.textContent = "The build box is hidden. Tap Show to build your reel.";
    if (done) sum.textContent = `Built ${new Date(B.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. It matches your choices.` + (build.told.length ? ` ${build.told.length} thing${build.told.length > 1 ? "s" : ""} still need${build.told.length > 1 ? "" : "s"} Claude. Tap Show to see.` : "");
  }
  function renderBuild() {
    if (!R) return;
    foldWrap();
    const m = $("#buildmsg"); m.className = "";
    if (build.busy) m.textContent = build.text;
    else if (build.error) { m.textContent = build.error; m.className = "bad"; }
    else if (fresh()) { m.textContent = `Built ${new Date(B.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. It matches your choices. Press play on the preview.`; m.className = "ok"; }
    else if (B && B.url) m.textContent = "You've changed things since the last build. Build again to see them.";
    else m.textContent = "Not built yet.";
    $("#build").disabled = build.busy; $("#build").textContent = build.busy ? "Building…" : buildLabel();
    // 0.47.0: these lines are written for Claude ("CHANGE REQUESTED: g4 @ cut 9.4s"). People get 1 sentence, with the lines folded away.
    const tb = $("#told"); tb.textContent = "";
    if (build.told.length && !build.busy) {
      const n = build.told.length, ul = el("ul"); for (const t of build.told) ul.append(el("li", { textContent: t }));
      tb.append(el("p", { className: "hint", innerHTML: `This build left out ${n} change${n > 1 ? "s" : ""} that need${n > 1 ? "" : "s"} Claude. To add ${n > 1 ? "them" : "it"}, type <b>build preview</b> in your Claude chat.` }), el("details", {}, el("summary", { textContent: "What Claude will get" }), ul));
    }
  }
  async function pollBuild() {
    try {
      const j = await (await fetch("/api/review-build")).json(), st = j.build.state;
      if (st === "importing") build = { ...build, busy: true, text: "Reading your choices." };
      else if (st === "rendering") build = { ...build, busy: true, text: STEP_TEXT[j.job.step] || "Building." };
      else if (st === "failed") build = { busy: false, text: "", error: "The build stopped: " + (j.build.error || "unknown reason") + " Tell Claude \"the build failed\" and it will look.", told: [] };
      else if (st === "done") { const was = build.busy; build = { busy: false, text: "", error: "", told: j.build.told || [] }; if (was) { quickPoll(); tuState(); sbLoad(); } }
      else build = { ...build, busy: false };
    } catch { build = { ...build, busy: false }; }
    renderBuild(); syncSource(); if (build.busy) setTimeout(pollBuild, 2000);
  }
  $("#build").addEventListener("click", async () => {
    clearTimeout(timer); clearTimeout(quickT); if (dirty) saveNow(); await saving;
    if (saveFailed) { build = { busy: false, text: "", error: "Your last changes didn't save, so a build would leave them out. Check the Unmess Reels link is still running, then press Build again.", told: [] }; renderBuild(); return; }
    build = { busy: true, text: "Reading your choices.", error: "", told: [] }; renderBuild(); syncSource();
    for (let i = 0; i < 200 && quickBusy(); i++) { await new Promise((r) => setTimeout(r, 500)); await quickPoll(); }
    try { const r = await fetch("/api/review-build", { method: "POST" }), j = await r.json(); if (!j.ok) throw new Error(j.error || "the build did not start"); }
    catch (e) { build = { busy: false, text: "", error: /Failed to fetch|NetworkError|404/.test(String(e.message)) ? "This page can't start a build from here. Tell Claude \"build preview\"." : "The build did not start: " + e.message, told: [] }; renderBuild(); return; }
    setTimeout(pollBuild, 1500);
  });

  function renderAll() { renderPace(); renderWords(); renderCaps(); renderStyle(); renderAudio(); renderWrap(); renderBuild(); syncSource(); }

  // ---------- load ----------
  (async () => {
    const links = window.REEL_STUDIO_LINKS || {};
    $$(".steps .step[data-step]").forEach((el) => { const u = links[el.dataset.step]; if (typeof u === "string" && /^\/[\w\-\/]*$/.test(u)) { el.href = u; el.classList.remove("off"); el.removeAttribute("title"); } });
    const db = await window.claude?.use?.("db");
    if (!db) { $("#reelname").textContent = "This page can't load the reel. Open it from your Unmess Reels link."; return; }
    try {
      const rs = await db.doc("reel/current").get();
      if (!rs.exists) {   // 0.45.1: a reel Claude built in chat has no choices for this page to load. Say so, and say what still works.
        let st = {}; try { st = await (await fetch("/api/stage")).json(); } catch { /* no editor behind the page */ }
        $(".tabs").hidden = true; $(".wrap").hidden = true; $("#undo").hidden = true; $("#redo").hidden = true;
        $("#reelname").textContent = st.reel || "";
        const box = el("section", { id: "noreview" });
        if (st.built) box.append(el("h2", { textContent: "This reel was built in chat" }),
          el("p", { className: "lede", textContent: "Claude built it without setting up this page, so your cuts, style and sound choices aren't here to edit. Nothing is wrong with the reel." }),
          el("p", { className: "lede", innerHTML: "<b>To edit it here,</b> go to your Claude chat and type: <b>set up the Edit page for this reel</b>. Then reload this page." }),
          el("p", { className: "lede", textContent: "These 2 work on it right now:" }),
          el("div", { className: "tlrow", style: "justify-content:flex-start" }, el("a", { className: "b pri", href: "/storyboard", textContent: "Open the storyboard", style: "display:inline-flex;align-items:center;text-decoration:none" }), el("a", { className: "b", href: "/touchups", textContent: "Small fixes in Touch-ups", style: "display:inline-flex;align-items:center;text-decoration:none" })));
        else box.append(el("h2", { textContent: "No reel here yet" }), el("p", { className: "lede", textContent: "Ask Claude to edit a clip first. Your reel opens on this page when it's ready." }));
        box.style.maxWidth = "720px"; box.style.margin = "16px auto"; $(".wrap").after(box);
        return;
      }
      R = rs.data();
      if (R.fonts) { const css = [["rb", R.fonts.body], ["ra", R.fonts.accent]].filter((f) => f[1]).map(([n, u]) => `@font-face{font-family:${n};src:url(${u});font-display:swap}`).join(""); document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css })); }
      ref = db.doc("review/current");
      const rv = await ref.get(); if (rv.exists) { S = { ...blank(), ...JSON.parse(JSON.stringify(rv.data())) }; baseDoc = JSON.parse(JSON.stringify(rv.data())); baseTag = rv.etag || null; }
      ref.onSnapshot((s) => {   // Claude, or the current Edit page in another tab, changed the choices: take theirs (0.62.0: merged under unsaved taps, compared by content)
        if (!s.exists || !R) return;
        if (s.etag ? s.etag === baseTag : false) return;   // our own save, or one already merged
        const d = s.data();
        if (!s.etag && (d.updatedAt === mine || sent.has(d.updatedAt) || dirty)) return;   // claude.ai storage has no version tag: the old rule
        if (strip(d) === strip(S)) { baseDoc = JSON.parse(JSON.stringify(d)); baseTag = s.etag || baseTag; return; }
        if (dirty) { const c = takeRemote(d, s.etag); sayMerge(c); queueSave(); return; }
        S = { ...blank(), ...JSON.parse(JSON.stringify(d)) }; baseDoc = JSON.parse(JSON.stringify(d)); baseTag = s.etag || baseTag; undo = []; redo = []; syncUndo(); recompute(); renderAll(); setPos(pos); pill("Updated from another page");
      }, () => {});
      db.doc("builds/latest").onSnapshot((s) => { B = s.exists ? s.data() : null; if (R && P) { renderBuild(); syncSource(); } }, () => {});
      recompute(); restoreUndo();
      const want = location.hash.slice(1); tab = ["trim", "style", "audio", "wrap"].includes(want) ? want : "trim";
      renderPace(); renderWords(); renderCaps(); renderStyle(); renderAudio(); renderWrap(); showTab(tab); pollBuild(); quickPoll().then(autoReal);
      if (!R.capsBase) fetch("/api/caption-looks").then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.ok) { CAPLOOKS = j; renderAll(); } }).catch(() => {});
      fetch("/api/sfx-library").then((r) => (r.ok ? r.json() : null)).then((j) => { LIB = j && j.sounds ? j.sounds : null; renderAudio(); }).catch(() => {});
      tuState();
      const L = window.REEL_STUDIO_LINKS || {}; if (L.cover) $("#tocover").href = L.cover;
      // 0.59.0: "Make a carousel" only when the optional Unmess Posts app answers on this computer (the server asks it; see companion.mjs)
      if (window.REEL_STUDIO_LINKS) fetch("/api/companion").then((r) => (r.ok ? r.json() : null)).then((j) => { const a = $("#tocarousel"); if (j && j.posts && j.posts.link && a) { a.href = j.posts.link; a.hidden = false; } }).catch(() => {});
    } catch (e) { $("#reelname").textContent = "The reel didn't load. Reload the page."; console.error(e); }
  })();
})();
