// Unmess Posts: "Start from a reel" (2026-12-03). Opening screen, reel picker, frames as pictures, reel source on slides.json.
// Loaded after unmess.js; wraps a few of its functions.
G.reel = null; G.frames = [];
S.source = null;

// ---------- steps: 0 = opening choice, R = reel list, 1 = script + pictures, 2 = questions ----------
gStep = function (n) {
  ["g0", "gR", "g1", "g2"].forEach(id => $(id).style.display = id === "g" + n ? "" : "none");
  $("st0").classList.toggle("on", n === 0 || n === "R"); ["st1", "st2", "st3"].forEach((id, k) => $(id).classList.toggle("on", k + 1 === n));
  if (n === 1) { $("g-script").dispatchEvent(new Event("input")); }
};
function gFresh() { G.reel = null; G.frames = []; G.pics = G.pics.filter(p => !p.fromReel); rBanner(); rFrames(); gPics(); gStep(1); }

// ---------- reel list ----------
const esc = s => CS.esc(String(s == null ? "" : s));
async function rList() {
  gStep("R"); const all = $("r-all").checked; $("r-list").innerHTML = `<p class="note">Looking for your reels…</p>`;
  const d = await api("/api/reels" + (all ? "?all=1" : ""));
  $("r-hid").textContent = d.hiddenCount ? `(${d.hiddenCount} hidden)` : "";
  $("r-where").textContent = `Looked in: ${d.roots.join(", ")}${d.videoDirs && d.videoDirs.length ? " and " + d.videoDirs.join(", ") : ""}. Reel folders are only read, never changed.`;
  $("r-wnote").textContent = d.whisper ? "I pull frames from it. If you don't paste the words, I transcribe it here on this computer (about 10 seconds a minute)." : "I pull frames from it. There's no Whisper on this computer, so paste the words too.";
  $("r-list").innerHTML = d.reels.length ? d.reels.map(r => `<div class="reel" onclick='rOpen({id:${JSON.stringify(r.id)}})' title="${esc(r.path)}"><img loading="lazy" src="/api/reel-thumb?id=${encodeURIComponent(r.id)}"><div><b>${esc(r.title)}</b><span class="note">${esc(r.date)}${r.kind === "video" ? " · video only" : ""}${r.hidden ? " · " + esc(r.why) : ""}</span><br><span class="note">${r.words ? r.words + " words" : d.whisper ? "no transcript: I'll transcribe it" : "no transcript"}</span></div></div>`).join("") : `<p class="note">No finished reels found. Drop the MP4 or paste the transcript below.</p>`;
}
async function rOpen(arg, extra) {
  const msg = $("r-list"); gStep("R"); msg.innerHTML = `<p class="note">Reading the words and pulling frames from your reel… (10 to 40 seconds)</p>`;
  const r = await api("/api/reel-open?brand=" + encodeURIComponent(S.slug), { method: "POST", body: JSON.stringify(arg) });
  if (r.error && !r.frames) { msg.innerHTML = `<div class="flag">${esc(r.error)}</div><button class="s" onclick="rList()">Back to my reels</button>`; return; }
  rUse(r, extra);
}
function rUse(r, extra) {
  G.reel = r.reel; G.frames = r.frames || [];
  let script = r.script || "";
  if (extra && extra.text) script = extra.text;
  $("g-script").value = script; G.pics = G.pics.filter(p => !p.fromReel);
  const cov = G.frames.find(f => f.cover); if (cov) rTick(G.frames.indexOf(cov), true, true);
  rBanner(r.note || (r.error ? r.error : "")); rFrames(); gPics(); gStep(1);
  if (!script) toast("No words found for this reel. Paste them in the script box.");
}
function rBanner(note) {
  const b = $("r-banner"); if (!G.reel) { b.style.display = "none"; return; }
  const R = G.reel; b.style.display = "";
  b.innerHTML = `<div class="row"><div style="flex:3"><b>From your reel:</b> ${esc(R.title)} <span class="note">· ${esc(R.date || "")}</span><div class="note">Words from ${esc(R.wordsFrom || "what you pasted")}${R.framesFrom ? `, frames from ${esc(R.framesFrom)}` : ""}. Ums, uhs and "you know"s are taken out; the rest is how you said it. Edit freely.</div>${note ? `<div class="flag">${esc(note)}</div>` : ""}</div><button class="s" style="flex:none" onclick="rList()">Pick another reel</button><button class="s" style="flex:none" onclick="gFresh()">Start fresh instead</button></div>`;
}
function fmtT(t) { t = Math.round(t); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); }
function rFrames() {
  const el = $("r-frames"); if (!G.frames.length) { el.innerHTML = ""; return; }
  el.innerHTML = `<h2>Frames from your reel</h2><p class="note" style="margin-top:-6px">Tick the ones you want. The green one is my pick for the cover (sharp, face clear).</p><div class="pics" style="margin-bottom:16px">${G.frames.map((f, k) => `<div class="pic fr">${f.cover ? `<span class="tag">Suggested cover</span>` : ""}<img src="${f.url}" style="object-fit:cover"><label><input type="checkbox" ${G.pics.some(p => p.frame === f.file) ? "checked" : ""} onchange="rTick(${k},this.checked)"> Use · ${fmtT(f.t)}${f.faces ? "" : " · no face"}</label></div>`).join("")}</div>`;
}
function rTick(k, on, quiet) {
  const f = G.frames[k]; if (!f) return;
  if (on) {
    let item = S.library.find(a => a.file === f.file);
    if (!item) { item = { file: f.file, kind: "pic", name: `${(G.reel && G.reel.title || "Reel").slice(0, 40)} ${fmtT(f.t)}`, shot: false, fromReel: true }; S.library.push(item); renderLib(); changed(); }
    if (!G.pics.some(p => p.frame === f.file)) G.pics.push({ item, place: f.cover ? "cover" : "auto", fromReel: true, frame: f.file });
  } else G.pics = G.pics.filter(p => p.frame !== f.file);
  if (!quiet) gPics();
}
// Picture list on step 1: reel frames are chosen in the frames panel, so only her own pictures show here.
gPics = function () {
  $("g-pics").innerHTML = G.pics.map((p, k) => p.fromReel ? "" : `<div class="pic"><button class="x s" onclick="G.pics.splice(${k},1);gPics()">×</button><img src="${assetBase()}/assets/${p.item.file}?v=${Date.now() % 1e5}"><div>${CS.esc(p.item.name)}</div><label><input type="checkbox" ${p.item.shot ? "checked" : ""} onchange="gReshot(${k},this.checked)"> Screenshot (trim and frame)</label>${p.item.why ? `<div class="note">Detected: ${p.item.why}</div>` : ""}</div>`).join("");
  const n = G.pics.filter(p => p.fromReel).length; if (G.frames.length) { const h = $("r-frames").querySelector("h2"); if (h) h.textContent = `Frames from your reel${n ? ` (${n} picked)` : ""}`; }
};
async function rPasteGo() {
  const t = $("r-paste").value.trim(); if (!t) return toast("Paste the words first");
  const r = await api("/api/reel-text", { method: "POST", body: JSON.stringify({ text: t }) });
  G.reel = { title: "Pasted transcript", date: new Date().toISOString().slice(0, 10), kind: "pasted", wordsFrom: "what you pasted" }; G.frames = [];
  $("g-script").value = r.script; G.pics = G.pics.filter(p => !p.fromReel); rBanner(); rFrames(); gPics(); gStep(1);
}
async function rUpload(file) {
  if (!file || !/^video\//.test(file.type) && !/\.(mp4|mov|m4v)$/i.test(file.name)) return toast("That isn't a video");
  const pasted = $("r-paste").value.trim(); gStep("R"); $("r-list").innerHTML = `<p class="note">Reading ${esc(file.name)}: pulling frames${pasted ? "" : " and transcribing on this computer"}… (up to a minute or two)</p>`;
  const r = await api(`/api/reel-upload?brand=${encodeURIComponent(S.slug)}&name=${encodeURIComponent(file.name)}&transcribe=${pasted ? 0 : 1}`, { method: "POST", body: file });
  if (r.error && !r.frames) { $("r-list").innerHTML = `<div class="flag">${esc(r.error)}</div>`; return; }
  if (pasted) { const c = await api("/api/reel-text", { method: "POST", body: JSON.stringify({ text: pasted }) }); r.reel.wordsFrom = "what you pasted"; rUse(r, { text: c.script }); } else rUse(r);
}
function rPickMp4() { const el = $("file"); el.value = ""; el.accept = "video/*"; el.onchange = () => { el.accept = ""; rUpload(el.files[0]); }; el.click(); }
(() => { const d = $("r-drop"); ["dragover", "dragenter"].forEach(e => d.addEventListener(e, ev => { ev.preventDefault(); d.classList.add("over"); })); ["dragleave", "drop"].forEach(e => d.addEventListener(e, ev => { ev.preventDefault(); d.classList.remove("over"); })); d.addEventListener("drop", ev => rUpload(ev.dataTransfer.files[0])); })();

// ---------- AI prompt: spoken reel text ----------
const _gPrompt = gPrompt;
gPrompt = function () {
  let p = _gPrompt(); if (!G.reel) return p;
  return p.replace("KEEP HER WORDS.", `SOURCE: this is spoken reel text, the transcript of her finished reel "${G.reel.title}". Tighten it into slides: drop spoken filler, repeats, false starts and "so"/"and" openers, but keep her words and phrasing. One idea per slide. A spoken sign-off like "follow for more" or "comment X" is the ask, not a point.\n\nKEEP HER WORDS.`);
};

// ---------- record where a carousel came from ----------
function sourceRec() { const R = G.reel; if (!R) return null; return { type: R.kind === "pasted" ? "pasted-transcript" : "reel", title: R.title, date: R.date || null, folder: R.folder || null, mp4: R.mp4 || null, file: R.file || null, delivered: R.delivered || null, wordsFrom: R.wordsFrom || null, framesFrom: R.framesFrom || null, builtAt: new Date().toISOString() }; }
const _gBuild = gBuild;
gBuild = async function () { const before = S.slides; await _gBuild(); if (S.slides !== before) { S.source = sourceRec(); changed(); } };
save = async function () {
  const sl = S.source || S.stories ? { source: S.source || null, slides: S.slides, ...(S.stories ? { stories: S.stories } : {}) } : S.slides;
  await fetch("/api/brand?brand=" + S.slug, { method: "POST", body: JSON.stringify(S.brand) }); await fetch("/api/slides?brand=" + S.slug, { method: "POST", body: JSON.stringify(sl) }); await fetch("/api/library?brand=" + S.slug, { method: "POST", body: JSON.stringify(S.library) }); $("saved").textContent = "saved"; loadBrandsKeep();
};
const _loadBrand = loadBrand;
loadBrand = async function (s) { await _loadBrand(s); const d = await api("/api/brand?brand=" + encodeURIComponent(s)); S.source = d.source || null; S.stories = d.stories || null; if (window.stLoaded) stLoaded(); };
const _folderName = folderName;
folderName = function () { const f = _folderName(); if (!S.source || !S.source.title) return f; const t = S.source.title.replace(/[^\w\- ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40); return `${f} (from reel ${t})`; };
const _api = api;
api = function (p, o) { if ((p === "/api/export" || p === "/api/video") && o && o.body && typeof o.body === "string") { const j = JSON.parse(o.body); if (S.source) j.source = S.source; if (S.stories && p === "/api/export" && !j.stories && !j.storyMode) j.stories = S.stories; o = { ...o, body: JSON.stringify(j) }; } return _api(p, o); };

// ---------- open on the choice screen, or go straight to a reel from Unmess Reels (?reel=<absolute path>) ----------
(async () => {
  gStep(0); const q = new URLSearchParams(location.search), rp = q.get("reel");
  if (!rp) return;
  for (let k = 0; k < 100 && !S.slug; k++) await new Promise(r => setTimeout(r, 100));
  document.querySelector("[data-t=start]").click(); rOpen({ path: rp });
})();

// Reel frames the AI didn't place go with the points, spread through the carousel (not on the last slide).
const _gSuggest = gSuggest;
gSuggest = function (n) { const m = _gSuggest(n); const rf = G.pics.filter(p => p.fromReel && p.place !== "cover"); rf.forEach((p, k) => m.set(p, n ? "point" + (Math.min(n, Math.round((k + 1) * n / (rf.length + 1))) || 1) : "extra")); return m; };
// A reel frame with no free slide is left out (not given its own "screen" slide titled with the frame name).
const _placePics = placePics;
placePics = function (sl) { const out = _placePics(sl); return out.filter(s => !(s.type === "screen" && G.pics.some(p => p.fromReel && p.item.file === s.image && s.headline === p.item.name.replace(/[-_]/g, " ")))); };
