// Added by By Mel Ross (0.59.0). Shared helpers for the Unmess Posts tests: a stand-in Claude CLI, a made-up reel folder,
// a server on a free port with its own home folder, and a headless Chrome driven over its DevTools pipe.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("..", import.meta.url));
export const app = path.join(root, "skills", "3-editing", "unmess-posts", "app");
export const has = (bin, args = ["-version"]) => { try { return spawnSync(bin, args, { stdio: "ignore" }).status === 0; } catch { return false; } };
export const chrome = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].filter(Boolean).find((p) => fs.existsSync(p));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A fresh home folder (the server only opens reels inside the home folder, so tests use their own). */
export function fakeHome() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "unmess-posts-home-")));
  fs.mkdirSync(path.join(home, "reels"), { recursive: true });
  return home;
}

/**
 * A stand-in for `claude -p`: reads the prompt on stdin and answers as MOCK_CLAUDE says.
 * "ok" answers slides (one with a "visual" hint), a single post (stat) and 4 stories, the stories written the way Claude writes them (a 2-line poll question, an ask with
 * its own body line); "signin" fails like a signed-out CLI; "warn-only" prints only the sign-in-ends warning and fails.
 */
export function mockClaude(dir) {
  const f = path.join(dir, "claude");
  const answer = {
    slides: [
      { type: "cover", headline: "Close your *books* in **15 minutes** a week", sub: "A Friday habit for small teams." },
      { type: "point", headline: "**Reconcile** every Friday", body: "15 minutes a week beats a full day at month end.", visual: "calendar" },
      { type: "list", headline: "Your Friday *checklist*", title: "checklist", items: ["Match the bank feed", "Flag anything over $500", "File every receipt"] },
      { type: "point", headline: "Flag the **odd ones** first", body: "Anything over $500 gets a note while you still remember it." },
      { type: "cta", headline: "**Save** this for month end", button: "Save this post" },
    ],
    single: { layout: "stat", kicker: "Friday close", stat: "15 min", label: "a week keeps your books current", headline: "Small and steady beats *one big day*.", visual: "" },
    stories: [
      { type: "teaser", kicker: "New reel", headline: "Fifteen minutes on Friday saves a whole day at month end." },
      { type: "point", kicker: "Remember", headline: "Reconcile every Friday, not once a month." },
      { type: "poll", kicker: "Quick poll", headline: "Do you reconcile your books every single week, or do you wait for month end?", options: "Every week / Month end" },
      { type: "ask", kicker: "Before you go", headline: "Save this for your next Friday close", body: "It takes 15 minutes. Set a reminder now and future you will thank you." },
    ],
  };
  const src = `#!/usr/bin/env node
if (process.argv[2] === "auth") { process.stdout.write(JSON.stringify({ loggedIn: (process.env.MOCK_CLAUDE || "ok") !== "signin" })); process.exit(0); }
let input = ""; process.stdin.on("data", (d) => (input += d)); process.stdin.on("end", () => {
  const mode = process.env.MOCK_CLAUDE || "ok";
  if (process.env.MOCK_CLAUDE_LOG) require("fs").appendFileSync(process.env.MOCK_CLAUDE_LOG, JSON.stringify({ args: process.argv.slice(2), bytes: input.length, stories: input.includes("STORIES") }) + "\\n");
  if (mode === "signin") { process.stderr.write("Invalid API key · Please run /login\\n"); process.exit(1); }
  if (mode === "warn-only") { process.stderr.write("Warning: this sign-in ends soon. Run claude auth login before then.\\n"); process.exit(1); }
  process.stderr.write("Warning: this sign-in ends soon. Run claude auth login before then.\\n");
  process.stdout.write("Here you go:\\n\`\`\`json\\n" + ${JSON.stringify(JSON.stringify(answer))} + "\\n\`\`\`\\n");
});
`;
  fs.writeFileSync(f, src, { mode: 0o755 });
  return f;
}

/** A finished reel folder like the reel editor leaves: final.mp4 (6 s, upright, with sound) and transcript.json words. */
export function fakeReel(home, name = "2026-12-01-friday-close") {
  const dir = path.join(home, "reels", name);
  fs.mkdirSync(dir, { recursive: true });
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=540x960:r=30:d=6", "-f", "lavfi", "-i", "sine=d=6", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(dir, "final.mp4")]);
  if (r.status !== 0) throw new Error("ffmpeg could not make the test reel");
  const text = "Um, closing your books takes fifteen minutes a week. You know, most small teams wait for month end. Then it takes a whole day. So reconcile every Friday. Match the bank feed. Flag anything over five hundred dollars. File every receipt. Save this for your next Friday close.";
  let t = 0.2; const words = text.split(" ").map((w) => { const x = { text: w, start: +t.toFixed(2), end: +(t + 0.17).toFixed(2) }; t += /[.!?]$/.test(w) ? 0.2 : 0.18; return x; });
  fs.writeFileSync(path.join(dir, "transcript.json"), JSON.stringify({ words }));
  fs.writeFileSync(path.join(dir, "reel.json"), JSON.stringify({ title: "Friday close" }));
  return dir;
}

/** Start app/server.js on a free port with its own home; resolves with { port, base, stop, env }. */
export async function startServer({ home, env = {} } = {}) {
  const port = await new Promise((r) => { const s = http.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
  const fullEnv = { ...process.env, HOME: home, REELS_HOME: path.join(home, "reels"), UNMESS_POSTS_HOME: path.join(home, "posts-data"), UNMESS_EXPORT_DIR: path.join(home, "exports"), PORT: String(port), NO_PROXY: "*", no_proxy: "*", HTTP_PROXY: "", HTTPS_PROXY: "", NODE_USE_ENV_PROXY: "", ...env };
  const pr = spawn(process.execPath, [path.join(app, "server.js")], { env: fullEnv, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; pr.stdout.on("data", (d) => (log += d)); pr.stderr.on("data", (d) => (log += d));
  for (let k = 0; k < 100 && !/Unmess Posts: http/.test(log); k++) await sleep(50);
  if (!/Unmess Posts: http/.test(log)) { pr.kill(); throw new Error("server did not start: " + log); }
  return { port, base: `http://localhost:${port}`, env: fullEnv, log: () => log, stop: () => new Promise((r) => { pr.once("exit", r); pr.kill(); }) };
}

/** A plain HTTP request that never goes through a proxy. */
export function req(port, p, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: "127.0.0.1", port, path: p, method, headers: { Host: `localhost:${port}`, ...headers } }, (res) => {
      let data = ""; res.on("data", (d) => (data += d)); res.on("end", () => { let j = null; try { j = JSON.parse(data); } catch {} resolve({ status: res.statusCode, headers: res.headers, text: data, json: j }); });
    });
    r.on("error", reject); if (body != null) r.write(typeof body === "string" ? body : JSON.stringify(body)); r.end();
  });
}

/** Headless Chrome over --remote-debugging-pipe. Returns { ev, nav, shot, close }. */
export async function browser(w = 1440, h = 1000) {
  const pr = spawn(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-proxy-server", "--remote-debugging-pipe", `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), "unmess-posts-chrome-"))}`, `--window-size=${w},${h}`, "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const to = pr.stdio[3], from = pr.stdio[4]; let buf = "", id = 0; const pend = {}, logs = [];
  from.on("data", (d) => { buf += d; let k; while ((k = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, k)); buf = buf.slice(k + 1); if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; } if (m.method === "Runtime.exceptionThrown") logs.push(JSON.stringify(m.params.exceptionDetails).slice(0, 400)); } });
  let sid; const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; to.write(JSON.stringify({ id: i, method, params, sessionId: sid }) + "\0"); });
  await sleep(1000);
  const t = await send("Target.createTarget", { url: "about:blank" }); sid = (await send("Target.attachToTarget", { targetId: t.result.targetId, flatten: true })).result.sessionId;
  await send("Runtime.enable"); await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const ev = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(expression.slice(0, 80) + " -> " + JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result?.result?.value; };
  const waitFor = async (expression, s = 60) => { for (let k = 0; k < s * 4; k++) { try { if (await ev(expression)) return true; } catch {} await sleep(250); } return false; };
  const nav = async (url) => { await send("Page.navigate", { url }); await sleep(800); await waitFor("document.readyState==='complete'", 20); };
  const shot = async (file, sw = w, sh = h) => { await send("Emulation.setDeviceMetricsOverride", { width: sw, height: sh, deviceScaleFactor: 1, mobile: false }); await sleep(400); const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(file, Buffer.from(r.result.data, "base64")); };
  return { ev, waitFor, nav, shot, logs, close: () => pr.kill() };
}
