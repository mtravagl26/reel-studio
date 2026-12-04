// Added by By Mel Ross (0.60.0). Unmess Posts: the brand kit checklist and first-run setup (one question at a time,
// only for what's missing, every step skippable), "Needs a graphic" cards after drafting, and the opt-in library
// (nothing is saved unless its star is on; recently used pictures are listed without keeping copies).
S.recent = S.recent || []; S.kit = S.kit || [];
const KINDS = { sticker: "Sticker", icon: "Icon", graphic: "Brand graphic", logo: "Logo", me: "Photo of you", photo: "Photo", pic: "Picture", shot: "Screenshot", cutout: "Cutout" };
const SAVE_DEFAULT = k => ["sticker", "icon", "graphic", "logo", "cutout", "me"].includes(k);
const isSaved = a => a.saved !== false;
const DAY = 864e5;

// ---------- pictures: saved or not ----------
PICS = function () { const seen = new Set(); return [...S.library, ...S.recent].filter(a => (a.kind === "pic" || a.kind === "shot" || a.kind === "photo" || a.kind === "me") && !seen.has(a.file) && seen.add(a.file)); };
const _addPictureBK = addPicture;
addPicture = async function (file, forceShot) { const it = await _addPictureBK(file, forceShot); it.saved = false; it.at = new Date().toISOString(); renderLib(); return it; };
const _uploadBK = upload;
upload = async function (files, kind, field) {
  const before = S.library.length; await _uploadBK(files, kind, field);
  S.library.slice(before).forEach(a => { a.saved = SAVE_DEFAULT(a.kind); a.savedAt = new Date().toISOString(); a.tags = a.tags || [a.kind]; });
  renderLib(); changed();
};
// Reel stills and pictures for one post start unsaved; cutouts start saved.
const _changedBK = changed;
changed = function () { S.library.forEach(a => { if (a.saved === undefined && a.fromReel !== undefined) a.saved = false; if (a.saved === undefined && /^reel\//.test(a.file)) a.saved = false; }); _changedBK(); };

// ---------- library tab ----------
let libQ = "", libView = "all", libSel = new Set();
renderLib = function () {
  // 0.61.3: #libGrid is a plain box; the toolbar, the note and each .lib grid inside it lay out on their own rows
  // (it used to be a .lib grid itself, so the search box and the "Nothing saved yet" note were squeezed into 130 px cells)
  const g = $("libGrid"); if (!g) return;
  const used = new Set(usedFiles()), now = Date.now();
  let L = S.library.filter(isSaved);
  if (libQ) { const q = libQ.toLowerCase(); L = L.filter(a => [a.name, a.kind, ...(a.tags || [])].join(" ").toLowerCase().includes(q)); }
  if (libView === "fav") L = L.filter(a => a.fav);
  if (libView === "old") L = L.filter(a => now - Date.parse(a.lastUsed || a.savedAt || 0) > 90 * DAY);
  const card = (a, i) => `<div class="item${libSel.has(a.file) ? " sel" : ""}"><label class="pickbox"><input type="checkbox" ${libSel.has(a.file) ? "checked" : ""} onchange="libPick('${CS.esc(a.file)}',this.checked)"></label><button class="x s" title="Delete" onclick="libDelete(['${CS.esc(a.file)}'])">×</button>
    <img src="${assetBase()}/assets/${a.file}" loading="lazy"><input type="text" value="${CS.esc(a.name)}" style="margin-top:6px;padding:4px 6px;font-size:12px" oninput="libSet('${CS.esc(a.file)}','name',this.value)">
    <input type="text" placeholder="tags, comma separated" value="${CS.esc((a.tags || []).join(", "))}" style="margin-top:4px;padding:4px 6px;font-size:12px" oninput="libSet('${CS.esc(a.file)}','tags',this.value.split(',').map(x=>x.trim()).filter(Boolean))">
    <div class="libbar"><button class="s star on" title="Saved to library (tap to unsave)" onclick="libStar('${CS.esc(a.file)}',false)">★</button><button class="s ${a.fav ? "on" : ""}" title="Favorite" onclick="libSet('${CS.esc(a.file)}','fav',${!a.fav})">♥</button><small>${KINDS[a.kind] || a.kind}</small></div>
    <small class="used">${(a.usedIn || []).length ? "Used in: " + CS.esc([...new Set(a.usedIn.map(u => CS.plain(u.post || "").slice(0, 28)))].slice(-3).join(" · ")) : used.has(a.file) ? "Used in this post" : "Not used yet"}</small></div>`;
  const recent = [...S.library.filter(a => !isSaved(a)), ...S.recent.filter(r => !S.library.some(a => a.file === r.file))].slice(0, 20);
  g.innerHTML = `<div class="row libtools"><input type="search" id="libq" placeholder="Search names, tags, kinds" value="${CS.esc(libQ)}" oninput="libQ=this.value;renderLib();setTimeout(()=>{const e=$('libq');e&&e.focus();e&&e.setSelectionRange(99,99)},0)">
     <select onchange="libView=this.value;renderLib()"><option value="all" ${libView === "all" ? "selected" : ""}>All saved</option><option value="fav" ${libView === "fav" ? "selected" : ""}>Favorites</option><option value="old" ${libView === "old" ? "selected" : ""}>Not used in 90 days</option></select>
     <button class="s" onclick="libDelete([...libSel])" ${libSel.size ? "" : "disabled"}>Delete selected (${libSel.size})</button></div>
    ${libView === "old" ? `<p class="note">Saved pictures you haven't used in 90 days. Tick the ones to clear out, then Delete selected.</p>` : ""}
    <div class="lib">${L.map(card).join("") || `<p class="note">${libView === "all" && !libQ ? "Nothing saved yet. Icons, stickers, logos, brand graphics and cutouts are saved when you add them; tap ☆ on any other picture to keep it." : "Nothing matches."}</p>`}</div>
    <h2 style="margin-top:22px">Recently used <small class="note">(not saved: kept for this post only, tap Save to keep one)</small></h2>
    <div class="lib">${recent.map(a => `<div class="item"><img src="${assetBase()}/assets/${a.file}" loading="lazy"><small>${CS.esc(a.name || a.file)}</small><div class="libbar"><button class="s star" title="Save to library" onclick="libStar('${CS.esc(a.file)}',true)">☆ Save</button><small>${KINDS[a.kind] || a.kind || ""}</small></div></div>`).join("") || `<p class="note">Nothing yet.</p>`}</div>
    <div id="assetsFolder" style="margin-top:22px"></div>`;
  libAssetsFolder();
};
function libFind(f) { return S.library.find(a => a.file === f) || S.recent.find(a => a.file === f); }
function libSet(f, k, v) { const a = libFind(f); if (!a) return; a[k] = v; if (k === "fav") renderLib(); changed(); }
function libPick(f, on) { on ? libSel.add(f) : libSel.delete(f); renderLib(); }
function libStar(f, on) {
  let a = S.library.find(x => x.file === f);
  if (!a && on) { const r = S.recent.find(x => x.file === f); if (!r) return; a = Object.assign({}, r); S.library.push(a); S.recent = S.recent.filter(x => x.file !== f); }
  if (!a) return; a.saved = on; if (on) { a.savedAt = new Date().toISOString(); a.tags = a.tags && a.tags.length ? a.tags : [a.kind]; }
  if (!on) { S.library = S.library.filter(x => x !== a); S.recent.unshift({ file: a.file, kind: a.kind, name: a.name, at: new Date().toISOString() }); }
  renderLib(); changed(); toast(on ? "Saved to your library" : "Taken out of the library (still in this post)");
}
async function libDelete(files) {
  if (!files.length) return; const inUse = files.filter(f => usedFiles().includes(f));
  if (!confirm(`Delete ${files.length} picture${files.length > 1 ? "s" : ""} from the library?${inUse.length ? ` ${inUse.length} ${inUse.length > 1 ? "are" : "is"} used in this post and will stay in it.` : ""}`)) return;
  for (const f of files) { if (!inUse.includes(f)) await fetch("/api/asset?brand=" + S.slug + "&file=" + encodeURIComponent(f), { method: "DELETE" }); }
  S.library = S.library.filter(a => !files.includes(a.file)); files.forEach(f => libSel.delete(f)); renderLib(); changed();
}
function usedFiles() { return [...(S.slides || []).map(s => s.image), S.single && S.single.image, ...(S.stories || []).map(s => s.image), S.brand && S.brand.logo].filter(Boolean); }
// The Unmess Reels assets folder (from brand.md): pick pictures from it into the library.
async function libAssetsFolder() {
  const box = $("assetsFolder"); if (!box) return;
  const r = await api("/api/assets-folder?brand=" + S.slug); if (!r.dir) { box.innerHTML = ""; return; }
  box.innerHTML = `<h2>Your assets folder <small class="note">${CS.esc(r.dir)} (from your brand file; only read)</small></h2><div class="lib">${r.files.slice(0, 60).map(f => `<div class="item"><img src="/api/assets-folder-file?brand=${S.slug}&id=${f.id}" loading="lazy"><small>${CS.esc(f.name)}</small><div class="libbar"><select id="af-${f.id}"><option value="graphic">Brand graphic</option><option value="sticker">Sticker</option><option value="icon">Icon</option><option value="logo">Logo</option><option value="me">Photo of you</option></select><button class="s" onclick="libImport('${f.id}')">Add</button></div></div>`).join("") || `<p class="note">No pictures there yet.</p>`}</div>`;
}
async function libImport(id) {
  const kind = $("af-" + id).value, r = await api("/api/assets-folder-import?brand=" + S.slug, { method: "POST", body: JSON.stringify({ id, kind }) });
  if (r.error) return toast(r.error);
  if (kind === "logo") { S.brand.logo = r.file; fillBrand(); }
  if (!S.library.some(a => a.file === r.file)) S.library.push({ file: r.file, kind, name: r.file.split("/").pop().replace(/\.[^.]+$/, ""), saved: r.saved, savedAt: new Date().toISOString(), tags: [kind] });
  renderLib(); changed(); toast("Added to your library");
}
// Export: remember where saved pictures were used ("Used in") and when (for the 90-day view).
const _doExportBK = doExport;
doExport = async function () {
  await _doExportBK(); const post = CS.plain(((S.slides || [])[0] || {}).headline || (S.single && S.single.headline) || "post").slice(0, 60), at = new Date().toISOString();
  new Set(usedFiles()).forEach(f => { const a = S.library.find(x => x.file === f && isSaved(x)); if (a) { a.usedIn = [...(a.usedIn || []).filter(u => u.post !== post), { post, at }].slice(-20); a.lastUsed = at; } });
  changed();
};

// ---------- needs a graphic ----------
function needsList() {
  const out = [], lib = S.library.filter(isSaved);
  const libMatch = hint => { const w = String(hint).toLowerCase().split(/[^a-z0-9]+/).filter(x => x.length > 2); let best = null, sc = 0; lib.forEach(a => { if (a.kind === "logo") return; const words = [a.name, ...(a.tags || [])].join(" ").toLowerCase().split(/[^a-z0-9]+/); const s = w.filter(x => words.includes(x)).length; if (s > sc) { sc = s; best = a; } }); return best; };
  (S.slides || []).forEach((s, i) => { if (s.visual && !s.image && !s.icon && !s.visualSkip) out.push({ kind: "slide", i, label: `Slide ${i + 1}`, visual: s.visual, icon: CI.match(s.visual), match: libMatch(s.visual), iconOk: s.type === "point" || s.type === "cta" }); });
  const sn = S.single; if (sn && sn.visual && !sn.image && !sn.icon && !sn.visualSkip) out.push({ kind: "single", label: "Single post", visual: sn.visual, icon: CI.match(sn.visual), match: libMatch(sn.visual), iconOk: true });
  return out;
}
function needsTarget(n) { return n.kind === "single" ? S.single : S.slides[n.i]; }
function renderNeeds() {
  const box = $("needs"), box2 = $("sn-needs"), L = needsList();
  const html = L.length ? `<h2>Needs a graphic <small class="note">(${L.length}) Claude thinks ${L.length > 1 ? "these" : "this"} would be stronger with a picture. Nothing is made up: pick one of yours, a built-in icon, or skip.</small></h2>` + L.map((n, k) => `<div class="need"><b>${n.label}</b> <span class="note">wants: ${CS.esc(n.visual)}</span><div class="row" style="margin-top:6px">
      ${n.match ? `<button class="s" onclick="needUse(${k},'lib')"><img src="${assetBase()}/assets/${n.match.file}" style="height:22px;vertical-align:middle"> Use “${CS.esc(n.match.name)}”</button>` : `<button class="s" onclick="document.querySelector('[data-t=lib]').click()">Pick from library</button>`}
      <button class="s" onclick="needUse(${k},'upload')">Upload</button>
      ${n.iconOk ? `<select id="need-ic-${k}">${CI.NAMES.map(x => `<option ${x === n.icon ? "selected" : ""}>${x}</option>`).join("")}</select><button class="s" onclick="needUse(${k},'icon')">Use icon</button>` : ""}
      <button class="s" onclick="needUse(${k},'skip')">Skip</button></div></div>`).join("") : "";
  [box, box2].forEach(b => { if (!b) return; b.style.display = L.length ? "" : "none"; b.innerHTML = html; });
}
function needUse(k, how) {
  const n = needsList()[k]; if (!n) return; const t = needsTarget(n);
  if (how === "skip") { t.visualSkip = true; }
  else if (how === "icon") { t.icon = $("need-ic-" + k).value; }
  else if (how === "lib") { t.image = n.match.file; }
  else if (how === "upload") { const el = $("file"); el.value = ""; el.onchange = async () => { const f = el.files[0]; if (!f) return; const a = await addPicture(f, null); t.image = a.file; renderSlides(); snRender(); renderNeeds(); changed(); }; el.click(); return; }
  renderSlides(); snRender(); renderNeeds(); changed();
}
const _renderSlidesBK = renderSlides;
renderSlides = function () { _renderSlidesBK(); renderNeeds(); };

// ---------- brand kit checklist + first-run setup ----------
const SETUP = [
  { id: "logo", q: "Do you have a logo?", help: "A PNG or SVG with a see-through background works best. It goes on the cover and the last slide.", kind: "file", accept: "image/*", as: "logo" },
  { id: "handle", q: "What's your handle or website?", help: "It goes in the footer of every slide, like @yourname or yourwebsite.com.", kind: "text", ph: "@yourname or yourwebsite.com" },
  { id: "photos", q: "Add a few photos of yourself", help: "2 or 3 clear photos for covers and stories. They're saved in your library on this computer.", kind: "file", accept: "image/*", multiple: true, as: "me" },
  { id: "stickers", q: "Any icons, stickers or graphics of your own?", help: "Transparent PNGs or SVGs. No? Skip this: there are 24 built-in line icons in your brand color.", kind: "file", accept: "image/*,.svg", multiple: true, as: "sticker" },
  { id: "look", q: "Which look fits you?", help: "You can change it any time on the Brand tab.", kind: "choice", options: [["paper", "Paper: grid and solid pages, hard shadows"], ["clean", "Clean: flat, thin lines"], ["bold", "Bold: color blocks, chunky shadows"]] },
  { id: "avoid", q: "Any words you never want to see?", help: "Comma separated. The checks flag them and Claude is told not to use them.", kind: "text", ph: "unlock, elevate, game-changer" }
];
let setupQueue = [];
async function refreshKit() {
  const r = await api("/api/kit?brand=" + S.slug); S.kit = r.kit || []; S.kitInfo = r;
  const e = $("kitBox"); if (!e) return;
  const miss = S.kit.filter(i => !i.done);
  if ($("b-name")) { $("b-name").disabled = !!r.linked; $("b-name").title = r.linked ? "From your Unmess Reels brand file" : ""; }
  e.innerHTML = `<h2>Brand kit</h2>${r.linked ? `<p class="note">Name, colors, fonts and your call to action come from your Unmess Reels brand file (${CS.esc(r.reelsFile)}). What you change here is saved in its "posts" section, which the reel editor ignores.</p>` : S.slug === "harbor-co" ? `<p class="note">This is the made-up sample brand. Set up your brand with the reel editor (it writes ~/reels/brand.json) and it shows up here, or press New brand.</p>` : ""}
    <ul class="kit">${S.kit.map(i => `<li class="${i.done ? "ok" : i.skipped ? "skip" : "miss"}">${i.done ? "✓" : i.skipped ? "–" : "○"} ${i.label}${i.skipped ? " <span class='note'>(skipped)</span>" : ""}</li>`).join("")}</ul>
    ${miss.length ? `<button class="p" onclick="setupStart(true)">${miss.some(i => !i.skipped) ? "Fill in what's missing" : "Go through the skipped ones"}</button>` : `<p class="note">Your kit is complete.</p>`}${r.cta ? `<p class="note">Call to action from your brand file: “${CS.esc(r.cta)}”</p>` : ""}`;
}
function setupStart(all) {
  const miss = S.kit.filter(i => !i.done && (all || !i.skipped)).map(i => i.id);
  setupQueue = SETUP.filter(s => miss.includes(s.id)); if (setupQueue.length) setupShow(0, setupQueue.length);
}
function setupShow(k, total) {
  const s = setupQueue[0], o = $("setup"); if (!s) { o.style.display = "none"; refreshKit(); toast("Brand kit saved"); return; }
  o.style.display = "flex";
  o.innerHTML = `<div class="card setupcard" role="dialog" aria-modal="true" aria-labelledby="setup-q"><p class="note">Setting up your brand · ${total - setupQueue.length + 1} of ${total}</p><h2 id="setup-q">${s.q}</h2><p class="note">${s.help}</p>
    ${s.kind === "text" ? `<input type="text" id="setup-in" placeholder="${s.ph}" value="${CS.esc(s.id === "handle" ? (S.brand.handle || "") : (S.brand.voice.avoid || ""))}">` : s.kind === "choice" ? `<div class="radios">${s.options.map(([v, l]) => `<label><input type="radio" name="setup-ch" value="${v}" ${S.brand.look === v ? "checked" : ""}> ${l}</label>`).join("")}</div>` : `<input type="file" id="setup-in" accept="${s.accept}" ${s.multiple ? "multiple" : ""}>`}
    <div class="row" style="margin-top:14px"><button class="p" id="setup-ok" onclick="setupAnswer(false,${total})">Next</button><button onclick="setupAnswer(true,${total})">Skip</button><button class="s" onclick="$('setup').style.display='none'">Close (ask me later)</button></div></div>`;
  const i = $("setup-in"); if (i && i.focus) i.focus();
}
async function setupAnswer(skip, total) {
  const s = setupQueue[0]; const st = S.brand.setup = S.brand.setup || { done: [], skipped: [] }; st.done = st.done || []; st.skipped = st.skipped || [];
  let answered = false;
  if (!skip) {
    if (s.kind === "text") { const v = $("setup-in").value.trim(); if (v) { if (s.id === "handle") S.brand.handle = v; else S.brand.voice.avoid = v; answered = true; } }
    else if (s.kind === "choice") { const c = document.querySelector("input[name=setup-ch]:checked"); if (c) { S.brand.look = c.value; st.look = c.value; answered = true; } }
    else { const f = $("setup-in").files; if (f && f.length) { await upload([...f], s.as); answered = true; } }
    if (!answered) return toast("Answer, or press Skip");
  }
  st.skipped = st.skipped.filter(x => x !== s.id); st.done = st.done.filter(x => x !== s.id);
  (skip ? st.skipped : st.done).push(s.id);
  fillBrand(); await save(); setupQueue.shift(); setupShow(0, total);
}
// First run of a brand that is the person's own (not the sample): ask, once, for what's missing.
async function maybeSetup() {
  await refreshKit();
  if (S.slug === "harbor-co" || (S.brand.setup && S.brand.setup.asked)) return;
  if (S.kit.some(i => !i.done && !i.skipped)) { S.brand.setup = Object.assign({ done: [], skipped: [] }, S.brand.setup || {}, { asked: true }); save(); setupStart(false); }
}
const _loadBrandBK = loadBrand;
loadBrand = async function (s) { await _loadBrandBK(s); const d = await api("/api/brand?brand=" + encodeURIComponent(s)); S.recent = d.recent || []; libSel = new Set(); renderLib(); renderNeeds(); await maybeSetup(); };
const _fillBrandBK = fillBrand;
fillBrand = function () { _fillBrandBK(); if ($("kitBox")) refreshKit(); };
// Brands list: the note when the sample is used because there is no Unmess Reels brand yet.
const _loadBrandsBK = loadBrands;
loadBrands = async function (sel) { const l = await api("/api/brands"); $("brandSel").innerHTML = l.map(b => `<option value="${b.slug}">${CS.esc(b.name)}${b.linked ? " (from Unmess Reels)" : ""}</option>`).join(""); const st = l.find(b => b.start); if (sel) $("brandSel").value = sel; else if (st) $("brandSel").value = st.slug; const n = st && st.note; if ($("brandNote")) { $("brandNote").textContent = n || ""; $("brandNote").style.display = n ? "" : "none"; } };
