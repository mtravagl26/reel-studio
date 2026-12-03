// Added by By Mel Ross (0.60.0). Unmess Posts: the Single post tab (one image: a hook and 3 to 5 points, a quote or a
// stat), "What to make" as any mix of carousel, single post and stories, and "Export HTML" for everything at once.
S.single = S.single || null;
let snHist = [], snEditing = false;
const SN_FIELDS = { points: ["kicker", "headline", "points"], quote: ["quote", "by"], stat: ["kicker", "stat", "label", "headline"] };
const SN_NAMES = { points: "Hook and points", quote: "Quote", stat: "Stat" };
const SN_LABEL = { kicker: "Small label (optional)", headline: "Headline", points: "Points (one per line, 3 to 5)", quote: "Quote", by: "Who said it", stat: "The number", label: "What it counts" };
function snSnap() { snHist.push(JSON.stringify(S.single)); if (snHist.length > 60) snHist.shift(); }
function snUndo() { if (!snHist.length) return toast("Nothing to undo"); S.single = JSON.parse(snHist.pop()); snRender(); changed(); }
function snCtx() { return { brand: S.brand, library: S.library, assetBase: assetBase(), look: S.brand.look }; }
function snPost() { const p = Object.assign({}, S.single); if (p.icon && window.CI) p.iconSvg = CI.svg(p.icon); return p; }
function snPage() { return CS.renderSingle(snPost(), snCtx()); }
function snDim() { return CS.SINGLE_SIZES[(S.single && S.single.size) || "4:5"] || CS.SINGLE_SIZES["4:5"]; }

// ---------- build ----------
function snMake() {
  const t = $("g-script").value.trim() || (S.slides || []).map(s => [s.headline, s.body].filter(Boolean).join(". ")).join("\n\n");
  if (!t) return toast("Paste a script on the Start tab first");
  snSnap(); const keep = S.single && { size: S.single.size, layout: S.single.layout };
  S.single = CD.singleLocal(t, gAnswers(), S.brand.name); if (keep && keep.size) S.single.size = keep.size;
  snRender(); changed(); toast("Made a single post from your script. Edit any line.");
}
const _gPromptSn = gPrompt;
gPrompt = function () { const p = _gPromptSn(); return makeSet().single ? CD.addSingle(p) : p; };
const _gBuildSn = gBuild;
gBuild = async function () {
  const before = window._lastBuildAt, mode = (document.querySelector("input[name=q-ai]:checked") || {}).value, A = gAnswers();
  await _gBuildSn();
  if (window._lastBuildAt === before || !makeSet().single) return;
  const ai = mode === "claude" ? CD.parseSingle(window._lastAI) : mode === "paste" ? CD.parseSingle($("g-answer").value) : null;
  snSnap(); S.single = ai || CD.singleLocal($("g-script").value, A, S.brand.name); snRender(); changed();
  const m = makeSet(); if (!m.carousel && !m.stories) document.querySelector("[data-t=one]").click();
};

// ---------- editor ----------
function snRender() { if (!S.brand) return; snFields(); snPreview(); }
function snFields() {
  const s = S.single, box = $("sn-fields"); if (!box) return;
  if (!s) { box.innerHTML = `<p class="note">No single post yet. Tick "Single post" on the Start tab before you build, or press "Make a single post from my script".</p>`; $("sn-checks").innerHTML = ""; return; }
  $("sn-layouts").querySelectorAll("button").forEach(b => b.classList.toggle("p", b.dataset.l === s.layout));
  $("sn-size").value = s.size || "4:5";
  box.innerHTML = SN_FIELDS[s.layout].map(f => `<label>${SN_LABEL[f]}</label>` + (f === "points" ? `<textarea id="sn-f-points" oninput="snSet('points',this.value.split('\\n'))">${CS.esc((s.points || []).join("\n"))}</textarea>` : f === "quote" ? `<textarea id="sn-f-quote" oninput="snSet('quote',this.value)">${CS.esc(s.quote || "")}</textarea>` : `<input type="text" id="sn-f-${f}" value="${CS.esc(s[f] || "")}" oninput="snSet('${f}',this.value)">`)).join("");
  snChecks();
}
function snChecks() {
  const L = CD.lintSingle(S.single, S.brand), e = $("sn-checks"); if (!e) return;
  e.innerHTML = "<h2>Checks</h2>" + (L.length ? L.map(x => `<div class="flag ${x.level === "tip" ? "tip" : ""}">${CS.esc(x.msg)}</div>`).join("") : `<p class="note">Nothing to fix. One idea, short enough to read at a glance.</p>`);
}
let snT = 0;
function snSet(f, v) { if (Date.now() - snT > 1500) snSnap(); snT = Date.now(); S.single[f] = v; snChecks(); snPreview(); changed(); }
function snLayout(l) {
  if (!S.single) S.single = CD.singleFinish({});
  snSnap(); const s = S.single; s.layout = l;
  if (l === "quote" && !s.quote) s.quote = CS.plain(s.headline || "") || "A line worth quoting";
  if (l === "quote" && !s.by) s.by = S.brand.name || "";
  if (l === "stat" && !s.stat) { const m = CS.plain([s.headline, ...(s.points || [])].join(" ")).match(/[$€£]?\d[\d,.]*\s?(%|k|m|min|hours?|days?|x)?/i); s.stat = m ? m[0].trim() : "3x"; s.label = s.label || "what this number counts"; }
  if (l === "points" && !(s.points || []).length) { const t = $("g-script").value.trim(), d = t ? CD.singleLocal(t, gAnswers(), S.brand.name) : null; s.points = d && d.points.length >= 3 ? d.points : ["First point", "Second point", "Third point"]; if (!s.headline && d) s.headline = d.headline; }
  snRender(); changed();
}
function snSize(v) { if (!S.single) return; snSnap(); S.single.size = v; snPreview(); changed(); }
function snPreview() {
  const big = $("sn-big"); if (!big) return;
  if (!S.single) { big.innerHTML = ""; return; }
  const [w, h] = snDim(), k = 432 / w; big.style.cssText = `width:432px;height:${Math.round(h * k)}px`;
  if (!snEditing) { big.innerHTML = `<iframe id="snf" style="width:${w}px;height:${h}px;border:0;transform:scale(${k});transform-origin:0 0" srcdoc="${snPage().replace(/"/g, "&quot;")}"></iframe>`; $("snf").onload = snWire; }
}
// Click a line on the preview to change it; Esc or click away to finish.
function snWire() {
  const d = $("snf") && $("snf").contentDocument; if (!d) return;
  d.querySelectorAll("[data-f]").forEach(el => {
    el.style.cursor = "text";
    el.addEventListener("click", () => { if (el.isContentEditable) return; snEditing = true; el.contentEditable = "true"; el.focus(); });
    el.addEventListener("keydown", e => { if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) { e.preventDefault(); el.blur(); } });
    el.addEventListener("blur", () => {
      el.contentEditable = "false"; snEditing = false; const f = el.dataset.f, v = htmlToMd(el).trim();
      snSnap(); if (/^point\d+$/.test(f)) { S.single.points[+f.slice(5)] = v; S.single.points = S.single.points.filter(Boolean); } else S.single[f] = v;
      snFields(); snPreview(); changed();
    });
  });
}
function stLoadedSn() { snRender(); }

// ---------- export ----------
async function snExport(quiet) {
  if (!S.single) return quiet ? null : toast("No single post yet");
  const [w, h] = snDim(); const fn = folderName();
  const r = await api("/api/export", { method: "POST", body: JSON.stringify({ kind: "single", brand: S.slug, w, h, pages: [snPage()], save: true, folderName: fn, single: S.single, source: S.source || null }) });
  const html = r.error ? `<p>Single post: ${CS.esc(r.error)}</p>` : `<h2>Single post saved${window.EXPORT_TO || ""}</h2><div class="strip">${r.files.map(f => `<a href="${f}" download><img src="${f}" width="160"></a>`).join("")}</div><p class="note">Folder: ${CS.esc(r.saved || r.folder)}</p>`;
  if (!quiet) { const e = $("sn-exp"); e.style.display = "block"; e.innerHTML = html; }
  return html;
}
const _doExportSn = doExport;
doExport = async function () { await _doExportSn(); if (S.single && makeSetSaved().single) { const h = await snExport(true); const e = $("exp"); if (h && e) { e.style.display = "block"; e.insertAdjacentHTML("beforeend", h); } } };
// The header export includes the single post when there is one (S.single is kept until you delete it).
function makeSetSaved() { return { single: !!S.single }; }
function snDelete() { if (!S.single) return; snSnap(); S.single = null; snRender(); changed(); }

// ---------- Export HTML: one file with everything, editable, with Save PNG per frame ----------
async function htmlFile() {
  const read = async u => { try { const b = await (await fetch(u)).blob(); return await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); } catch { return null; } };
  const frames = [], [dw, dh] = DIM();
  for (let i = 0; i < (S.slides || []).length; i++) frames.push({ group: "Carousel", label: `Slide ${i + 1}`, w: dw, h: dh, file: `slide-${String(i + 1).padStart(2, "0")}.png`, html: await CX.inlineAssets(page(i), read) });
  if (S.single) { const [w, h] = snDim(); frames.push({ group: "Single post", label: SN_NAMES[S.single.layout] || "Single post", w, h, file: "single-01.png", html: await CX.inlineAssets(snPage(), read) }); }
  (S.stories || []).forEach((s, i) => { if (!s.off) frames.push({ group: "Stories", label: `Story ${i + 1}`, w: 1080, h: 1920, file: `story-${String(i + 1).padStart(2, "0")}.png`, i }); });
  for (const f of frames) if (f.i != null) { f.html = await CX.inlineAssets(stPage(f.i), read); delete f.i; }
  const cover = (S.slides || [])[0], title = CS.plain((cover && (cover.headline || cover.text)) || (S.single && S.single.headline) || "Posts").slice(0, 80);
  return { title, html: CX.buildHtml({ title: `${title} · ${S.brand.name || ""}`, frames }) };
}
async function doExportHtml() {
  toast("Making the HTML file…");
  const f = await htmlFile(), r = await api("/api/export-html", { method: "POST", body: JSON.stringify({ brand: S.slug, folderName: folderName(), name: "posts.html", html: f.html }) });
  const e = $("exp"); e.style.display = "block";
  e.innerHTML = r.error ? `<p>${CS.esc(r.error)}</p>` : `<h2>HTML saved${window.EXPORT_TO || ""}</h2><p><a href="${r.url}" target="_blank">Open posts.html</a> · every line is editable there, with a Save PNG button under each frame. No pictures leave this computer; the file holds them.</p><p class="note">Folder: ${CS.esc(r.saved)}</p>`;
  document.querySelector("[data-t=car]").click();
}

// ---------- load, save ----------
const _loadBrandSn = loadBrand;
loadBrand = async function (s) { await _loadBrandSn(s); const d = await api("/api/brand?brand=" + encodeURIComponent(s)); S.single = d.single || null; snHist = []; snRender(); };
