// Unmess Posts story engine (2026-12-03): story frame JSON + brand -> 1080x1920 HTML page.
// Instagram safe zone: no text in the top 250 px or the bottom 340 px (y 250 to 1580 is safe).
(function (g) {
  const esc = t => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const md = t => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>");
  const SAFE_TOP = 250, SAFE_BOT = 1580;
  const MARK = { link: "Link sticker goes here", poll: "Poll or question sticker goes here", question: "Question sticker goes here" };
  // Fits each [data-box]: the largest font size (binary search, never below data-min, default 46% of the start size)
  // at which the text fits the box's height AND width (a long word or web address must not be cut off). Then sticker
  // boxes (.mark) are moved clear of the text and the footer, and the page is flagged ready for export.
  // Fixed 0.59.0: the old loop shrank 40 times by 5% while the measured height stayed too tall, which could leave a
  // line at about 15 px, and a link box could sit on the footer.
  const FIT = `(function(){function fits(e,mh){return e.offsetHeight<=mh+2&&e.scrollWidth<=e.clientWidth+2}
function fitBox(e){if(!e.dataset.fs0)e.dataset.fs0=parseFloat(e.style.fontSize||getComputedStyle(e).fontSize);var f0=+e.dataset.fs0,mh=+e.dataset.box,min=+(e.dataset.min||f0*.46);
e.style.paddingTop='0px';e.style.height='auto';e.style.fontSize=f0+'px';if(!fits(e,mh)){var lo=min,hi=f0;for(var k=0;k<14;k++){var m=(lo+hi)/2;e.style.fontSize=m+'px';if(fits(e,mh))lo=m;else hi=m}e.style.fontSize=lo+'px';e.dataset.small=fits(e,mh)?'0':'1'}
e.dataset.th=e.offsetHeight;var free=Math.max(0,mh-e.offsetHeight),al=e.dataset.align;e.style.paddingTop=(al==='end'?free:al==='center'?free/2:0)+'px';e.style.height=mh+'px'}
function textBottom(e){var r=e.getBoundingClientRect();return e.dataset.box?r.top+(parseFloat(e.style.paddingTop)||0)+(+e.dataset.th||r.height):r.bottom}
function clearMarks(){var foot=document.querySelector('.foot'),fr=foot&&foot.textContent.trim()?foot.getBoundingClientRect():null;[].slice.call(document.querySelectorAll('.mark')).forEach(function(mk){mk.style.top=mk.dataset.top+'px';mk.style.height=mk.dataset.h+'px';var r=mk.getBoundingClientRect(),above=0;
[].slice.call(document.querySelectorAll('[data-f]')).forEach(function(e){if(mk.contains(e))return;var b=e.getBoundingClientRect();if(b.height&&b.top<r.top+4)above=Math.max(above,textBottom(e))});
var top=Math.max(+mk.dataset.top,above+28),bottom=fr?fr.top-24:${SAFE_BOT},h=Math.min(+mk.dataset.h,bottom-top);if(h<96){top=Math.max(above+16,bottom-96);h=bottom-top}mk.style.top=top+'px';mk.style.height=Math.max(60,h)+'px'})}
function fit(){[].slice.call(document.querySelectorAll('[data-box]')).forEach(fitBox);clearMarks();
var over=[].slice.call(document.querySelectorAll('[data-f]')).some(function(e){var r=e.getBoundingClientRect();return r.height&&(r.top<${SAFE_TOP}-2||r.bottom>${SAFE_BOT}+2)});document.body.dataset.over=over?'1':'0';document.body.dataset.fit='1'}
window.__fit=fit;fit();if(document.fonts){if(document.fonts.ready)document.fonts.ready.then(fit);if(document.fonts.addEventListener)document.fonts.addEventListener('loadingdone',fit)}window.addEventListener('load',fit)})();`;
  function fontCss(b) {
    const f = b.fonts || {}, base = b.__base || ""; let css = "";
    const fam = [f.heading, f.body].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i), files = { [f.heading]: f.headingFile, [f.body]: f.bodyFile };
    const google = fam.filter(n => !files[n]);
    if (google.length) css += `@import url('https://fonts.googleapis.com/css2?${google.map(n => "family=" + encodeURIComponent(n).replace(/%20/g, "+") + ":ital,wght@0,400;0,700;0,800;1,400").join("&")}&display=swap');`;
    fam.forEach(n => { if (files[n]) css += `@font-face{font-family:'${n}';src:url('${base}/assets/${files[n]}');font-display:swap}`; });
    return css;
  }
  function anim(ctx, kind, d) {
    const A = ctx.anim && ctx.anim.cfg && ctx.anim.cfg.enabled ? ctx.anim : null; if (!A) return "";
    const p = A.cfg[kind]; if (!p || p === "none") return "";
    const name = { rise: "a-rise", pop: "a-pop", slap: "a-pop", flip: "a-rise", swing: "a-rise", type: "a-rise", float: "a-rise", popfloat: "a-pop" }[p] || "a-rise";
    const delay = A.mode === "frame" ? `calc(${d}s - var(--t,0s))` : `${d}s`;
    return `animation:${name} .7s cubic-bezier(.2,.9,.3,1.1) ${delay} both;${A.mode === "frame" ? "animation-play-state:paused;" : ""}`;
  }
  function renderStory(st, ctx) {
    const b = ctx.brand, c = b.colors, look = b.look || "paper", i = ctx.index || 1, type = st.type || "point";
    b.__base = ctx.assetBase;
    const dark = type === "ask", accentBg = look === "bold" && type === "teaser";
    const bg = accentBg ? c.accent : dark ? c.ink : type === "poll" ? c.surface : c.paper, fg = accentBg || dark ? c.paper : c.ink;
    const grid = look === "paper" && !dark && !accentBg;
    const hf = `'${(b.fonts || {}).heading || "Georgia"}',serif`, bf = `'${(b.fonts || {}).body || "Helvetica"}',sans-serif`;
    const border = look === "clean" ? `3px solid ${c.ink}` : `5px solid ${c.ink}`, shadow = look === "paper" ? `16px 16px 0 ${dark ? c.accent2 : c.ink}` : look === "bold" ? `12px 12px 0 ${c.ink}` : "none";
    const img = st.image ? (/^(\/|https?:|data:)/.test(st.image) ? st.image : `${ctx.assetBase}/assets/${st.image}`) : null;
    const F = f => ` data-f="${f}"`;
    const mark = (kind, top, h) => {
      const show = ctx.marks !== false;
      return `<div class="mark" data-top="${top}" data-h="${h}" style="top:${top}px;height:${h}px;${show ? "" : "border-color:transparent"}">${show ? `<span>${MARK[kind] || "Sticker goes here"}</span>${kind === "poll" && st.options ? `<small${F("options")}>${esc(st.options)}</small>` : ""}` : ""}</div>`;
    };
    const kicker = st.kicker ? `<div class="kick"${F("kicker")} style="${anim(ctx, "text", 0)}">${md(st.kicker)}</div>` : "";
    let inner = "";
    if (type === "teaser") {
      const top = st.kicker ? 400 : 300;
      if (img) inner += `<div class="photo" style="top:${top}px;height:${1090 - top}px;${anim(ctx, "text", .3)}"><img src="${img}"></div>`;
      inner += `<div class="h"${F("headline")} data-box="${img ? 190 : 700}" data-align="${img ? "" : "center"}" style="top:${img ? 1115 : top + 20}px;height:${img ? 190 : 700}px;font-size:${img ? 84 : 120}px;${anim(ctx, "headline", .5)}">${md(st.headline)}</div>`;
      inner += mark("link", 1320, 140);
    } else if (type === "poll") {
      inner += `<div class="h"${F("headline")} data-box="520" data-align="end" style="top:${st.kicker ? 400 : 330}px;height:520px;font-size:116px;${anim(ctx, "headline", .2)}">${md(st.headline)}</div>`;
      inner += mark("poll", 1000, 360);
    } else if (type === "ask") {
      inner += `<div class="h"${F("headline")} data-box="${st.keyword ? 440 : 640}" data-align="${st.keyword ? "end" : "center"}" style="top:${st.kicker ? 400 : 330}px;height:${st.keyword ? 440 : 640}px;font-size:118px;${anim(ctx, "headline", .2)}">${md(st.headline)}</div>`;
      if (st.keyword) inner += `<div class="kw"${F("keyword")} style="${anim(ctx, "text", .6)}">${esc(st.keyword)}</div>`;
      if (st.body) inner += `<div class="body"${F("body")} data-box="150" style="top:${st.keyword ? 1170 : 1000}px;height:150px;${anim(ctx, "text", .8)}">${md(st.body)}</div>`;
      if (st.sticker === "link") inner += mark("link", 1320, 140);
    } else {
      const top = st.kicker ? 400 : 330, hasImg = !!img;
      inner += `<div class="h"${F("headline")} data-box="${hasImg ? 380 : st.body ? 560 : 760}" data-align="${hasImg ? "" : "center"}" style="top:${top}px;height:${hasImg ? 380 : st.body ? 560 : 760}px;font-size:${hasImg ? 96 : 128}px;${anim(ctx, "headline", .2)}">${md(st.headline)}</div>`;
      if (hasImg) inner += `<div class="photo" style="top:${top + 420}px;height:${1440 - top - 420}px;${anim(ctx, "text", .5)}"><img src="${img}"></div>`;
      if (st.body && !hasImg) inner += `<div class="body"${F("body")} data-box="240" style="top:${top + 600}px;height:240px;${anim(ctx, "text", .6)}">${md(st.body)}</div>`;
    }
    const foot = `<div class="foot">${esc(b.handle || "")}</div>`;
    const guides = ctx.guides ? `<div class="guide" style="top:0;height:${SAFE_TOP}px">Instagram covers this (top ${SAFE_TOP} px)</div><div class="guide" style="top:${SAFE_BOT}px;height:${1920 - SAFE_BOT}px">Instagram covers this (bottom ${1920 - SAFE_BOT} px)</div>` : "";
    const css = `${fontCss(b)}*{margin:0;padding:0;box-sizing:border-box}html,body{width:1080px;height:1920px;overflow:hidden}
.s{position:relative;width:1080px;height:1920px;overflow:hidden;background:${bg};${grid ? `background-image:linear-gradient(${c.ink}1a 2px,transparent 2px),linear-gradient(90deg,${c.ink}1a 2px,transparent 2px);background-size:60px 60px;` : ""}color:${fg};font-family:${bf}}
.h{position:absolute;left:90px;width:900px;font-family:${hf};line-height:1.04;letter-spacing:-.01em;color:${fg};overflow:hidden;z-index:5}
.h i{font-style:italic;${(b.fonts || {}).headingStyle === "plain" ? "" : `color:${dark || accentBg ? c.soft : c.accent}`}}.h b{${(b.fonts || {}).headingStyle === "plain" ? "font-weight:700" : `font-family:${bf};font-weight:800`}}
.kick{position:absolute;left:90px;top:285px;padding:14px 30px;background:${dark ? c.accent : c.accent2};color:${c.ink};border:${border};box-shadow:${look === "clean" ? "none" : `8px 8px 0 ${c.ink}`};font-weight:800;font-size:40px;letter-spacing:.02em;transform:rotate(-2deg);z-index:6}
.photo{position:absolute;left:150px;width:780px;border:${border};box-shadow:${shadow};background:#fff;padding:16px;transform:rotate(${i % 2 ? 1.5 : -1.5}deg);z-index:4}.photo img{width:100%;height:100%;object-fit:cover;object-position:50% 30%;display:block}
.body{position:absolute;left:90px;width:900px;font-size:48px;line-height:1.35;font-weight:500;overflow:hidden;z-index:5}
.kw{position:absolute;left:90px;top:880px;padding:28px 54px;background:${c.paper};color:${c.ink};border:${border};box-shadow:${look === "clean" ? "none" : `12px 12px 0 ${c.accent}`};font-weight:800;font-size:120px;letter-spacing:.04em;transform:rotate(-2deg);z-index:6}
.mark{position:absolute;left:190px;width:700px;border:5px dashed ${fg}55;border-radius:34px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;z-index:3}.mark span{font-weight:700;font-size:30px;letter-spacing:.06em;text-transform:uppercase;opacity:.45}.mark small{font-size:34px;font-weight:600;opacity:.6}
.foot{position:absolute;left:0;right:0;top:1500px;text-align:center;font-weight:800;font-size:30px;letter-spacing:.03em;opacity:.75;z-index:5}
.guide{position:absolute;left:0;right:0;background:rgba(200,60,60,.16);border:3px dashed rgba(200,60,60,.6);display:flex;align-items:center;justify-content:center;font:600 30px Helvetica,Arial;color:rgba(160,40,40,.85);z-index:20;pointer-events:none}
@keyframes a-rise{from{opacity:0;transform:translateY(70px)}to{opacity:1;transform:none}}@keyframes a-pop{0%{opacity:0;transform:scale(.4)}70%{opacity:1;transform:scale(1.06)}100%{opacity:1;transform:scale(1)}}`;
    return `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div class="s">${kicker}${inner}${foot}${guides}</div><script>${FIT}</script></body></html>`;
  }
  const plain = t => String(t || "").replace(/\*+/g, "");
  function lintStories(list, brand) {
    const out = [], av = String(((brand || {}).voice || {}).avoid || "").split(/[,\n]/).map(x => x.trim().toLowerCase()).filter(Boolean);
    list.forEach((s, k) => { if (s.off) return; const t = plain([s.kicker, s.headline, s.body].filter(Boolean).join(" ")), n = plain(s.headline).split(/\s+/).filter(Boolean).length;
      if (n > 12) out.push({ story: k + 1, msg: `${n} words in the main line. Stories read best at about 12.` });
      av.forEach(w => { if (w && t.toLowerCase().includes(w)) out.push({ story: k + 1, msg: `Uses "${w}" (on your never-use list).` }); });
      if ((s.type === "teaser" || s.sticker === "link") && !s.off) out.push({ story: k + 1, level: "tip", msg: "Add the link sticker in Instagram over the dashed box." });
      if (s.type === "poll") out.push({ story: k + 1, level: "tip", msg: "Add Instagram's poll or question sticker over the dashed box." }); });
    return out;
  }
  g.CS = g.CS || {}; g.CS.renderStory = renderStory; g.CS.lintStories = lintStories; g.CS.SAFE = [SAFE_TOP, SAFE_BOT];
})(typeof window !== "undefined" ? window : globalThis);
