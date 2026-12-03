// Added by By Mel Ross (0.59.0). Unmess Posts single post: one image (1080x1350, or 1080x1080) in the brand look.
// Layouts: "points" (a hook and 3 to 5 points), "quote" and "stat". Designed to look finished with no picture at all;
// a picture or a built-in icon is optional. Text fits itself (never below half its size) and stays clear of the footer.
(function (g) {
  const esc = t => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const md = t => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>");
  const SIZES = { "4:5": [1080, 1350], "1:1": [1080, 1080] };
  // Each [data-box] gets the largest size that fits its box (height and width); the page is flagged when it can't.
  const FIT = `(function(){function fits(e,mh){return e.offsetHeight<=mh+2&&e.scrollWidth<=e.clientWidth+2}
function fit(){var over=false;[].slice.call(document.querySelectorAll('[data-box]')).forEach(function(e){if(!e.dataset.fs0)e.dataset.fs0=parseFloat(e.style.fontSize);var f0=+e.dataset.fs0,mh=+e.dataset.box,min=f0*.5;
e.style.height='auto';e.style.paddingTop='0px';e.style.fontSize=f0+'px';if(!fits(e,mh)){var lo=min,hi=f0;for(var k=0;k<14;k++){var m=(lo+hi)/2;e.style.fontSize=m+'px';if(fits(e,mh))lo=m;else hi=m}e.style.fontSize=lo+'px';if(!fits(e,mh))over=true}
var free=Math.max(0,mh-e.offsetHeight),al=e.dataset.align;e.style.paddingTop=(al==='end'?free:al==='center'?free/2:0)+'px';e.style.height=mh+'px'});
document.body.dataset.over=over?'1':'0';document.body.dataset.fit='1'}
window.__fit=fit;fit();if(document.fonts){if(document.fonts.ready)document.fonts.ready.then(fit);if(document.fonts.addEventListener)document.fonts.addEventListener('loadingdone',fit)}window.addEventListener('load',fit)})();`;
  function fontCss(b) {
    const f = b.fonts || {}, base = b.__base || ""; let css = "";
    const fam = [f.heading, f.body].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i), files = { [f.heading]: f.headingFile, [f.body]: f.bodyFile };
    const google = fam.filter(n => !files[n]);
    if (google.length) css += `@import url('https://fonts.googleapis.com/css2?${google.map(n => "family=" + encodeURIComponent(n).replace(/%20/g, "+") + ":ital,wght@0,400;0,700;0,800;1,400").join("&")}&display=swap');`;
    fam.forEach(n => { if (files[n]) css += `@font-face{font-family:'${n}';src:url('${/^(data:|https?:|\/)/.test(files[n]) ? files[n] : base + "/assets/" + files[n]}');font-display:swap}`; });
    return css;
  }
  function renderSingle(post, ctx) {
    const b = ctx.brand, c = b.colors, look = ctx.look || b.look || "paper", p = post || {}, layout = p.layout || "points";
    b.__base = ctx.assetBase;
    const [W, H] = SIZES[p.size || ctx.size || "4:5"] || SIZES["4:5"], sq = H < 1300;
    const dark = look === "bold" && layout !== "points", accentBg = look === "bold" && layout === "stat";
    const bg = accentBg ? c.accent : dark ? c.ink : layout === "quote" ? c.surface : c.paper, fg = accentBg || dark ? c.paper : c.ink;
    const hf = `'${(b.fonts || {}).heading || "Georgia"}',serif`, bf = `'${(b.fonts || {}).body || "Helvetica"}',sans-serif`;
    const border = look === "clean" ? `3px solid ${c.ink}` : `4px solid ${c.ink}`, shadow = look === "paper" ? `14px 14px 0 ${c.ink}` : look === "bold" ? `10px 10px 0 ${c.ink}` : "none";
    const grid = look === "paper" && !dark && !accentBg;
    const F = f => ` data-f="${f}"`, foot = H - 110;
    const icon = p.iconSvg ? `<div class="icon">${p.iconSvg}</div>` : "";
    const img = p.image ? (/^(\/|https?:|data:)/.test(p.image) ? p.image : `${ctx.assetBase}/assets/${p.image}`) : "";
    const logo = b.logo ? `<img class="logo" src="${/^(\/|https?:|data:)/.test(b.logo) ? b.logo : ctx.assetBase + "/assets/" + b.logo}">` : "";
    let inner = "";
    const kick = p.kicker ? `<div class="kick"${F("kicker")}>${md(p.kicker)}</div>` : "";
    if (layout === "quote") {
      const top = sq ? 200 : 250, box = foot - top - (sq ? 220 : 300);
      inner += `<div class="mark">“</div><div class="h q"${F("quote")} data-box="${box}" data-align="center" style="top:${top}px;height:${box}px;font-size:${sq ? 84 : 96}px;font-style:italic">${md(p.quote)}</div>`;
      inner += `<div class="by"${F("by")} style="top:${top + box + 40}px">${esc(p.by ? "— " + p.by : "")}</div>`;
    } else if (layout === "stat") {
      const top = sq ? 170 : 220;
      inner += kick + `<div class="stat"${F("stat")} data-box="${sq ? 300 : 380}" style="top:${top + 60}px;height:${sq ? 300 : 380}px;font-size:${sq ? 260 : 320}px">${esc(p.stat)}</div>`;
      inner += `<div class="label"${F("label")} data-box="${sq ? 110 : 140}" style="top:${top + (sq ? 380 : 470)}px;height:${sq ? 110 : 140}px;font-size:50px">${md(p.label)}</div>`;
      const ht = top + (sq ? 520 : 650), hb = foot - ht - 40;
      inner += `<div class="h"${F("headline")} data-box="${hb}" data-align="end" style="top:${ht}px;height:${hb}px;font-size:${sq ? 70 : 80}px">${md(p.headline)}</div>`;
    } else {
      const top = sq ? 150 : 190, hh = sq ? 250 : 330, pts = (p.points || []).slice(0, 5), pt = top + hh + (sq ? 60 : 80), ph = foot - pt - 30;
      inner += kick + `<div class="h"${F("headline")} data-box="${hh}" data-align="end" style="top:${top + 60}px;height:${hh - 60}px;font-size:${sq ? 92 : 104}px">${md(p.headline)}</div>`;
      inner += `<div class="card list" data-box="${ph}" style="top:${pt}px;height:${ph}px;font-size:${pts.length > 4 ? 44 : 50}px">${pts.map((t, k) => `<div class="pt"><span class="n">${k + 1}</span><span${F("point" + k)}>${md(t)}</span></div>`).join("")}</div>`;
    }
    const style = `${fontCss(b)}*{margin:0;padding:0;box-sizing:border-box}html,body{width:${W}px;height:${H}px;overflow:hidden}
.s{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:${bg};${grid ? `background-image:linear-gradient(${c.ink}17 2px,transparent 2px),linear-gradient(90deg,${c.ink}17 2px,transparent 2px);background-size:54px 54px;` : ""}color:${fg};font-family:${bf}}
.h{position:absolute;left:90px;width:900px;font-family:${hf};line-height:1.04;letter-spacing:-.01em;color:${fg};overflow:hidden;z-index:5}
.h i{font-style:italic;${(b.fonts || {}).headingStyle === "plain" ? "" : `color:${dark || accentBg ? c.soft : c.accent}`}}.h b{${(b.fonts || {}).headingStyle === "plain" ? "font-weight:700" : `font-family:${bf};font-weight:800`}}
.kick{position:absolute;left:90px;top:${sq ? 110 : 150}px;padding:12px 26px;background:${c.accent2};color:${c.ink};border:${border};box-shadow:${look === "clean" ? "none" : `6px 6px 0 ${c.ink}`};font-weight:800;font-size:34px;transform:rotate(-2deg);z-index:6}
.card{position:absolute;left:90px;width:900px;background:${c.paper};border:${border};box-shadow:${shadow};color:${c.ink};z-index:4;overflow:hidden}
.list{padding:30px 40px;display:flex;flex-direction:column;justify-content:space-evenly}.pt{display:flex;gap:26px;align-items:center;font-weight:600;line-height:1.2;padding:.18em 0;border-bottom:2px dashed ${c.ink}33}.pt:last-child{border-bottom:0}
.n{flex:none;width:1.5em;height:1.5em;border-radius:50%;background:${c.accent};color:${c.paper};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:.8em}
.mark{position:absolute;left:70px;top:${sq ? 40 : 60}px;font-family:${hf};font-size:${sq ? 300 : 380}px;line-height:1;color:${c.accent};opacity:.9;z-index:3}
.q{text-align:left}.by{position:absolute;left:90px;font-weight:800;font-size:38px;letter-spacing:.02em;z-index:5}
.stat{position:absolute;left:80px;width:920px;font-family:${hf};font-weight:700;line-height:1;letter-spacing:-.03em;color:${accentBg ? c.paper : c.accent};overflow:hidden;white-space:nowrap;z-index:5}
.label{position:absolute;left:90px;width:900px;font-weight:700;line-height:1.2;overflow:hidden;z-index:5}
.icon{position:absolute;right:90px;top:${sq ? 100 : 140}px;width:${sq ? 150 : 180}px;height:${sq ? 150 : 180}px;color:${dark || accentBg ? c.soft : c.accent};z-index:6}.icon svg{width:100%;height:100%}
.pic{position:absolute;right:90px;top:${sq ? 90 : 120}px;width:${sq ? 230 : 280}px;height:${sq ? 230 : 280}px;border:${border};box-shadow:${shadow};background:#fff;padding:10px;transform:rotate(3deg);z-index:6}.pic img{width:100%;height:100%;object-fit:cover;display:block}
.foot{position:absolute;left:90px;right:90px;top:${foot + 40}px;display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:28px;letter-spacing:.03em;opacity:.8;z-index:5}
.logo{position:absolute;right:90px;top:${foot + 20}px;max-height:70px;max-width:220px;z-index:6}`;
    const pic = img ? `<div class="pic"><img src="${img}"></div>` : icon;
    return `<!doctype html><html><head><meta charset="utf-8"><style>${style}</style></head><body><div class="s">${inner}${pic}<div class="foot"><span>${esc((b.handle || "").toUpperCase())}</span><span>${logo ? "" : esc(b.name || "")}</span></div>${logo}</div><script>${FIT}</script></body></html>`;
  }
  g.CS = g.CS || {}; g.CS.renderSingle = renderSingle; g.CS.SINGLE_SIZES = SIZES;
})(typeof window !== "undefined" ? window : globalThis);
