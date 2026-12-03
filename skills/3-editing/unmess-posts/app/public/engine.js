// Unmess Posts render engine (was Carousel Studio). Pure functions: slide JSON + brand + library -> 1080x1350 HTML page string.
(function (g) {
  const esc = t => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const md = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
  const ROT = [-8, 6, -4, 9, -6, 5, -10, 7];
  function fontCss(b) {
    const f = b.fonts || {}, base = b.__base || "";
    let css = "";
    const fam = [f.heading, f.body].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i);
    const files = { [f.heading]: f.headingFile, [f.body]: f.bodyFile };
    const google = fam.filter(n => !files[n]);
    if (google.length) css += `@import url('https://fonts.googleapis.com/css2?${google.map(n => "family=" + encodeURIComponent(n).replace(/%20/g, "+") + ":ital,wght@0,400;0,700;0,800;1,400").join("&")}&display=swap');`;
    fam.forEach(n => { if (files[n]) css += `@font-face{font-family:'${n}';src:url('${base}/assets/${files[n]}');font-display:swap}`; });
    return css;
  }
  function stickers(ctx, type, i, flow) {
    
    const lib = (ctx.library || []).filter(a => a.kind === "sticker" || a.kind === "photo");
    let n = ctx.brand.stickersPerSlide == null ? 2 : +ctx.brand.stickersPerSlide; if (ctx.hasImage) n = Math.min(n, 1);
    if (!lib.length || !n) return "";
    const said = new Set(String(ctx.text || "").toLowerCase().match(/[a-z]{3,}/g) || []);
    const fit = said.size ? lib.filter(a => ([a.name].concat(a.tags || []).join(" ").toLowerCase().match(/[a-z]{3,}/g) || []).some(w => said.has(w) || said.has(w + "s"))) : [];
    const slots = {
      cover: [{ x: 630, y: 840, w: 300 }, { x: 110, y: 960, w: 230 }, { x: 790, y: 470, w: 170 }],
      point: [{ x: 790, y: 105, w: 150 }, { x: 690, y: 930, w: 260 }, { x: 150, y: 960, w: 170 }],
      list: [{ x: 620, y: 1040, w: 300 }, { x: 330, y: 1050, w: 160 }],
      screen: [{ x: 620, y: 1040, w: 300 }, { x: 330, y: 1050, w: 160 }],
      quote: [{ x: 560, y: 800, w: 380 }, { x: 100, y: 1040, w: 150 }],
      cta: [{ x: 740, y: 60, w: 260 }, { x: 110, y: 1000, w: 170 }],
      keyword: [{ x: 740, y: 60, w: 240 }]
    }[type] || [];
    // A built-in icon sits top right, so no sticker goes there too (0.59.0).
    return slots.filter(s => !ctx.hasIcon || s.y > 320 || s.x < 600).slice(0, n).map((s, k) => {
      s = Object.assign({}, s);
      if (flow && s.y > 300) { if (s.y < flow.end + 30) s.y = flow.end + 30; }
      s.w = Math.min(s.w, 1210 - s.y);
      if (s.w < 110) return "";
      // A sticker whose name or tags match a word on the slide goes first; the rest take turns as before.
      const a = k < fit.length ? fit[k] : lib[(i * 3 + k * 2) % lib.length];
      const rot = ROT[(i + k) % ROT.length], ol = a.outline ? "drop-shadow(4px 0 0 #fff) drop-shadow(-4px 0 0 #fff) drop-shadow(0 4px 0 #fff) drop-shadow(0 -4px 0 #fff) " : "";
      return `<img class="st" src="${ctx.assetBase}/assets/${a.file}" style="position:absolute;left:${s.x}px;top:${s.y}px;width:${s.w}px;--rot:${rot}deg;transform:rotate(var(--rot));z-index:6;filter:${ol}drop-shadow(5px 6px 0 rgba(0,0,0,.14));${ctx.as ? ctx.as("stickers", 1.1 + .25 * k) : ""}">`;
    }).join("");
  }
  function animCss(preset, d, mode) {
    if (!preset || preset === "none") return "";
    const E = "cubic-bezier(.2,.9,.3,1.15)";
    const defs = { rise: [["a-rise", .7, E, 1]], pop: [["a-pop", .6, "ease-out", 1]], slap: [["a-slap", .45, "ease-out", 1]], flip: [["a-flip", .7, E, 1]], swing: [["a-swing", .8, E, 1]], type: [["a-type", 1.2, "steps(18,end)", 1]], float: [["a-float", 3, "ease-in-out", 0]], popfloat: [["a-pop", .6, "ease-out", 1], ["a-float", 3, "ease-in-out", 0]] }[preset];
    if (!defs) return "";
    const dl = defs.map((x, i) => i === 0 ? d : d + .7);
    const delay = dl.map(v => mode === "frame" ? `calc(${v}s - var(--t,0s))` : `${v}s`).join(",");
    return `animation-name:${defs.map(x => x[0]).join(",")};animation-duration:${defs.map(x => x[1] + "s").join(",")};animation-timing-function:${defs.map(x => x[2]).join(",")};animation-delay:${delay};animation-fill-mode:${defs.map(x => x[3] ? "both" : "forwards").join(",")};animation-iteration-count:${defs.map(x => x[3] ? 1 : "infinite").join(",")};${mode === "frame" ? "animation-play-state:paused;" : ""}`;
  }
  function lines(t, size, width) { const l = String(t || "").replace(/\*/g, "").length; const per = Math.max(6, Math.floor(width / (size * 0.47))); return Math.max(1, Math.ceil(l / per)); }
function hsize(t) { const l = String(t || "").replace(/\*/g, "").length; return l <= 18 ? 132 : l <= 32 ? 112 : l <= 52 ? 94 : 80; }

  function imgInfo(file, ctx) {
    const a = (ctx.library || []).find(x => x.file === file) || {};
    const url = /^(\/|https?:|data:)/.test(file) ? file : `${ctx.assetBase}/assets/${file}`;
    return { url, shot: !!a.shot || /^shot\//.test(file) };
  }
  // Runs inside each slide page: stacks blocks top to bottom, shrinks text until everything fits above the footer,
  // sizes the picture into the space left, and moves or hides stickers that would cover text. Text never goes below
  // half its start size (0.59.0); if it still doesn't fit, the page is flagged and the Checks panel says so.
  const FIT = `(function(){
  function q(s){return [].slice.call(document.querySelectorAll(s))}
  function fit(){
    var c=document.querySelector('.c');if(!c)return;var LIM=+c.dataset.lim||1225;
    var fl=q('[data-flow]').sort(function(a,b){return a.dataset.flow-b.dataset.flow});
    var txt=fl.filter(function(e){return !e.hasAttribute('data-fill')}),fill=q('[data-fill]')[0];
    txt.forEach(function(e){if(!e.dataset.fs0)e.dataset.fs0=parseFloat(getComputedStyle(e).fontSize);e.style.fontSize=e.dataset.fs0+'px'});
    var side=0;if(fill&&fill.dataset.side){var i0=fill.querySelector('img');if(i0&&i0.naturalWidth&&i0.naturalHeight/i0.naturalWidth>1.2)side=+fill.dataset.side}
    if(side)txt.forEach(function(e){e.style.width='430px';if(e.classList.contains('h'))e.style.fontSize=(e.dataset.fs0*0.72)+'px'});
    var minImg=fill&&!side?380:0,y=0;
    function wide(){return txt.some(function(e){return e.scrollWidth>e.offsetWidth+2})}
    for(var k=0;k<30;k++){
      y=null;fl.forEach(function(e){if(e===fill)return;if(y!==null&&+e.dataset.flow>1)e.style.top=(y+ +(e.dataset.gap||40))+'px';y=Math.max(y||0,e.offsetTop+e.offsetHeight)});
      if(y+(fill&&!side?(+fill.dataset.gap||50)+minImg:0)<=LIM&&!wide())break;
      if(txt.some(function(e){return parseFloat(e.style.fontSize)*0.94<e.dataset.fs0*0.5}))break;
      txt.forEach(function(e){e.style.fontSize=(parseFloat(e.style.fontSize)*0.94)+'px'});
    }
    document.body.dataset.over=(y+minImg>LIM||wide())?'1':'0';
    if(fill){var im=fill.querySelector('img');var top=side?side:y+(+fill.dataset.gap||50),h=LIM-top,w=side?480:920;
      var nw=im.naturalWidth||1,nh=im.naturalHeight||1,bar=fill.querySelector('.bar')?80:0,pad=fill.classList.contains('card')&&!bar?32:0;
      var sc=Math.min((w-pad)/nw,(h-bar-pad)/nh);var bw=Math.round(nw*sc)+pad,bh=Math.round(nh*sc)+bar+pad;
      if(!side&&!bar&&fill.classList.contains('card')&&bh<h){bh=Math.min(h,Math.max(bh,Math.min(h,bw*1.1)))}
      if(bar)bw=Math.max(bw,520);
      fill.style.top=top+'px';fill.style.height=Math.max(120,bh)+'px';fill.style.width=bw+'px';fill.style.left=(side?Math.round(1000-bw):Math.round(540-bw/2))+'px';
      if(side)q('img.st').forEach(function(s){s.dataset.off='1'});}
    var boxes=fl.concat(q('.tile')).map(function(e){return [e.offsetLeft,e.offsetTop,e.offsetLeft+e.offsetWidth,e.offsetTop+e.offsetHeight]});
    q('img.st').forEach(function(s){s.style.display='';if(s.dataset.off){s.style.display='none';return}var w=parseFloat(s.style.width),r=(s.naturalHeight||1)/(s.naturalWidth||1);
      function hit(){var a=[s.offsetLeft,s.offsetTop,s.offsetLeft+s.offsetWidth,s.offsetTop+s.offsetHeight];return boxes.some(function(b){return a[0]<b[2]-30&&a[2]>b[0]+30&&a[1]<b[3]-30&&a[3]>b[1]+30})}
      var fitBottom=function(){var mh=1235-s.offsetTop;if(s.offsetHeight>mh){var nw2=mh/r;s.style.width=nw2+'px';if(nw2<110)s.style.display='none'}};fitBottom();
      if(!hit())return; if(s.offsetTop>300){var t=y+30;s.style.top=t+'px';var mw=Math.min(w,(1215-t)/r);s.style.width=mw+'px';if(mw<110||hit())s.style.display='none'}else s.style.display='none'});
    document.body.dataset.fit='1';
  }
  window.__fit=fit;fit();if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fit);window.addEventListener('load',fit);
})();`;

  // Mistake checker. Works on slides and on a raw script. Returns [{slide, level:'fix'|'tip', msg}].
  const SPELLED = /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)\b/gi;
  const ASKS = /\b(comment|save|share|follow|dm|message me|click|tap|book|sign up|subscribe|download|grab|join|link in bio)\b/gi;
  const plain = t => String(t || "").replace(/\*+/g, "");
  const words = t => plain(t).split(/\s+/).filter(Boolean).length;
  const sentences = t => plain(t).split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/).filter(x => x.trim().length > 3);
  function avoidList(brand) { return String(((brand || {}).voice || {}).avoid || "").split(/[,\n]/).map(x => x.trim().toLowerCase()).filter(Boolean); }
  function slideText(s) { return [s.headline, s.sub, s.body, s.text, s.button, s.keyword, (s.items || []).join(". ")].filter(Boolean).join(" "); }
  function lint(slides, brand) {
    const out = [], av = avoidList(brand), add = (slide, level, msg) => out.push({ slide, level, msg });
    if (!slides || !slides.length) return [{ slide: 0, level: "fix", msg: "No slides yet." }];
    const first = slides[0];
    if (first.type !== "cover") add(1, "fix", "Slide 1 should be a cover with your hook.");
    else { const h = plain(first.headline); if (words(h) > 12) add(1, "fix", `Hook is ${words(h)} words. Aim for 12 or fewer so it reads in one glance.`);
      if (!/\d|\?|\byou|\bhow\b|\bwhy\b|\bstop\b|\bmistake|\bnever\b|\bthe one\b|\bwhat\b/i.test(h)) add(1, "tip", "Hook has no number, question or 'you'. Lead with the result or the problem."); }
    const asks = slides.map((s, i) => [s, i]).filter(([s]) => s.type === "cta" || s.type === "keyword");
    if (!asks.length) add(slides.length, "fix", "No call to action. End with one ask (a cta or keyword slide).");
    if (asks.length > 1) add(asks[1][1] + 1, "fix", `${asks.length} call-to-action slides. Keep one ask per post.`);
    if (asks.length && asks[asks.length - 1][1] !== slides.length - 1) add(asks[asks.length - 1][1] + 1, "tip", "Your ask isn't on the last slide.");
    asks.forEach(([s, i]) => { const m = (plain([s.headline, s.button, s.body].join(" ")).match(ASKS) || []).map(x => x.toLowerCase()); const u = [...new Set(m)]; if (u.length > 1) add(i + 1, "fix", `This ask has ${u.length} actions (${u.join(", ")}). Pick one.`); });
    slides.forEach((s, i) => {
      const n = i + 1, t = slideText(s), wc = words(t), lim = s.type === "cover" ? 25 : s.type === "list" ? 40 : 45;
      if (wc > lim) add(n, "fix", `${wc} words. Trim to about ${lim} or split into 2 slides.`);
      if (words(s.headline) > 12) add(n, "tip", `Headline is ${words(s.headline)} words. Shorter headlines read faster.`);
      if ((s.type === "point" || s.type === "screen") && sentences(s.body).length > 3) add(n, "tip", `Body has ${sentences(s.body).length} sentences. This may be more than one idea. Split it.`);
      if (s.type === "list" && (s.items || []).length > 5) add(n, "fix", "More than 5 list items. Only 5 fit.");
      const low = " " + plain(t).toLowerCase() + " ";
      av.forEach(w => { if (new RegExp("\\b" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(low)) add(n, "fix", `Uses "${w}" (on your never-use list).`); });
      const sp = plain(t).match(SPELLED); if (sp) add(n, "fix", `Numbers spelled out (${[...new Set(sp.map(x => x.toLowerCase()))].join(", ")}). Use digits.`);
    });
    return out;
  }
  function lintScript(text, brand) {
    const out = [], av = avoidList(brand), t = String(text || ""), add = (level, msg) => out.push({ slide: 0, level, msg });
    const paras = t.split(/\n\s*\n|\n(?=\s*(?:\d+[.)]|[-•*])\s)/).map(x => x.trim()).filter(Boolean);
    const wc = words(t), first = sentences(paras[0] || "")[0] || paras[0] || "";
    if (wc < 25) add("fix", "Very short script. Add the points you want each slide to make.");
    if (wc > 420) add("tip", `${wc} words is a lot for one carousel (10 slides of about 40 words is ~400). Expect cuts.`);
    if (words(first) > 18) add("fix", `Your opening line is ${words(first)} words. The hook should be one short line.`);
    else if (!/\d|\?|\byou|\bhow\b|\bwhy\b|\bstop\b|\bmistake|\bnever\b|\bwhat\b/i.test(first)) add("tip", "Opening line has no number, question or 'you'. Is it a hook?");
    const asks = [...new Set((plain(t).match(ASKS) || []).map(x => x.toLowerCase()))];
    if (!asks.length) add("tip", "No call to action in the script. I'll ask you for one.");
    if (asks.length > 1) add("tip", `More than one ask in the script (${asks.join(", ")}). The carousel will keep one.`);
    av.forEach(w => { if (new RegExp("\\b" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i").test(t)) add("fix", `Uses "${w}" (on your never-use list).`); });
    const sp = t.match(SPELLED); if (sp) add("fix", `Numbers spelled out (${[...new Set(sp.map(x => x.toLowerCase()))].join(", ")}). Use digits.`);
    paras.forEach((p, i) => { if (sentences(p).length > 4) add("tip", `Paragraph ${i + 1} has ${sentences(p).length} sentences. It may hold more than one idea.`); });
    return out;
  }
  function render(slide, ctx) {
    const b = ctx.brand, c = b.colors, look = ctx.look || b.look || "paper", i = ctx.index, total = ctx.total;
    b.__base = ctx.assetBase;
    const SZ = { "4:5": [1080, 1350], "3:4": [1080, 1440], "1:1": [1080, 1080] };
    const sizeKey = ctx.size || b.size || "4:5"; const [W, HH] = SZ[sizeKey] || SZ["4:5"];
    const k = HH < 1350 ? HH / 1350 : 1, ox = Math.round((W - 1080 * k) / 2), oy = HH > 1350 ? Math.round((HH - 1350) / 2) : 0;
    const type = slide.type || "point";
    const grid = look === "paper" && (slide.bg ? slide.bg === "grid" : i % 2 === 1);
    const dark = look === "bold" ? (type === "cta" || type === "keyword" || i % 3 === 0) : (type === "cta" || type === "keyword");
    const accentBg = look === "bold" && type === "cover";
    const bg = accentBg ? c.accent : dark ? c.ink : type === "quote" ? c.surface : c.paper;
    const fg = accentBg ? c.paper : dark ? c.paper : c.ink;
    const hf = `'${(b.fonts || {}).heading || "Georgia"}',serif`, bf = `'${(b.fonts || {}).body || "Helvetica"}',sans-serif`;
    const shadow = look === "paper" ? `14px 14px 0 ${dark ? c.accent2 : c.ink}` : look === "bold" ? `10px 10px 0 ${c.ink}` : "none";
    const border = look === "clean" ? `2px solid ${c.ink}` : `4px solid ${c.ink}`;
    const gridCss = grid ? `background-image:linear-gradient(${c.ink}1f 2px,transparent 2px),linear-gradient(90deg,${c.ink}1f 2px,transparent 2px);background-size:54px 54px;` : "";
    const hs = hsize(slide.headline);
    const pointNo = ctx.pointNo || i;
    const AN = ctx.anim && ctx.anim.cfg && ctx.anim.cfg.enabled && ctx.anim.mode !== "off" ? ctx.anim : null;
    const as = (kind, d) => AN ? animCss(AN.cfg[kind], d, AN.mode) : "";
    const bsz = (slide.body || "").length <= 140 ? 50 : (slide.body || "").length <= 230 ? 44 : 40;
    let flow = null;
    const style = `${fontCss(b)}
*{margin:0;padding:0;box-sizing:border-box}html,body{width:${W}px;height:${HH}px;overflow:hidden}
.c{position:absolute;left:${ox}px;top:${oy}px;width:1080px;height:1350px;transform:scale(${k});transform-origin:0 0}
.s{position:relative;width:${W}px;height:${HH}px;overflow:hidden;background:${bg};${gridCss}color:${fg};font-family:${bf}}
.h{font-family:${hf};line-height:1.02;letter-spacing:-.01em;color:${fg}}
.h i{font-style:italic;${(b.fonts || {}).headingStyle === "plain" ? "" : `color:${dark || accentBg ? c.soft : c.accent}`}}
.h b{${(b.fonts || {}).headingStyle === "plain" ? "font-weight:700" : `font-family:${bf};font-weight:800`}}
.body{line-height:1.38;font-weight:500}
.foot{position:absolute;bottom:58px;font-weight:800;font-size:28px;letter-spacing:.02em;z-index:9;color:${fg}}
.tile{position:absolute;left:80px;top:140px;width:150px;height:130px;background:${look === "bold" ? c.soft : c.accent2};border:${border};box-shadow:${shadow};display:flex;align-items:center;justify-content:center;font-family:${hf};font-size:96px;transform:rotate(-2deg);color:${c.ink};z-index:5}
.card{position:absolute;background:${c.paper};border:${border};box-shadow:${shadow};z-index:5;color:${c.ink}}
.bar{height:80px;background:${c.accent2};border-bottom:${border};display:flex;align-items:center;padding:0 30px;font-weight:800;font-size:36px;color:${c.ink}}
.tile,.h,.body,.card{--rot:0deg}
@keyframes a-rise{from{opacity:0;transform:translateY(70px) rotate(var(--rot))}to{opacity:1;transform:translateY(0) rotate(var(--rot))}}
@keyframes a-pop{0%{opacity:0;transform:scale(.3) rotate(var(--rot))}70%{opacity:1;transform:scale(1.1) rotate(var(--rot))}100%{opacity:1;transform:scale(1) rotate(var(--rot))}}
@keyframes a-slap{0%{opacity:0;transform:scale(1.8) rotate(calc(var(--rot) - 8deg))}60%{opacity:1;transform:scale(.95) rotate(var(--rot))}100%{opacity:1;transform:scale(1) rotate(var(--rot))}}
@keyframes a-flip{from{opacity:0;transform:perspective(900px) rotateX(90deg) rotate(var(--rot))}to{opacity:1;transform:perspective(900px) rotateX(0) rotate(var(--rot))}}
@keyframes a-swing{from{opacity:0;transform:translateX(-120px) rotate(calc(var(--rot) - 30deg))}to{opacity:1;transform:translateX(0) rotate(var(--rot))}}
@keyframes a-type{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes a-float{0%,100%{transform:translateY(0) rotate(var(--rot))}50%{transform:translateY(-16px) rotate(var(--rot))}}
.logo{position:absolute;right:80px;top:100px;max-height:90px;max-width:260px;z-index:7}`;
    let inner = "";
    const img = slide.image ? imgInfo(slide.image, ctx) : null;
    const F = f => ` data-f="${f}"`;
    const H = (x, y, w, extra = "", fl = 1) => `<div class="h"${F("headline")} data-flow="${fl}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;font-size:${hs}px;z-index:7;${extra}${as("headline", .25)}">${md(slide.headline)}</div>`;
    const IMG = (fl, gap, frame, side) => !img ? "" : img.shot
      ? `<div data-fill data-flow="${fl}" data-gap="${gap}"${side ? ` data-side="${side}"` : ""} style="position:absolute;left:80px;top:700px;width:920px;z-index:6;${as("text", .7)}"><img data-im src="${img.url}" style="display:block;width:100%;height:100%;object-fit:contain"></div>`
      : `<div data-fill data-flow="${fl}" data-gap="${gap}"${side && !frame ? ` data-side="${side}"` : ""} class="card" style="left:80px;top:700px;width:920px;padding:${frame ? "0" : "16px"};background:#fff;--rot:${frame ? 0 : (i % 2 ? 1.5 : -1.5)}deg;transform:rotate(var(--rot));${as("text", .7)}">${frame ? `<div class="bar">${esc(slide.title || "")}</div>` : ""}<img data-im src="${img.url}" style="display:block;width:100%;height:${frame ? "calc(100% - 80px)" : "100%"};object-fit:cover"></div>`;
    const num = look === "clean" ? `<div style="position:absolute;left:78px;top:92px;font-family:${hf};font-size:150px;line-height:1;color:transparent;-webkit-text-stroke:3px ${c.accent};z-index:3">${esc(slide.n || pointNo)}</div>` : `<div class="tile" style="--rot:-2deg;transform:rotate(var(--rot));${as("headline", 0)}">${esc(slide.n || pointNo)}</div>`;
    if (type === "cover") {
      inner += `<div class="h"${F("headline")} data-flow="1" style="position:absolute;left:80px;top:${img ? 190 : 230}px;width:920px;font-size:${Math.min(hs + 18, 150) - (img ? 22 : 0)}px;z-index:7">${md(slide.headline)}</div>`;
      if (slide.sub) inner += `<div class="card"${F("sub")} data-flow="2" data-gap="${img ? 40 : 60}" style="${as("text", .7)}left:80px;top:760px;width:${img ? 880 : 600}px;padding:30px 40px;font-weight:800;font-size:${img ? 38 : 44}px;line-height:1.2;--rot:-2deg;transform:rotate(var(--rot))">${md(slide.sub)}</div>`;
      inner += IMG(3, 50, false, 200);
      if (b.logo) inner += `<img class="logo" src="${ctx.assetBase}/assets/${b.logo}" style="top:80px">`;
    } else if (type === "point") {
      const ht = look === "clean" ? 300 : 320;
      inner += num + H(80, ht, 920) + (slide.body ? `<div class="body"${F("body")} data-flow="2" data-gap="44" style="position:absolute;left:80px;top:${ht + 200}px;width:880px;font-size:${img ? Math.min(bsz, 44) : bsz}px;z-index:7;${as("text", .7)}">${md(slide.body)}</div>` : "") + IMG(3, 50, false, 140);
    } else if (type === "list") {
      const items = (slide.items || []).slice(0, 6);
      inner += H(80, 110, 920) + `<div class="card" data-flow="2" data-gap="60" style="${as("text", .7)}left:80px;top:440px;width:880px;padding-bottom:.6em;font-size:44px"><div class="bar"${F("title")} style="font-size:.82em">${esc(slide.title || "checklist")}</div>${items.map((t, k) => `<div style="display:flex;gap:.6em;align-items:center;padding:.45em 40px;font-weight:600"><span style="width:1em;height:1em;border:4px solid ${c.ink};flex:none;background:#fff"></span><span data-f="items" data-k="${k}">${md(t)}</span></div>`).join("")}</div>`;
    } else if (type === "screen") {
      inner += H(80, 110, 920) + (img ? (slide.body ? `<div class="body"${F("body")} data-flow="2" data-gap="36" style="position:absolute;left:80px;top:400px;width:880px;font-size:40px;z-index:7">${md(slide.body)}</div>` : "") + IMG(3, 50, !img.shot, 110)
        : `<div class="card" data-flow="2" data-gap="60" style="${as("text", .7)}left:80px;top:440px;width:880px;min-height:560px;font-size:42px"><div class="bar"${F("title")} style="font-size:36px">${esc(slide.title || "prompt")}</div><div${F("body")} style="padding:40px;line-height:1.4;font-weight:500">${md(slide.body || "")}</div></div>`);
    } else if (type === "quote") {
      inner += `<div class="card" data-flow="1" style="${as("text", .7)}left:110px;top:210px;width:860px;padding:70px 60px;min-height:520px;font-size:${String(slide.text || "").length > 70 ? 66 : 80}px"><div class="h"${F("text")} style="font-size:1em;font-style:italic">${md(slide.text || slide.headline)}</div><div${F("by")} style="margin-top:50px;font-family:${bf};font-weight:800;font-size:36px">${esc(slide.by || "")}</div></div>`;
    } else if (type === "keyword") {
      inner += H(80, 330, 920) + `<div class="card"${F("keyword")} data-flow="2" data-gap="50" style="${as("text", .7)}left:80px;top:700px;padding:26px 60px;background:${c.accent};color:${c.paper};font-family:${hf};font-size:120px;font-weight:700;--rot:-2deg;transform:rotate(var(--rot));border-color:${c.ink}">${esc(slide.keyword || "KEYWORD")}</div>` + (slide.body ? `<div class="body"${F("body")} data-flow="3" data-gap="60" style="position:absolute;left:80px;top:1010px;width:880px;font-size:44px;z-index:7">${md(slide.body)}</div>` : "");
    } else if (type === "cta") {
      inner += H(80, 420, 900) + (slide.button ? `<div class="card"${F("button")} data-flow="2" data-gap="70" style="${as("text", .7)}left:80px;top:880px;width:800px;padding:36px 44px;font-weight:800;font-size:44px;line-height:1.3;color:${c.ink}">${esc(slide.button)}</div>` : "") + IMG(3, 50, false);
      if (b.logo) inner += `<img class="logo" src="${ctx.assetBase}/assets/${b.logo}" style="left:80px;right:auto;top:100px">`;
    }
    // A built-in icon (0.59.0) for a point or ask slide with no picture: top right, in the accent color.
    const ic = !img && (type === "point" || type === "cta") ? (slide.iconSvg || (slide.icon && g.CI ? g.CI.svg(slide.icon) : "")) : "";
    if (ic) inner += `<div class="ic" style="position:absolute;right:80px;top:${type === "cta" ? 120 : 110}px;width:170px;height:170px;color:${dark || accentBg ? c.soft : c.accent};z-index:6;${as("stickers", .9)}">${ic.replace("<svg ", '<svg style="width:100%;height:100%" ')}</div>`;
    const foot = `<div class="foot" style="left:80px">${esc((b.handle || "").toUpperCase())}</div><div class="foot" style="right:80px">${i} / ${total}</div>`;
    return `<!doctype html><html><head><meta charset="utf-8"><style>${style}</style></head><body><div class="s"><div class="c" data-lim="1225">${stickers(Object.assign({}, ctx, { as, hasImage: !!img, hasIcon: !!ic, text: slideText(slide) }), type, i, flow)}${inner}${foot}</div></div><script>${FIT}</script></body></html>`;
  }
  g.CS = { render, md, esc, lint, lintScript, words, plain, sentences };
})(typeof window !== "undefined" ? window : globalThis);
