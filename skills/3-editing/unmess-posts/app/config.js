// Added by By Mel Ross (0.60.0). Unmess Posts: where things live, which tools are on this computer, and safe paths.
// Every location can be set with an environment variable; none of the defaults point at anyone's own folders.
const fs = require("fs"), path = require("path"), os = require("os"), { execFile } = require("child_process");
const HOME = os.homedir();
// Optional local.json beside this file: {"env": {"NAME": "value"}} sets defaults for this computer only (never shipped;
// an environment variable that is already set wins). "~/" at the start of a value means the home folder.
(function localDefaults() {
  const f = path.join(__dirname, "local.json");
  if (!fs.existsSync(f)) return;
  try { const env = JSON.parse(fs.readFileSync(f, "utf8")).env || {}; for (const [k, v] of Object.entries(env)) if (process.env[k] == null) process.env[k] = String(v).replace(/^~(?=$|\/)/, HOME); }
  catch (e) { console.error("local.json ignored: " + e.message); }
})();
const reelsHome = () => process.env.REELS_HOME || path.join(HOME, "reels");
// Brands, working renders and the compiled Mac helpers. Default: ~/reels/posts (beside the reel editor's own workspace).
const dataDir = () => path.resolve(process.env.UNMESS_POSTS_HOME || path.join(reelsHome(), "posts"));
// Finished PNGs, PDFs and videos. Default: ~/reels/posts/exports. Point it at any folder, a synced one included.
const exportDir = () => path.resolve(process.env.UNMESS_EXPORT_DIR || path.join(dataDir(), "exports"));
const tilde = p => (p === HOME || String(p).startsWith(HOME + path.sep)) ? "~" + String(p).slice(HOME.length) : p;
const exists = f => { try { return fs.existsSync(f); } catch { return false; } };

// true when f is base itself or below it (after resolving "..").
function inside(base, f) { const b = path.resolve(base), r = path.resolve(f); return r === b || r.startsWith(b + path.sep); }
// A path below base for a request path; anything that climbs out maps to a file that does not exist.
function within(base, rel) { const f = path.resolve(base, "." + path.sep + String(rel || "")); return inside(base, f) && f !== path.resolve(base) ? f : path.join(base, "__nope__"); }

function onPath(name) {
  for (const d of String(process.env.PATH || "").split(path.delimiter).filter(Boolean)) { const f = path.join(d, name); if (exists(f)) return f; }
  return null;
}
function chromePath() {
  const c = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].filter(Boolean);
  return c.find(exists) || onPath("google-chrome") || onPath("chromium") || null;
}
// The Claude Code CLI: CLAUDE_BIN, then PATH, then the places its installers use.
function claudePath() {
  if (process.env.CLAUDE_BIN) return exists(process.env.CLAUDE_BIN) ? process.env.CLAUDE_BIN : null;
  return onPath("claude") || [path.join(HOME, ".claude/local/claude"), path.join(HOME, ".local/bin/claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude"].find(exists) || null;
}
const CLAUDE_SIGNIN = "Claude isn't signed in: run `claude auth login`, or continue without AI.";
// `claude auth status` answers {"loggedIn": true|false}. true / false, or null when it can't tell (older CLI): then the
// draft itself is tried and a sign-in failure is reported then. Remembered for a minute.
let signedCache = { at: 0, bin: "", v: null };
function claudeSignedIn(bin) {
  if (signedCache.bin === bin && Date.now() - signedCache.at < 60000) return Promise.resolve(signedCache.v);
  return new Promise(r => execFile(bin, ["auth", "status"], { timeout: 8000 }, (e, out) => {
    let v = null; try { const j = JSON.parse(String(out || "")); if (typeof j.loggedIn === "boolean") v = j.loggedIn; } catch {}
    if (v === null && /not (logged|signed) in/i.test(String(out || "") + (e && e.message || ""))) v = false;
    signedCache = { at: Date.now(), bin, v }; r(v);
  }));
}
const CLAUDE_MISSING = "Claude Code isn't installed on this computer (no `claude` command found). Install it, or continue without AI.";
// Turn a failed `claude -p` into one plain line and a code the page can act on.
// Warning lines (for example "this sign-in ends between ...") are not the failure, so they are left out first.
const withoutWarnings = msg => String(msg || "").split("\n").filter(l => !/^\s*warning\b/i.test(l)).join("\n").trim();
function claudeErrorCode(msg) {
  const m = withoutWarnings(msg);
  if (/not (logged|signed) in|log ?in|sign ?in|auth(enticat|oriz)|unauthori[sz]ed|\b401\b|invalid api key|api key|oauth|token (has )?expired|credential/i.test(m)) return "signin";
  if (/rate limit|usage limit|\b429\b|overloaded|quota/i.test(m)) return "limit";
  return "failed";
}
function claudeErrorText(msg) {
  const code = claudeErrorCode(msg);
  if (code === "signin") return CLAUDE_SIGNIN;
  if (code === "limit") return "Claude is busy or out of usage for now. Try again later, or continue without AI.";
  return "Claude didn't finish (" + (withoutWarnings(msg) || "no answer came back").replace(/\s+/g, " ").slice(0, 200) + "). Try again, or continue without AI.";
}
// Mac-only helpers (Apple Vision) are compiled from their .swift file on first use. Elsewhere they report why not.
async function swiftTool(src, bin) {
  if (process.platform !== "darwin") return { error: "Cutouts and face checks use Apple's Vision framework, so they only run on a Mac." };
  if (exists(bin) && fs.statSync(bin).mtimeMs >= fs.statSync(src).mtimeMs) return { path: bin };
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  const err = await new Promise(r => execFile("swiftc", ["-O", src, "-o", bin], { timeout: 240000 }, e => r(e)));
  if (err || !exists(bin)) return { error: "Couldn't build the Apple Vision helper (needs the Xcode command line tools: xcode-select --install)." };
  return { path: bin };
}
// Runs the person's own signed-in Claude Code CLI in print mode with no tools; the prompt goes in on stdin, nothing is saved.
function runClaude(prompt) {
  return new Promise((res, rej) => {
    const bin = claudePath(); if (!bin) return rej(Object.assign(new Error(CLAUDE_MISSING), { code: "missing" }));
    const pr = require("child_process").spawn(bin, ["-p", "--output-format", "text", "--tools", "", "--no-session-persistence"], { cwd: os.tmpdir(), env: process.env });
    let out = "", err = ""; const t = setTimeout(() => { pr.kill(); rej(Object.assign(new Error("Claude took longer than 3 minutes."), { code: "timeout" })); }, +(process.env.UNMESS_CLAUDE_TIMEOUT_MS || 180000));
    pr.stdout.on("data", d => out += d); pr.stderr.on("data", d => err += d);
    pr.on("error", e => { clearTimeout(t); rej(Object.assign(e, { code: "missing" })); });
    pr.on("close", code => { clearTimeout(t); if (code === 0 && out.trim()) return res(out); const msg = (err || out || "Claude exited " + code).trim(); console.error("claude -p exited " + code + ": " + msg.slice(0, 600)); rej(Object.assign(new Error(claudeErrorText(msg)), { code: claudeErrorCode(msg) })); });
    pr.stdin.end(prompt);
  });
}

module.exports = { runClaude, HOME, reelsHome, dataDir, exportDir, tilde, inside, within, onPath, chromePath, claudePath, CLAUDE_MISSING, CLAUDE_SIGNIN, claudeSignedIn, claudeErrorCode, claudeErrorText, swiftTool };
