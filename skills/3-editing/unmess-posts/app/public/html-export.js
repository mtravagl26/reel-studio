// Added by By Mel Ross (0.59.0). Unmess Posts "Export HTML": one self-contained .html file with every slide, the single
// post and the stories. CSS is inline and pictures are data URIs (the caller inlines them first); fonts stay linked to
// Google Fonts. Every line can be edited in the file, and each frame has a "Save PNG" button that draws it in the browser
// (no upload, no library: the frame is drawn through an SVG image onto a canvas, with its fonts fetched and inlined).
(function (g) {
  const esc = t => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // Inside each frame: lines are editable; the text fits again when you click away.
  const EDIT = `<script>(function(){[].slice.call(document.querySelectorAll('[data-f]')).forEach(function(e){if(e.closest('.mark'))return;e.contentEditable='true';e.spellcheck=false;e.style.outline='none';e.addEventListener('blur',function(){window.__fit&&window.__fit()})})})();<\/script>`;
  const PAGE_JS = `
const SCALE = () => Math.min(1, (document.body.clientWidth - 48) / 1080);
function size() { document.querySelectorAll(".fr").forEach(d => { const f = d.querySelector("iframe"), w = +f.dataset.w, h = +f.dataset.h, k = Math.min(+d.dataset.k, SCALE()); f.style.transform = "scale(" + k + ")"; d.style.width = w * k + "px"; d.style.height = h * k + "px"; }); }
addEventListener("resize", size); addEventListener("load", size);
const cache = {};
async function dataUrl(u) { if (cache[u]) return cache[u]; const b = await (await fetch(u)).blob(); return cache[u] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); }
async function inlineCss(css) {
  for (const m of [...css.matchAll(/@import url\\(['"]?([^'")]+)['"]?\\);?/g)]) {
    let t = ""; try { t = await (await fetch(m[1])).text(); } catch (e) { t = ""; }
    for (const u of [...new Set([...t.matchAll(/url\\(([^)]+)\\)/g)].map(x => x[1].replace(/['"]/g, "")))]) { try { t = t.split(u).join(await dataUrl(u)); } catch (e) {} }
    css = css.replace(m[0], t);
  }
  return css;
}
async function savePng(id, name) {
  const btn = document.getElementById("b" + id); btn.disabled = true; btn.textContent = "Saving…";
  try {
    const f = document.getElementById(id), d = f.contentDocument, w = +f.dataset.w, h = +f.dataset.h;
    d.activeElement && d.activeElement.blur && d.activeElement.blur();
    const css = await inlineCss([...d.querySelectorAll("style")].map(s => s.textContent).join("\\n"));
    const body = d.body.cloneNode(true); body.querySelectorAll("script").forEach(s => s.remove()); body.querySelectorAll("[contenteditable]").forEach(e => e.removeAttribute("contenteditable"));
    const xml = new XMLSerializer().serializeToString(body);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><foreignObject x="0" y="0" width="' + w + '" height="' + h + '"><html xmlns="http://www.w3.org/1999/xhtml"><head><style><![CDATA[' + css.replace(/]]>/g, "") + ']]></style></head>' + xml + '</html></foreignObject></svg>';
    const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); await img.decode();
    const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0, w, h);
    const blob = await new Promise(r => c.toBlob(r, "image/png")); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    btn.textContent = "Saved";
  } catch (e) { btn.textContent = "Couldn't save: " + (e.message || e); }
  setTimeout(() => { btn.disabled = false; btn.textContent = "Save PNG"; }, 2500);
}`;
  // frames: [{ html, w, h, label, group, file }]. Groups keep their order: Carousel, Single post, Stories.
  function buildHtml(opts) {
    const frames = opts.frames || [], groups = [];
    frames.forEach(f => { let gr = groups.find(x => x.name === f.group); if (!gr) groups.push(gr = { name: f.group, items: [] }); gr.items.push(f); });
    let n = 0;
    const sections = groups.map(gr => `<section><h2>${esc(gr.name)}</h2><div class="row">${gr.items.map(f => { const id = "f" + (++n), k = f.h > 1500 ? 0.3 : 0.4, src = String(f.html).replace("</body>", EDIT + "</body>");
      return `<figure><div class="fr" data-k="${k}" style="width:${f.w * k}px;height:${f.h * k}px"><iframe id="${id}" data-w="${f.w}" data-h="${f.h}" title="${esc(f.label)}" style="width:${f.w}px;height:${f.h}px;transform:scale(${k})" srcdoc="${esc(src)}"></iframe></div><figcaption>${esc(f.label)} <button id="b${id}" onclick="savePng('${id}','${esc(f.file || id + ".png")}')">Save PNG</button></figcaption></figure>`; }).join("")}</div></section>`).join("");
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(opts.title || "Posts")}</title>
<meta name="generator" content="Unmess Posts">
<style>body{margin:0;padding:24px;font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;background:#f4f2ec;color:#222}h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:26px 0 10px}p.note{color:#666;margin:0 0 8px;max-width:760px}
.row{display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start}figure{margin:0}.fr{overflow:hidden;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,.15);background:#fff}.fr iframe{border:0;transform-origin:0 0;display:block}
figcaption{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px;font-size:13px;color:#555}button{font:inherit;font-weight:600;padding:6px 12px;border-radius:8px;border:1px solid #bbb;background:#fff;cursor:pointer}button:hover{border-color:#333}</style></head>
<body><h1>${esc(opts.title || "Posts")}</h1><p class="note">Click any line to change it; the text fits itself again when you click away. "Save PNG" saves that frame at full size. Fonts load from Google Fonts, so saving needs the internet. Dashed boxes on stories show where to add Instagram's own stickers.</p>
${sections}<script>${PAGE_JS}<\/script></body></html>`;
  }
  // Every /brands/... or file: picture in a page becomes a data URI. read(url) returns a data URI, or null to leave it.
  async function inlineAssets(html, read) {
    const urls = [...new Set([...String(html).matchAll(/(?:src=["']|url\(['"]?)((?:\/brands\/|file:\/\/)[^"')]+)/g)].map(m => m[1]))];
    for (const u of urls) { const d = await read(u); if (d) html = html.split(u).join(d); }
    return html;
  }
  g.CX = { buildHtml, inlineAssets };
})(typeof window !== "undefined" ? window : globalThis);
