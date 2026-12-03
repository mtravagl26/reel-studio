// Unmess Posts: Stories (2026-12-03). 1080x1920 frames from the same reel or script as the carousel.
// Default set of 4: new-reel teaser (cover frame + link sticker box), one key point, a poll/question (sticker box), the ask.
S.stories = S.stories || null;
let stCur = 0, stEditing = false, stHist = [], stOnly = false;
const STF = { teaser: ["kicker", "headline"], point: ["kicker", "headline", "body"], poll: ["kicker", "headline", "options"], ask: ["kicker", "headline", "keyword", "body"] };
const STN = { teaser: "New reel teaser", point: "Key point", poll: "Poll or question", ask: "Ask / keyword" };
const stCtx = (i, extra) => Object.assign({ brand: S.brand, library: S.library, assetBase: assetBase(), index: i + 1, total: (S.stories || []).length, marks: S.brand.storyMarks !== false }, extra || {});
function stSnap() { stHist.push(JSON.stringify(S.stories || [])); if (stHist.length > 60) stHist.shift(); }
function stUndo() { if (!stHist.length) return toast("Nothing to undo"); S.stories = JSON.parse(stHist.pop()); stCur = Math.min(stCur, Math.max(0, S.stories.length - 1)); stRender(); changed(); }

// ---------- build ----------
const words12 = t => { const w = CS.plain(t).replace(/\s+/g, " ").trim().split(" "); return w.length <= 12 ? t.trim() : w.slice(0, 12).join(" ").replace(/[,;:]$/, "") + "…"; };
function stCoverPic() { const c = G.pics.find(p => p.place === "cover") || G.pics.find(p => p.fromReel); if (c) return c.item.file; const s0 = (S.slides || [])[0]; return s0 && s0.image || ""; }
function stLocal(script, A) {
  const P = paras(script || ""), se = CS.sentences(P.join(" ")), hook = (CS.sentences(P[0] || "")[0] || P[0] || "").replace(/[.]$/, "");
  const pts = (S.slides || []).filter(s => s.type === "point" || s.type === "screen");
  const mid = se.slice(1, -1).filter(x => { const n = CS.words(x); return n >= 5 && n <= 12; });
  const key = pts[0] ? CS.plain(pts[0].headline) : mid[0] || se[1] || hook;
  const ask = askStory(A);
  return [
    { type: "teaser", kicker: G.reel && G.reel.kind !== "pasted" ? "New reel" : "New post", headline: words12(hook), image: stCoverPic() },
    { type: "point", kicker: "The short version", headline: words12(key.replace(/[.]$/, "")) },
    { type: "poll", kicker: "Quick poll", headline: "Have you run into *this*?", options: "Yes / Not yet" },
    ask
  ];
}
function askStory(A) {
  A = A || gAnswers();
  if (A.goal === "comments") return { type: "ask", kicker: "Want it?", headline: A.get ? `Get ${A.get}` : "Want the *guide*?", keyword: A.keyword || "YES", body: "DM me the word and I'll send it." };
  if (A.goal === "link" || A.goal === "calls") return { type: "ask", kicker: "Next step", headline: A.ask, sticker: "link" };
  return { type: "ask", kicker: "Before you go", headline: A.ask || "Save the post for *later*" };
}
function stParseAI(txt) {
  try { const m = String(txt || "").replace(/```json|```/g, "").match(/\{[\s\S]*\}/); const j = JSON.parse(m[0]); return (j.stories || []).filter(s => s && STF[s.type]).map(s => ({ ...s, headline: words12(String(s.headline || "")) })); } catch { return null; }
}
function stFinish(list, A) {
  list = list.slice(0, 6); const t = list.find(s => s.type === "teaser"); if (t && !t.image) t.image = stCoverPic();
  const k = list.findIndex(s => s.type === "ask"), mine = askStory(A);
  if (k >= 0) { const ai = list[k]; list[k] = Object.assign(mine, A.goal === "comments" ? {} : { headline: ai.headline || mine.headline }, ai.kicker ? { kicker: ai.kicker } : {}); } else list.push(mine);
  return list;
}

// ---------- AI prompt: story rules ----------
const _gPromptSt = gPrompt;
gPrompt = function () {
  let p = _gPromptSt(); const mk = ($("q-make") || {}).value || "both"; if (mk === "carousel") return p;
  const rules = `\nSTORIES (Instagram, 1080x1920)\n- Also write 4 story frames: "teaser" (her hook, announcing the new ${G.reel ? "reel" : "post"}), "point" (the one line people should remember), "poll" (a yes/no or this-or-that question her audience can answer, with 2 short options), "ask" (the same single ask as the carousel).\n- One line per frame, about 12 words max. Use her words. A "kicker" is an optional 1 to 3 word label.\n`;
  p = p.replace("\nHER SCRIPT", rules + "\nHER SCRIPT");
  return p.replace(/\]\}\s*$/, `],"stories":[{"type":"teaser","kicker":"New reel","headline":"..."},{"type":"point","kicker":"...","headline":"..."},{"type":"poll","kicker":"Quick poll","headline":"...?","options":"Yes / Not yet"},{"type":"ask","kicker":"...","headline":"...","keyword":"(only for comment-a-word asks)"}]}`);
};
const _apiSt = api;
api = async function (p, o) { const r = await _apiSt(p, o); if (p === "/api/ai" && o && o.method === "POST" && r) window._lastAI = r.text || ""; return r; };
const _gBuildSt = gBuild;
gBuild = async function () {
  const mk = ($("q-make") || {}).value || "both", mode = (document.querySelector("input[name=q-ai]:checked") || {}).value, A = gAnswers(), keep = S.slides, keepSrc = S.source;
  window._lastAI = ""; await _gBuildSt();
  const built = S.slides !== keep; if (!built) return;
  if (mk === "carousel") return;
  const ai = mode === "claude" ? stParseAI(window._lastAI) : mode === "paste" ? stParseAI($("g-answer").value) : null;
  if (mk === "stories") { S.slides = keep; S.source = keepSrc; stOnly = true; renderSlides(); } else stOnly = false;
  stSnap(); S.stories = stFinish(ai && ai.length ? ai : stLocal($("g-script").value, A), A); if (G.reel || mk !== "stories") S.storySource = typeof sourceRec === "function" ? sourceRec() : null;
  stCur = 0; stRender(); changed();
  if (mk === "stories") { document.querySelector("[data-t=sto]").click(); toast(`Made ${S.stories.length} stories.`); } else toast(`Built ${S.slides.length} slides and ${S.stories.length} stories.`);
};
function stMake() {
  const t = $("g-script").value.trim() || (S.slides || []).map(s => [s.headline, s.body].filter(Boolean).join(". ")).join("\n\n");
  if (!t) return toast("Paste a script on the Start tab first");
  stSnap(); S.stories = stFinish(stLocal(t, gAnswers()), gAnswers()); stCur = 0; stRender(); changed(); toast("Made 4 stories from your script. Edit any line.");
}
function stAdd() { if (!S.stories) S.stories = []; stSnap(); const t = $("st-add").value; S.stories.splice(stCur + 1, 0, t === "ask" ? askStory() : { type: t, kicker: "", headline: t === "poll" ? "Your question?" : "Your line", options: t === "poll" ? "Yes / No" : undefined, image: t === "teaser" ? stCoverPic() : undefined }); stCur = Math.min(stCur + 1, S.stories.length - 1); stRender(); changed(); }

// ---------- editor ----------
function stRender() { if (!S.brand) return; stList(); stPreview(); }
function stList() {
  const L = S.stories || []; if (!L.length) { $("st-list").innerHTML = `<p class="note">No stories yet. Build from the Start tab with "Carousel and stories", or press "Make stories from my script".</p>`; return; }
  $("st-list").innerHTML = L.map((s, i) => `<div class="slide${i === stCur ? " on" : ""}" onclick="if(stCur!==${i}){stCur=${i};stPreview();stMark()}"><div class="top"><label style="display:flex;gap:6px;align-items:center;margin:0;text-transform:none;font-size:13px;color:#333;flex:none"><input type="checkbox" style="width:auto" ${s.off ? "" : "checked"} onchange="stSet(${i},'off',!this.checked)"> <b>${i + 1}</b></label><select onchange="stSet(${i},'type',this.value,1)">${Object.keys(STF).map(t => `<option value="${t}" ${t === s.type ? "selected" : ""}>${STN[t]}</option>`).join("")}</select><button class="s" onclick="stMv(${i},-1)">↑</button><button class="s" onclick="stMv(${i},1)">↓</button><button class="s" onclick="stDel(${i})">Delete</button></div>${STF[s.type].map(f => `<label>${f === "options" ? "Poll options (a hint for you, shown in the box)" : f}</label><input type="text" value="${CS.esc(s[f] || "")}" oninput="stSet(${i},'${f}',this.value)">`).join("")}${s.type === "ask" ? `<label style="display:flex;gap:6px;align-items:center;text-transform:none;font-size:13px;color:#333"><input type="checkbox" style="width:auto" ${s.sticker === "link" ? "checked" : ""} onchange="stSet(${i},'sticker',this.checked?'link':'',1)"> Leave a box for a link sticker</label>` : ""}<label>Picture</label><select onchange="stSet(${i},'image',this.value,1)"><option value="">No picture</option>${PICS().map(a => `<option value="${CS.esc(a.file)}" ${a.file === s.image ? "selected" : ""}>${CS.esc(a.name)}</option>`).join("")}</select></div>`).join("") + `<p class="note">Untick a story to leave it out of the export.</p>`;
}
function stMark() { document.querySelectorAll("#st-list .slide").forEach((e, k) => e.classList.toggle("on", k === stCur)); document.querySelectorAll(".sth").forEach((e, k) => e.classList.toggle("on", k === stCur)); }
let stT = 0; function stSet(i, f, v, re) { if (Date.now() - stT > 1500) stSnap(); stT = Date.now(); const s = S.stories[i]; if (v === "" || v == null) delete s[f]; else s[f] = v; if (f === "off" && !v) delete s.off; stCur = i; if (re) stList(); stPreview(); changed(); }
function stMv(i, d) { const j = i + d, L = S.stories || []; if (j < 0 || j >= L.length) return; stSnap(); [L[i], L[j]] = [L[j], L[i]]; stCur = j; stRender(); changed(); }
function stDel(i) { stSnap(); S.stories.splice(i, 1); stCur = Math.max(0, Math.min(stCur, S.stories.length - 1)); stRender(); changed(); }
function stNav(d) { const n = (S.stories || []).length; if (!n) return; stCur = (stCur + d + n) % n; stPreview(); stMark(); }
function stPage(i, extra) { return CS.renderStory(S.stories[i], stCtx(i, extra)); }
function stPreview() {
  const L = S.stories || []; $("st-marks").checked = S.brand.storyMarks !== false;
  if (!L.length) { $("st-big").innerHTML = ""; $("st-strip").innerHTML = ""; $("st-pg").textContent = ""; $("st-checks").innerHTML = ""; return; }
  stCur = Math.max(0, Math.min(stCur, L.length - 1));
  if (!stEditing) { $("st-big").innerHTML = `<iframe id="stf" style="width:1080px;height:1920px;border:0;transform:scale(.3);transform-origin:0 0" srcdoc="${stPage(stCur, { guides: $("st-guides").checked }).replace(/"/g, "&quot;")}"></iframe>`; $("stf").onload = stWire; }
  $("st-pg").textContent = `${stCur + 1} of ${L.length}`;
  $("st-strip").innerHTML = L.map((s, i) => `<div class="sth${i === stCur ? " on" : ""}${s.off ? " off" : ""}" onclick="stCur=${i};stPreview();stMark()"><iframe srcdoc="${stPage(i).replace(/"/g, "&quot;")}"></iframe></div>`).join("");
  const C = CS.lintStories(L, S.brand); $("st-checks").innerHTML = `<h2>Checks</h2>` + (C.length ? C.map(x => `<div class="flag ${x.level === "tip" ? "tip" : ""}"><a onclick="stCur=${x.story - 1};stPreview();stMark()">Story ${x.story}</a>: ${CS.esc(x.msg)}</div>`).join("") : `<p class="note">All clear.</p>`);
}
function stWire() {
  const f = $("stf"); if (!f) return; const d = f.contentDocument; if (!d) return; const i = stCur;
  const st = d.createElement("style"); st.textContent = "[data-f]{cursor:text}[data-f]:hover{outline:5px dashed rgba(47,107,79,.55);outline-offset:8px}[data-f]:focus{outline:5px solid #2F6B4F;outline-offset:8px}"; d.head.appendChild(st);
  d.querySelectorAll("[data-f]").forEach(el => {
    el.contentEditable = "true";
    el.addEventListener("focus", () => { stEditing = true; stSnap(); });
    el.addEventListener("paste", e => { e.preventDefault(); d.execCommand("insertText", false, e.clipboardData.getData("text/plain")); });
    el.addEventListener("keydown", e => { if (e.key === "Escape") el.blur(); });
    el.addEventListener("input", () => { const s = S.stories[i]; if (!s) return; const k = el.dataset.f; s[k] = ["headline", "body", "kicker"].includes(k) ? htmlToMd(el).trim() : el.textContent.trim(); clearTimeout(tmr); $("saved").textContent = "saving…"; tmr = setTimeout(save, 600); });
    el.addEventListener("blur", () => setTimeout(() => { if (d.activeElement && d.activeElement.dataset && d.activeElement.dataset.f) return; stEditing = false; stRender(); }, 50));
  });
}
window.stLoaded = function () { stCur = 0; stHist = []; stRender(); };

// ---------- export ----------
function stFolder() { if (!stOnly) return folderName(); const t = S.stories.find(s => s.type === "teaser") || S.stories[0]; const d = new Date(), ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; const h = CS.plain(t.headline || "stories").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-$/, ""); const src = S.storySource || S.source; return `${ds}-${h}` + (src && src.title ? ` (from reel ${src.title.replace(/[^\w\- ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40)})` : ""); }
async function stExport(quiet) {
  const L = (S.stories || []).map((s, i) => [s, i]).filter(([s]) => !s.off); if (!L.length) { if (!quiet) toast("No stories to export"); return null; }
  const e = $("st-exp"); if (!quiet) { document.querySelector("[data-t=sto]").click(); e.style.display = "block"; e.innerHTML = "<h2>Exporting stories…</h2>"; }
  const fn = stFolder(), src = S.storySource || S.source || null;
  const r = await api("/api/export", { method: "POST", body: JSON.stringify({ kind: "stories", brand: S.slug, w: 1080, h: 1920, pages: L.map(([s, i]) => stPage(i)), save: true, folderName: fn, stories: L.map(([s]) => s), source: src }) });
  let vids = "";
  if (!r.error && S.brand.animation && S.brand.animation.enabled) { const v = await api("/api/video", { method: "POST", body: JSON.stringify({ kind: "stories", brand: S.slug, w: 1080, h: 1920, fps: 30, dur: S.brand.animation.dur || 4, pages: L.map(([s, i]) => stPage(i, { anim: { mode: "frame", cfg: S.brand.animation } })), save: true, folderName: fn }) }); vids = v.error ? `<p>Story videos failed: ${CS.esc(v.error)}</p>` : `<p>${v.files.length} story videos saved.</p>`; }
  const html = r.error ? `<p>Stories: ${CS.esc(r.error)}</p>` : `<h2>Stories saved${window.EXPORT_TO || ""}</h2><div class="strip">${r.files.map(f => `<a href="${f}" download><img src="${f}" width="110"></a>`).join("")}</div>${vids}<p class="note">Folder: ${CS.esc(r.saved || r.folder)}</p><p class="note">Add the link, poll or question sticker in Instagram over each dashed box.</p>`;
  if (!quiet) e.innerHTML = html; return { r, html };
}
// The header "Export" also exports the stories (into <folder>/stories/) when there are any.
const _doExportSt = doExport;
doExport = async function () { await _doExportSt(); if (!(S.stories || []).some(s => !s.off)) return; const was = stOnly; stOnly = false; const x = await stExport(true); stOnly = was; if (x) { const e = $("exp"); e.innerHTML += `<hr style="border:0;border-top:1px solid var(--line);margin:16px 0">${x.html}`; } };
stRender();
