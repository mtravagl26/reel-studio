// Unmess Posts additions: guided start, screenshot crop, inline editing, undo, picture swap, checks, export to a folder.
// Loaded after the original Carousel Studio script; redefines a few of its functions.

// ---------- undo ----------
let HIST = [], lastSnap = 0;
function snap(force) { const now = Date.now(); if (!force && now - lastSnap < 1500) { lastSnap = now; return; } lastSnap = now; HIST.push(JSON.stringify(S.slides)); if (HIST.length > 60) HIST.shift(); }
function undo() { if (!HIST.length) return toast("Nothing to undo"); S.slides = JSON.parse(HIST.pop()); lastSnap = 0; cur = Math.min(cur, S.slides.length - 1); renderSlides(); changed(); toast("Undone"); }
document.addEventListener("keydown", e => { if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) { const a = document.activeElement; if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA")) return; e.preventDefault(); undo(); } });

// ---------- slide list (editor on the left) ----------
let PICS = () => S.library.filter(a => a.kind === "pic" || a.kind === "shot" || a.kind === "photo");
function picSelect(i, s) {
  return `<label>Picture</label><div class="row"><select onchange="setPic(${i},this.value)"><option value="">No picture</option>${PICS().map(a => `<option value="${CS.esc(a.file)}" ${a.file === s.image ? "selected" : ""}>${CS.esc(a.name)}${a.shot ? " (screenshot)" : ""}</option>`).join("")}</select><button class="s" style="flex:none" onclick="uploadPicFor(${i})">Upload new</button></div>`;
}
renderSlides = function () {
  $("slides").innerHTML = S.slides.map((s, i) => `<div class="slide${i === cur ? " on" : ""}" id="se-${i}" onclick="if(cur!==${i}){cur=${i};preview();markCur()}"><div class="top"><b>${i + 1}</b><select onchange="setType(${i},this.value)">${Object.keys(TYPES).map(t => `<option ${t == s.type ? "selected" : ""}>${t}</option>`).join("")}</select><button class="s" onclick="mv(${i},-1)" title="Move up">↑</button><button class="s" onclick="mv(${i},1)" title="Move down">↓</button><button class="s" onclick="dup(${i})">Copy</button><button class="s" onclick="del(${i})">Delete</button></div>${TYPES[s.type].map(f => f == "items" ? `<label>Checklist items (one per line)</label><textarea oninput="setF(${i},'items',this.value.split('\\n'))">${(s.items || []).join("\n")}</textarea>` : `<label>${f}</label>${["body", "text"].includes(f) ? `<textarea oninput="setF(${i},'${f}',this.value)">${CS.esc(s[f] || "")}</textarea>` : `<input type="text" value="${CS.esc(s[f] || "")}" oninput="setF(${i},'${f}',this.value)">`}`).join("")}${["cover", "point", "screen", "cta"].includes(s.type) ? picSelect(i, s) : ""}</div>`).join("") + `<p class="note">Use *asterisks* for an italic accent word and **double asterisks** for a bold word.</p>`;
};
function markCur() { document.querySelectorAll(".slide").forEach((e, k) => e.classList.toggle("on", k === cur)); document.querySelectorAll(".th").forEach((e, k) => e.classList.toggle("on", k === cur)); }
setF = function (i, f, v) { snap(); S.slides[i][f] = v; cur = i; changed(); };
setType = function (i, t) { snap(true); S.slides[i].type = t; renderSlides(); cur = i; changed(); };
addSlide = function () { snap(true); S.slides.splice(cur + 1, 0, { type: $("addType").value, headline: "New headline", body: "", sub: "", items: ["One", "Two"], text: "A line worth quoting", by: S.brand.name, button: "One ask" }); cur = cur + 1; renderSlides(); changed(); };
del = function (i) { if (S.slides.length > 1) { snap(true); S.slides.splice(i, 1); cur = Math.min(cur, S.slides.length - 1); renderSlides(); changed(); } };
mv = function (i, d) { const j = i + d; if (j < 0 || j >= S.slides.length) return; snap(true); [S.slides[i], S.slides[j]] = [S.slides[j], S.slides[i]]; cur = j; renderSlides(); changed(); };
function dup(i) { snap(true); S.slides.splice(i + 1, 0, JSON.parse(JSON.stringify(S.slides[i]))); cur = i + 1; renderSlides(); changed(); }
function setPic(i, f) { snap(true); if (f) S.slides[i].image = f; else delete S.slides[i].image; cur = i; renderSlides(); changed(); }
function uploadPicFor(i) { const el = $("file"); el.value = ""; el.onchange = async () => { const f = el.files[0]; if (!f) return; const a = await addPicture(f, null); setPic(i, a.file); }; el.click(); }

// ---------- preview with inline editing + checks ----------
let editing = false;
preview = function () {
  cur = Math.max(0, Math.min(cur, S.slides.length - 1)); const [dw, dh] = DIM(); const bs = 432 / dw, ts = 216 / dw;
  if (!editing) { $("big").style.cssText = `width:432px;height:${Math.round(dh * bs)}px`; $("big").innerHTML = `<iframe id="bigf" style="width:${dw}px;height:${dh}px;transform:scale(${bs})" srcdoc="${page(cur).replace(/"/g, "&quot;")}"></iframe>`; $("bigf").onload = wireEdit; }
  $("pg").textContent = `${cur + 1} of ${S.slides.length}`;
  $("strip").innerHTML = S.slides.map((s, i) => `<div class="th${i === cur ? " on" : ""}" style="width:216px;height:${Math.round(dh * ts)}px" onclick="cur=${i};preview();markCur();document.getElementById('se-${i}')&&document.getElementById('se-${i}').scrollIntoView({block:'nearest'})"><iframe style="width:${dw}px;height:${dh}px;transform:scale(${ts})" srcdoc="${page(i).replace(/"/g, "&quot;")}"></iframe></div>`).join("");
  showChecks();
};
function htmlToMd(el) {
  let o = ""; el.childNodes.forEach(n => { if (n.nodeType === 3) o += n.textContent; else if (n.nodeType === 1) { const t = n.tagName; if (t === "BR") o += "\n"; else if (t === "I" || t === "EM") o += "*" + htmlToMd(n) + "*"; else if (t === "B" || t === "STRONG") o += "**" + htmlToMd(n) + "**"; else if (t === "DIV" || t === "P") o += (o ? "\n" : "") + htmlToMd(n); else o += htmlToMd(n); } });
  return o.replace(/ /g, " ");
}
function wireEdit() {
  const f = $("bigf"); if (!f) return; const d = f.contentDocument; if (!d) return;
  const st = d.createElement("style"); st.textContent = "[data-f]{cursor:text}[data-f]:hover{outline:4px dashed rgba(47,107,79,.55);outline-offset:6px}[data-f]:focus{outline:4px solid #2F6B4F;outline-offset:6px}"; d.head.appendChild(st);
  const i = cur;
  d.querySelectorAll("[data-f]").forEach(el => {
    el.contentEditable = "true"; el.spellcheck = true;
    el.addEventListener("focus", () => { editing = true; snap(true); });
    el.addEventListener("paste", e => { e.preventDefault(); d.execCommand("insertText", false, e.clipboardData.getData("text/plain")); });
    el.addEventListener("keydown", e => { if (e.key === "Escape") el.blur(); if ((e.metaKey || e.ctrlKey) && e.key === "z") { e.preventDefault(); el.blur(); undo(); } });
    el.addEventListener("input", () => { const k = el.dataset.f, s = S.slides[i]; if (!s) return; if (k === "items") { s.items = s.items || []; s.items[+el.dataset.k] = htmlToMd(el).trim(); } else s[k] = ["headline", "body", "sub", "text", "button"].includes(k) ? htmlToMd(el).trim() : el.textContent.trim(); clearTimeout(tmr); $("saved").textContent = "saving…"; tmr = setTimeout(save, 600); });
    el.addEventListener("blur", () => setTimeout(() => { if (d.activeElement && d.activeElement.dataset && d.activeElement.dataset.f) return; editing = false; renderSlides(); preview(); }, 50));
  });
}
function showChecks() {
  const L = CS.lint(S.slides, S.brand);
  $("checks").innerHTML = `<h2>Checks ${L.length ? `<span class="pill">${L.length}</span>` : ""}</h2>` + (L.length ? L.map(x => `<div class="flag ${x.level === "tip" ? "tip" : ""}"><a onclick="cur=${x.slide - 1};preview();markCur()">Slide ${x.slide}</a>: ${CS.esc(x.msg)}</div>`).join("") : `<p class="note">All clear: one hook, one ask, no long slides, no never-use words, numbers as digits.</p>`) + `<p class="note" id="overNote"></p>`;
}

// ---------- pictures: screenshot detection + crop ----------
function loadImg(src) { return new Promise((r, j) => { const im = new Image(); im.onload = () => r(im); im.onerror = j; im.src = src; }); }
async function analyse(file) {
  const url = URL.createObjectURL(file), im = await loadImg(url), w = im.naturalWidth, h = im.naturalHeight;
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.drawImage(im, 0, 0); const D = x.getImageData(0, 0, w, h).data;
  const px = (X, Y) => { const k = (Y * w + X) * 4; return [D[k], D[k + 1], D[k + 2]]; };
  const near = (a, b, t = 14) => Math.abs(a[0] - b[0]) <= t && Math.abs(a[1] - b[1]) <= t && Math.abs(a[2] - b[2]) <= t;
  const phone = h / w >= 1.85 && w >= 600 && w <= 1600;
  let top = 0, bot = h, left = 0, right = w;
  if (phone) { top = Math.round(w * 0.135); bot = h - Math.round(h * 0.035); }
  const step = Math.max(1, Math.floor(Math.min(w, h) / 400));
  const rowFlat = (Y, c0) => { let ok = 0, n = 0; for (let X = left; X < right; X += step) { n++; if (near(px(X, Y), c0)) ok++; } return ok / n >= 0.985; };
  const colFlat = (X, c0) => { let ok = 0, n = 0; for (let Y = top; Y < bot; Y += step) { n++; if (near(px(X, Y), c0)) ok++; } return ok / n >= 0.985; };
  const c0 = px(Math.min(w - 1, left + 2), Math.min(h - 1, top + 2)), t0 = top, b0 = bot;
  while (top < bot - h * 0.3 && rowFlat(top, c0)) top++;
  const cb = px(left + 2, bot - 3); while (bot > top + h * 0.3 && rowFlat(bot - 1, cb)) bot--;
  const cl = px(left + 1, Math.round((top + bot) / 2)); while (left < right - w * 0.3 && colFlat(left, cl)) left++;
  const cr = px(right - 2, Math.round((top + bot) / 2)); while (right > left + w * 0.3 && colFlat(right - 1, cr)) right--;
  const trimmed = (top - t0) + (b0 - bot) + left + (w - right), border = trimmed > Math.min(w, h) * 0.04;
  const named = /screen ?shot|screenshot|^img_\d+\.png$|^simulator/i.test(file.name);
  return { im, url, w, h, crop: [left, top, right - left, bot - top], phone, shot: phone || border || named, why: phone ? "phone screenshot" : border ? "flat borders" : named ? "file name" : "" };
}
function frameShot(a) {
  const [sx, sy, sw, sh] = a.crop, sc = Math.min(1, 1600 / sw), W = Math.round(sw * sc), H = Math.round(sh * sc);
  const pad = Math.round(Math.max(W, H) * 0.045), r = Math.round(Math.min(W, H) * 0.045);
  const c = document.createElement("canvas"); c.width = W + pad * 2; c.height = H + pad * 2; const x = c.getContext("2d");
  const rr = () => { x.beginPath(); x.moveTo(pad + r, pad); x.arcTo(pad + W, pad, pad + W, pad + H, r); x.arcTo(pad + W, pad + H, pad, pad + H, r); x.arcTo(pad, pad + H, pad, pad, r); x.arcTo(pad, pad, pad + W, pad, r); x.closePath(); };
  x.save(); x.shadowColor = "rgba(30,36,30,.28)"; x.shadowBlur = pad * 0.7; x.shadowOffsetY = pad * 0.25; rr(); x.fillStyle = "#fff"; x.fill(); x.restore();
  x.save(); rr(); x.clip(); x.drawImage(a.im, sx, sy, sw, sh, pad, pad, W, H); x.restore();
  x.save(); rr(); x.lineWidth = Math.max(2, W / 500); x.strokeStyle = "rgba(0,0,0,.10)"; x.stroke(); x.restore();
  return new Promise(res => c.toBlob(res, "image/png"));
}
async function addPicture(file, forceShot) {
  const a = await analyse(file), shot = forceShot == null ? a.shot : forceShot;
  const blob = shot ? await frameShot(a) : file, kind = shot ? "shot" : "pic";
  const name = Date.now() % 100000 + "-" + file.name.replace(/\.[^.]+$/, "").replace(/[^\w\-]/g, "_") + (shot ? ".png" : (file.name.match(/\.[^.]+$/) || [".jpg"])[0]);
  const r = await api(`/api/asset?brand=${S.slug}&kind=${kind}&name=${encodeURIComponent(name)}`, { method: "POST", body: blob });
  const item = { file: r.file, kind, name: file.name.replace(/\.[^.]+$/, ""), shot, w: a.w, h: a.h, why: a.why };
  S.library.push(item); renderLib(); changed(); item._src = file; return item;
}

// ---------- guided start ----------
const G = { pics: [] };
function gStep(n) { [1, 2].forEach(k => $("g" + k).style.display = k === n ? "" : "none"); ["st1", "st2", "st3"].forEach((id, k) => $(id).classList.toggle("on", k + 1 === n)); }
$("g-script").addEventListener("input", () => { const n = CS.words($("g-script").value); $("g-wc").textContent = n ? `${n} words` : ""; });
function gPick() { const el = $("file"); el.value = ""; el.onchange = () => gAdd(el.files); el.click(); }
async function gAdd(files) { for (const f of files) { if (!/^image\//.test(f.type)) continue; toast("Adding " + f.name); const it = await addPicture(f, null); G.pics.push({ item: it, place: "auto" }); } gPics(); }
function gPics() {
  $("g-pics").innerHTML = G.pics.map((p, k) => `<div class="pic"><button class="x s" onclick="G.pics.splice(${k},1);gPics()">×</button><img src="${assetBase()}/assets/${p.item.file}?v=${Date.now() % 1e5}"><div>${CS.esc(p.item.name)}</div><label><input type="checkbox" ${p.item.shot ? "checked" : ""} onchange="gReshot(${k},this.checked)"> Screenshot (trim and frame)</label>${p.item.why ? `<div class="note">Detected: ${p.item.why}</div>` : ""}</div>`).join("");
}
async function gReshot(k, on) { const p = G.pics[k]; if (!p.item._src) return; toast(on ? "Cropping…" : "Using the original"); const it = await addPicture(p.item._src, on); G.pics[k].item = it; gPics(); }
const gd = $("g-drop"); ["dragover", "dragenter"].forEach(e => gd.addEventListener(e, ev => { ev.preventDefault(); gd.classList.add("over"); })); ["dragleave", "drop"].forEach(e => gd.addEventListener(e, ev => { ev.preventDefault(); gd.classList.remove("over"); })); gd.addEventListener("drop", ev => gAdd(ev.dataTransfer.files));

function paras(t) { return String(t).replace(/\r/g, "").split(/\n\s*\n|\n(?=\s*(?:\d+[.)]|[-•*])\s)/).map(x => x.replace(/^\s*(?:\d+[.)]|[-•*])\s+/, "").replace(/\s*\n\s*/g, " ").trim()).filter(Boolean); }
function gSuggest(nPoints) {
  const shots = G.pics.filter(p => p.item.shot), photos = G.pics.filter(p => !p.item.shot); const sug = new Map();
  shots.forEach((p, k) => sug.set(p, nPoints ? "point" + (Math.min(nPoints, Math.round((k + 1) * nPoints / (shots.length + 1)) || 1)) : "extra"));
  photos.forEach((p, k) => sug.set(p, k === 0 ? "cover" : k === 1 ? "ask" : nPoints ? "point" + Math.min(nPoints, k - 1) : "none"));
  return sug;
}
async function gCheck() {
  const t = $("g-script").value.trim(); if (!t) return toast("Paste your script first");
  const L = CS.lintScript(t, S.brand);
  $("g-flags").innerHTML = L.length ? L.map(x => `<div class="flag ${x.level === "tip" ? "tip" : ""}">${CS.esc(x.msg)}</div>`).join("") : `<p class="note">Nothing to flag. Nice script.</p>`;
  const nP = Math.max(1, paras(t).length - 2), sug = gSuggest(nP);
  const opts = p => [["auto", `Suggested: ${label(sug.get(p))}`], ["cover", "Cover"], ...Array.from({ length: nP }, (_, k) => ["point" + (k + 1), `With point ${k + 1}`]), ["extra", "Its own slide"], ["ask", "Last slide (the ask)"], ["none", "Don't use"]];
  $("q-pics").innerHTML = G.pics.length ? G.pics.map((p, k) => `<div class="row" style="margin:6px 0"><img src="${assetBase()}/assets/${p.item.file}" style="flex:none;width:44px;height:44px;object-fit:cover;border-radius:6px"><span style="flex:1">${CS.esc(p.item.name)}${p.item.shot ? " · screenshot" : ""}</span><select style="flex:1.3" onchange="G.pics[${k}].place=this.value">${opts(p).map(([v, l]) => `<option value="${v}" ${p.place === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>`).join("") : "No pictures added. That's fine.";
  $("q-look").value = S.brand.look || "paper"; $("q-size").value = S.brand.size || "4:5";
  const ai = await api("/api/ai"), ok = ai.claude && ai.signedIn !== false; $("g-aifail").style.display = "none"; $("q-ai-fallbacks").style.display = ok ? "none" : ""; $("q-ai-claude").disabled = !ok; $("q-ai-note").textContent = ok ? "(uses your Claude sign-in, about 30 to 90 seconds)" : "";
  document.querySelector(`input[name=q-ai][value=${ok ? "claude" : "local"}]`).checked = true; gAiMode(); gGoal(); gStep(2); if (!ok) aiFail(ai.note || "Claude can't run on this computer right now.", true);
}
// Claude drafting is the default. When it can't run, say why in one line and offer the two other routes.
function aiFail(msg, quiet) {
  const b = $("g-aifail"); b.style.display = ""; $("q-ai-fallbacks").style.display = "";
  b.innerHTML = `<p style="margin:0 0 8px"><b>${CS.esc(msg)}</b></p><button class="p" onclick="aiFallback('local')">Continue without AI</button> <button onclick="aiFallback('paste')">Copy a prompt for another AI</button>`;
  if (!quiet) b.scrollIntoView({ block: "nearest" });
}
function aiFallback(m) { document.querySelector(`input[name=q-ai][value=${m}]`).checked = true; gAiMode(); $("g-aifail").style.display = "none"; if (m === "local") gBuild(); }
function label(v) { return !v ? "Don't use" : v === "cover" ? "Cover" : v === "ask" ? "Last slide" : v === "extra" ? "Its own slide" : v === "none" ? "Don't use" : "With point " + v.slice(5); }
function gGoal() { const g = $("q-goal").value; $("q-kw").style.display = g === "comments" ? "" : "none"; $("q-askw").style.display = g === "comments" ? "none" : ""; $("q-ask").placeholder = { saves: "Save this for your next content day", link: "Get the checklist at " + (S.brand.handle || "yourwebsite.com"), calls: "Book a free call at " + (S.brand.handle || "yourwebsite.com") }[g] || ""; }
$("q-goal").onchange = gGoal;
document.querySelectorAll("input[name=q-ai]").forEach(r => r.onchange = gAiMode);
function gAiMode() { const m = document.querySelector("input[name=q-ai]:checked").value; $("g-paste").style.display = m === "paste" ? "" : "none"; if (m === "paste") $("g-prompt").textContent = gPrompt(); }
function gAnswers() { return { goal: $("q-goal").value, keyword: $("q-keyword").value.trim().toUpperCase(), get: $("q-get").value.trim(), ask: $("q-ask").value.trim() || $("q-ask").placeholder, len: $("q-len").value }; }
// Drafting lives in draft.js (CD), shared with the command line (0.59.0).
function askSlide(A) { return CD.askSlide(A); }
function gPrompt() {
  const pics = G.pics.filter(p => p.place !== "none").map((p, k) => `PIC${k + 1}: "${p.item.name}" (${p.item.shot ? "screenshot" : "photo"})`).join("\n");
  return CD.carouselPrompt(S.brand, gAnswers(), $("g-script").value, pics);
}
function localSlides(t, A) { return CD.localSlides(t, A); }
function parseSlides(txt) { return CD.parseSlides(txt); }
function enforceAsk(sl, A) { return CD.enforceAsk(sl, A); }
function placePics(sl) {
  const pts = sl.map((s, i) => [s, i]).filter(([s]) => s.type === "point" || s.type === "screen"), sug = gSuggest(pts.length);
  const used = G.pics.filter(p => p.place !== "none");
  sl.forEach(s => { const m = /^PIC(\d+)$/.exec(s.image || ""); if (m) { const p = used[+m[1] - 1]; if (p && p.place === "auto") { s.image = p.item.file; p._placed = true; } else delete s.image; } else if (s.image && !S.library.some(a => a.file === s.image)) delete s.image; });
  used.forEach(p => {
    if (p._placed) { delete p._placed; return; }
    const pl = p.place === "auto" ? sug.get(p) : p.place;
    if (!pl || pl === "none") return;
    let target = null;
    if (pl === "cover") target = sl[0]; else if (pl === "ask") target = sl[sl.length - 1]; else if (pl.startsWith("point")) { const e = pts[+pl.slice(5) - 1]; target = e && e[0]; }
    if (target && !target.image) target.image = p.item.file;
    else sl.splice(sl.length - 1, 0, { type: "screen", headline: p.item.name.replace(/[-_]/g, " "), title: "", image: p.item.file });
  });
  return sl;
}
async function gBuild() {
  const t = $("g-script").value.trim(), A = gAnswers(), mode = document.querySelector("input[name=q-ai]:checked").value;
  if (A.goal === "comments" && !A.keyword) return toast("Add the word they comment");
  const btn = $("g-build"); let sl;
  try {
    if (mode === "claude") { btn.disabled = true; btn.textContent = "Claude is drafting…"; const r = await api("/api/ai", { method: "POST", body: JSON.stringify({ prompt: gPrompt() }) }); btn.disabled = false; btn.textContent = "Build my slides"; if (r.error) { aiFail(r.error); return; } $("g-aifail").style.display = "none"; sl = parseSlides(r.text); }
    else if (mode === "paste") { if (!$("g-answer").value.trim()) return toast("Paste the AI's answer first"); sl = parseSlides($("g-answer").value); }
    else sl = localSlides(t, A);
  } catch (e) { btn.disabled = false; btn.textContent = "Build my slides"; toast(String(e.message || e).slice(0, 160)); return; }
  sl = placePics(enforceAsk(sl, A));
  await fetch("/api/slides-backup?brand=" + S.slug, { method: "POST" });
  window._lastBuildAt = Date.now(); snap(true); S.slides = sl; S.brand.look = $("q-look").value; S.brand.size = $("q-size").value; fillBrand(); cur = 0; renderSlides(); changed();
  document.querySelector("[data-t=car]").click(); toast(`Built ${sl.length} slides. Check the list under the preview.`);
}

// ---------- library drop: screenshots also get the crop when added as Photo ----------
const _upload = upload;
upload = async function (files, kind, field) { if (kind === "photo") { for (const f of files) await addPicture(f, null); toast("Added"); return; } return _upload(files, kind, field); };
(function () { const k = $("kind"); if (k && !k.querySelector("option[value=pic]")) { k.querySelector("option[value=photo]").textContent = "Picture for a slide (screenshots get cropped)"; } })();

// ---------- export to the exports folder ----------
function folderName() { const d = new Date(), ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; const h = CS.plain((S.slides[0] || {}).headline || "carousel").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-$/, ""); return `${ds}-${h || "carousel"}`; }
doExport = async function () {
  const e = $("exp"); document.querySelector("[data-t=car]").click(); e.style.display = "block"; e.innerHTML = "<h2>Exporting…</h2><p class='note'>Slides, then a PDF for LinkedIn" + (S.brand.animation && S.brand.animation.enabled ? ", then videos (about 8 seconds a slide)" : "") + ".</p>";
  const fn = folderName(), [w, h] = DIM();
  const r = await api("/api/export", { method: "POST", body: JSON.stringify({ brand: S.slug, w, h, pages: S.slides.map((s, i) => page(i)), save: true, pdf: true, folderName: fn, slides: S.slides }) });
  if (r.error) { e.innerHTML = r.error; return; }
  let vids = "";
  if (S.brand.animation && S.brand.animation.enabled) { e.innerHTML += "<p class='note'>Rendering videos…</p>"; const v = await api("/api/video", { method: "POST", body: JSON.stringify({ brand: S.slug, w, h, fps: 30, dur: S.brand.animation.dur || 4, pages: S.slides.map((s, i) => pageAnim(i, "frame")), save: true, folderName: fn }) }); vids = v.error ? `<p>Videos failed: ${CS.esc(v.error)}</p>` : `<p>${v.files.length} videos: ${v.files.map((f, i) => `<a href="${f}" download>Slide ${i + 1}.mp4</a>`).join(" · ")}</p>`; }
  window._lastSaved = r.saved;
  e.innerHTML = `<h2>Saved${window.EXPORT_TO || ""}</h2><div class='strip'>${r.files.map(f => `<a href="${f}" download><img src="${f}" width="150"></a>`).join("")}</div>${r.pdf ? `<p><a href="${r.pdf}" target="_blank">PDF for LinkedIn</a></p>` : ""}${vids}<p class="note">Folder: ${CS.esc(r.saved || r.folder)}</p><button class="s" onclick="api('/api/reveal',{method:'POST',body:JSON.stringify({path:window._lastSaved})})">Open the folder</button>`;
};
doVideo = async function () { S.brand.animation.enabled = true; $("an-on").checked = true; $("vexp").textContent = "Rendering videos, this takes a minute…"; const [dw, dh] = DIM(); const r = await api("/api/video", { method: "POST", body: JSON.stringify({ brand: S.slug, w: dw, h: dh, fps: 30, dur: S.brand.animation.dur || 4, pages: S.slides.map((s, i) => pageAnim(i, "frame")), save: true, folderName: folderName() }) }); $("vexp").innerHTML = r.error ? r.error : r.files.map((f, i) => `<a href="${f}" download>Slide ${i + 1}.mp4</a>`).join(" · ") + `<div class="note">Saved in: ${CS.esc(r.saved || r.folder)}</div>`; };

// start on the guided tab unless a hash says otherwise
renderSlides();
