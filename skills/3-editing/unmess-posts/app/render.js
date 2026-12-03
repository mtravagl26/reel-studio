// Added by By Mel Ross (0.59.0). Unmess Posts: pages to PNG, PDF and video frames in one headless Chrome. Used by
// server.js and cli.js. Chrome is found by config.js (CHROME to override).
const fs = require("fs"), path = require("path"), os = require("os"), { execFile, spawn } = require("child_process");
const CFG = require("./config.js"), chromePath = CFG.chromePath;
function pdfFromPngs(pngs, w, h, out) { const html = `<!doctype html><html><head><style>@page{size:${w}px ${h}px;margin:0}html,body{margin:0;padding:0}img{display:block;width:${w}px;height:${h}px;page-break-after:always;break-after:page}</style></head><body>${pngs.map(f => `<img src="file://${encodeURI(f)}">`).join("")}</body></html>`; const hf = path.join(path.dirname(pngs[0]), "_pdf.html"); fs.writeFileSync(hf, html); return new Promise(r => execFile(chromePath(), ["--headless=new", "--disable-gpu", "--allow-file-access-from-files", `--user-data-dir=${path.join(os.tmpdir(), "unmess-posts-chrome-pdf")}`, "--no-pdf-header-footer", "--virtual-time-budget=8000", `--print-to-pdf=${out}`, "file://" + encodeURI(hf)], { timeout: 120000, env: Object.assign({}, process.env, { HOME: os.userInfo().homedir }) }, () => { fs.rmSync(hf, { force: true }); r(fs.existsSync(out)); })); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Chrome runs with the real home folder (tests give the server a made-up HOME; Chrome on a Mac stalls without its own).
// One headless Chrome over its DevTools pipe; used for stills and for animation frames.
async function withChrome(w, h, fn) {
  const proc = spawn(chromePath(), ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--remote-debugging-pipe", `--user-data-dir=${path.join(os.tmpdir(), `unmess-posts-cdp-${process.pid}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`)}`, `--window-size=${w},${h}`, "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], env: Object.assign({}, process.env, { HOME: os.userInfo().homedir }) });
  try {
    const to = proc.stdio[3], from = proc.stdio[4]; let buf = "", id = 0; const pend = {};
    from.on("data", d => { buf += d.toString(); let k; while ((k = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, k)); buf = buf.slice(k + 1); if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; } } });
    const cdp = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; pend[i] = r; to.write(JSON.stringify({ id: i, method, params, sessionId }) + "\0"); });
    await sleep(1200);
    const ct = await cdp("Target.createTarget", { url: "about:blank" }); if (!ct.result) throw new Error("Chrome did not start");
    const sid = (await cdp("Target.attachToTarget", { targetId: ct.result.targetId, flatten: true })).result.sessionId;
    await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }, sid); await cdp("Page.enable", {}, sid);
    return await fn((m, p) => cdp(m, p, sid));
  } finally { proc.kill(); }
}
// Waits for THIS page (not the one before it: navigation is not instant) to load and fit its text. 0.59.0.
const WAIT_FIT = url => "new Promise(r=>{let n=0;(function w(){if((location.href===" + JSON.stringify(url) + "&&document.readyState==='complete'&&document.body&&document.body.dataset.fit)||n++>80){document.fonts.ready.then(()=>{window.__fit&&window.__fit();setTimeout(r,250)})}else setTimeout(w,100)})()})";
// The evaluation can land while the old page is being replaced; then it is tried again.
async function waitFit(cdp, url) { for (let k = 0; k < 4; k++) { const r = await cdp("Runtime.evaluate", { expression: WAIT_FIT(url), awaitPromise: true, returnByValue: true }); if (r && r.result && !r.error && !r.result.exceptionDetails) return; await sleep(300); } }
async function renderFrames(url, w, h, times, dir) {
  return withChrome(w, h, async cdp => {
    await cdp("Page.navigate", { url }); await sleep(1800);
    await waitFit(cdp, url);
    let n = 0;
    for (const t of times) { await cdp("Runtime.evaluate", { expression: `document.documentElement.style.setProperty('--t','${t}s')` }); const r = await cdp("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(dir, `f-${String(++n).padStart(4, "0")}.png`), Buffer.from(r.result.data, "base64")); }
  });
}
// Renders slide pages to PNG: waits for fonts, pictures and the fit script before each capture.
async function renderStills(jobs, w, h) {
  return withChrome(w, h, async cdp => {
    for (const jb of jobs) {
      await cdp("Page.navigate", { url: jb.url }); await sleep(600);
      await waitFit(cdp, jb.url);
      const r = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }); fs.writeFileSync(jb.out, Buffer.from(r.result.data, "base64"));
    }
  });
}
module.exports = { pdfFromPngs, withChrome, renderFrames, renderStills, sleep, waitFit };
