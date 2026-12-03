// Added by By Mel Ross (0.59.0). Optional companion app: Unmess Posts, a separate app on this computer that turns a reel into a
// carousel. The editor asks it "are you there?" through this server (no browser cross-site request), and only when it answers
// as Unmess Posts does the Edit page show a "Make a carousel" button. When it isn't running, nothing shows and nothing is logged.
// Plain Node, no dependencies. Nothing about the reel is sent: the check is a GET to <url>/api/health, and the button is a link.
import http from "node:http";
import https from "node:https";
import path from "node:path";

export const POSTS_DEFAULT = "http://localhost:4310";

// The address from UNMESS_POSTS_URL (default http://localhost:4310), without a trailing slash, or null when it isn't an http(s) address.
export function postsBase(env = process.env) {
  const raw = String((env && env.UNMESS_POSTS_URL) || "").trim() || POSTS_DEFAULT;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return (u.origin + u.pathname).replace(/\/+$/, "");
  } catch { return null; }
}

// The link the button opens: <url>/?reel=<the reel's folder, as an absolute path>.
export const carouselLink = (base, reelDir) => `${base}/?reel=${encodeURIComponent(path.resolve(reelDir))}`;

// One short GET. Its own agent, so a proxy set for the rest of the computer (HTTP_PROXY) never sees a call to this computer.
function getJSON(url, timeoutMs) {
  return new Promise((resolve) => {
    let u; try { u = new URL(url); } catch { return resolve(null); }
    const mod = u.protocol === "https:" ? https : http;
    let done = false; const end = (v) => { if (!done) { done = true; resolve(v); } };
    const req = mod.get(u, { agent: false, timeout: timeoutMs, headers: { accept: "application/json" } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return end(null); }
      const parts = []; let n = 0;
      res.on("data", (c) => { n += c.length; if (n > 1e4) { req.destroy(); end(null); } else parts.push(c); });
      res.on("end", () => { try { end(JSON.parse(Buffer.concat(parts).toString("utf8"))); } catch { end(null); } });
      res.on("error", () => end(null));
    });
    req.on("timeout", () => { req.destroy(); end(null); });
    req.on("error", () => end(null));
    setTimeout(() => { req.destroy(); end(null); }, timeoutMs + 100).unref();
  });
}

// true only when <base>/api/health answers {"app":"unmess-posts","ok":true}. Any other app, a refusal or a timeout: false.
export async function checkPosts(base, { timeoutMs = 800, get = getJSON } = {}) {
  if (!base) return false;
  const j = await get(`${base}/api/health`, timeoutMs);
  return !!(j && typeof j === "object" && j.app === "unmess-posts" && j.ok === true);
}

// What the page needs: { link } when Unmess Posts is running, else null. Remembered for a few seconds so reloads don't re-ask.
export function postsWatcher(reelDir, { env = process.env, ttlMs = 15000, check = checkPosts } = {}) {
  let last = { at: 0, val: null, pending: null };
  return async function posts() {
    const base = postsBase(env);
    if (!base) return null;
    if (Date.now() - last.at < ttlMs) return last.val;
    if (!last.pending) last.pending = Promise.resolve().then(() => check(base)).catch(() => false).then((ok) => { last = { at: Date.now(), val: ok ? { link: carouselLink(base, reelDir) } : null, pending: null }; return last.val; });
    return last.pending;
  };
}
