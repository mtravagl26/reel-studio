// Added by By Mel Ross (0.59.0). The optional Unmess Posts companion app: the health check, the carousel link, and the
// Edit page's /api/companion, which shows "Make a carousel" only when the app answers on this computer.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { skill, tmp } from "./reel-helpers.mjs";
import { POSTS_DEFAULT, carouselLink, checkPosts, postsBase, postsWatcher } from "../skills/3-editing/reel-editor/review/companion.mjs";

const review = path.join(skill, "review");

/** A stand-in app on a free port that answers /api/health with `body` (a string). Returns its base URL and a close(). */
function fakeApp(body, status = 200) {
  return new Promise((resolve) => {
    const hits = [];
    const s = http.createServer((req, res) => { hits.push(req.url); res.writeHead(status, { "Content-Type": "application/json" }); res.end(body); });
    s.listen(0, "127.0.0.1", () => resolve({ base: `http://127.0.0.1:${s.address().port}`, hits, close: () => new Promise((r) => s.close(r)) }));
  });
}
/** A port nothing listens on. */
function closedPort() {
  return new Promise((resolve) => { const s = http.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
}

test("companion: UNMESS_POSTS_URL sets the address, http://localhost:4310 when unset, nothing for a non-web address", () => {
  assert.equal(postsBase({}), POSTS_DEFAULT);
  assert.equal(POSTS_DEFAULT, "http://localhost:4310");
  assert.equal(postsBase({ UNMESS_POSTS_URL: "  " }), POSTS_DEFAULT);
  assert.equal(postsBase({ UNMESS_POSTS_URL: "http://127.0.0.1:5000/" }), "http://127.0.0.1:5000");
  assert.equal(postsBase({ UNMESS_POSTS_URL: "https://posts.example.test/app/" }), "https://posts.example.test/app");
  assert.equal(postsBase({ UNMESS_POSTS_URL: "file:///etc/passwd" }), null);
  assert.equal(postsBase({ UNMESS_POSTS_URL: "not a url" }), null);
});

test("companion: the carousel link carries the reel folder as an absolute, encoded path", () => {
  const dir = "/Users/someone/Movies/My Reels/r1 & more?#";
  assert.equal(carouselLink("http://localhost:4310", dir), "http://localhost:4310/?reel=" + encodeURIComponent(dir));
  assert.equal(new URL(carouselLink("http://localhost:4310", dir)).searchParams.get("reel"), dir, "Unmess Posts reads back the exact path");
  assert.equal(new URL(carouselLink("http://localhost:4310", "relative/r2")).searchParams.get("reel"), path.resolve("relative/r2"));
});

test("companion: the health check is yes only for Unmess Posts saying ok; not running, another app or a bad answer is no", async () => {
  const good = await fakeApp(JSON.stringify({ app: "unmess-posts", ok: true }));
  const other = await fakeApp(JSON.stringify({ app: "something-else", ok: true }));
  const notOk = await fakeApp(JSON.stringify({ app: "unmess-posts", ok: false }));
  const html = await fakeApp("<!doctype html><p>hello</p>");
  const err = await fakeApp(JSON.stringify({ app: "unmess-posts", ok: true }), 500);
  try {
    assert.equal(await checkPosts(good.base), true, "healthy");
    assert.deepEqual(good.hits, ["/api/health"], "asks the health address and nothing else");
    assert.equal(await checkPosts(`http://127.0.0.1:${await closedPort()}`), false, "not running");
    assert.equal(await checkPosts(other.base), false, "another app on that port");
    assert.equal(await checkPosts(notOk.base), false, "Unmess Posts saying it isn't ready");
    assert.equal(await checkPosts(html.base), false, "a web page, not JSON");
    assert.equal(await checkPosts(err.base), false, "an error status");
    assert.equal(await checkPosts(null), false, "no address");
    // a server that never answers: gives up after the timeout
    const slow = http.createServer(() => {}); await new Promise((r) => slow.listen(0, "127.0.0.1", r));
    const t0 = Date.now(); assert.equal(await checkPosts(`http://127.0.0.1:${slow.address().port}`, { timeoutMs: 200 }), false, "no answer in time");
    assert.ok(Date.now() - t0 < 2000, "gave up quickly"); slow.closeAllConnections(); slow.close();
  } finally { for (const a of [good, other, notOk, html, err]) await a.close(); }
});

test("companion: the watcher asks once, remembers the answer for a while, and gives the link only when the app is there", async () => {
  let calls = 0, up = true;
  const w = postsWatcher("/reels/r1", { env: { UNMESS_POSTS_URL: "http://localhost:4999" }, ttlMs: 60000, check: async (b) => { calls++; assert.equal(b, "http://localhost:4999"); return up; } });
  assert.deepEqual(await w(), { link: "http://localhost:4999/?reel=" + encodeURIComponent("/reels/r1") });
  up = false; assert.ok(await w(), "remembered"); assert.equal(calls, 1);
  const down = postsWatcher("/reels/r1", { env: {}, ttlMs: 0, check: async () => { throw new Error("boom"); } });
  assert.equal(await down(), null, "a failing check is a no, not an error");
  assert.equal(await postsWatcher("/r", { env: { UNMESS_POSTS_URL: "ftp://x" } })(), null);
});

test("Edit page: /api/companion gives the carousel link only when Unmess Posts answers, and stays quiet when it does not", async () => {
  const app = await fakeApp(JSON.stringify({ app: "unmess-posts", ok: true }));
  const dir = tmp("companion"), home = path.join(dir, "reels"), reel = path.join(home, "r 1");
  fs.mkdirSync(path.join(reel, "review_db", "reel"), { recursive: true });
  fs.writeFileSync(path.join(home, "brand.json"), JSON.stringify({ colors: {} }));
  fs.writeFileSync(path.join(reel, "review_db", "reel", "current.json"), JSON.stringify({ title: "t", words: [] }));
  const start = async (env) => {
    const port = 20000 + Math.floor(Math.random() * 20000);
    const p = spawn("node", [path.join(review, "studio-server.mjs"), reel, "--port", String(port)], { env: { ...process.env, REELS_HOME: home, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
    for (let i = 0; i < 60 && !/Unmess Reels for/.test(out); i++) await new Promise((r) => setTimeout(r, 100));
    return { p, port, out: () => out };
  };
  // plain http with its own agent, so a proxy set on this computer can't answer for the test server
  const get = (port, u, host) => new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port, path: u, agent: false, headers: host ? { host } : {} }, (res) => { let b = ""; res.on("data", (c) => (b += c)); res.on("end", () => resolve({ status: res.statusCode, body: b })); }).on("error", reject);
  });
  const on = await start({ UNMESS_POSTS_URL: app.base });
  const off = await start({ UNMESS_POSTS_URL: `http://127.0.0.1:${await closedPort()}` });
  try {
    const a = await get(on.port, "/api/companion");
    assert.equal(a.status, 200);
    assert.deepEqual(JSON.parse(a.body), { ok: true, posts: { link: `${app.base}/?reel=${encodeURIComponent(reel)}` } });
    assert.deepEqual(app.hits, ["/api/health"]);
    const b = await get(off.port, "/api/companion");
    assert.equal(b.status, 200, "no app is not an error, so the page logs nothing");
    assert.deepEqual(JSON.parse(b.body), { ok: true, posts: null });
    assert.doesNotMatch(off.out(), /ECONNREFUSED|health/i, "nothing printed when the app isn't there");
    const page = (await get(on.port, "/studio")).body;
    assert.match(page, /id="tocarousel"[^>]*hidden>Make a carousel</, "the button is on the page, hidden until the app answers");
  } finally { on.p.kill(); off.p.kill(); await app.close(); }
});
