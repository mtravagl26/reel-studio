// Added by By Mel Ross. render.sh renders once: its timing log holds only the run just made, --final does not render the same
// video again when final.mp4 is current, and render-nonice.sh still works the same way. HyperFrames, the build and the mix are stand-ins.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { scripts, skipReason, tmp } from "./reel-helpers.mjs";

function setup(brand = {}) {
  const dir = tmp("renderonce"), s = path.join(dir, "skill", "scripts"), bin = path.join(dir, "bin"), reel = path.join(dir, "reels", "r1"), home = path.join(dir, "reels");
  for (const d of [s, bin, reel, path.join(dir, "skill", "engine")]) fs.mkdirSync(d, { recursive: true });
  for (const f of ["render.sh", "render-nonice.sh", "timings.py"]) fs.copyFileSync(path.join(scripts, f), path.join(s, f));
  fs.writeFileSync(path.join(dir, "skill", "engine", "gsap.min.js"), "x");
  fs.writeFileSync(path.join(s, "build_reel.py"), "import sys\nprint('built', sys.argv[1:])\n");
  fs.writeFileSync(path.join(s, "mix_audio.py"), "import sys, shutil\nshutil.copy(sys.argv[1] + '/final.mp4', sys.argv[1] + '/final_ln.mp4')\n");
  fs.writeFileSync(path.join(s, "cut.py"), "print('cut')\n");
  const count = path.join(dir, "npx-count"), nice = path.join(dir, "nice-seen");
  fs.writeFileSync(path.join(bin, "npx"), `#!/bin/bash\necho x >> "${count}"\nout=""; while [ $# -gt 0 ]; do [ "$1" = "-o" ] && out="$2"; shift; done\nsleep 1; echo video > "$out"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, "nice"), `#!/bin/bash\necho nice >> "${nice}"\nshift 2; exec "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, "ffprobe"), "#!/bin/bash\necho 1920\n", { mode: 0o755 });
  fs.writeFileSync(path.join(home, "brand.json"), JSON.stringify({ resolution: [1080, 1920], ...brand }));
  fs.writeFileSync(path.join(reel, "edit.json"), "{}"); fs.writeFileSync(path.join(reel, "edl.json"), "{}"); fs.writeFileSync(path.join(reel, "master.mp4"), "m");
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, REELS_HOME: home };
  const run = (script, ...a) => spawnSync("bash", [path.join(s, script), reel, ...a], { encoding: "utf8", env });
  const n = () => (fs.existsSync(count) ? fs.readFileSync(count, "utf8").trim().split("\n").length : 0);
  return { reel, run, n, nice, home };
}

test("render.sh: the timing log is only the run just made, earlier runs go to the history", { skip: skipReason }, () => {
  const c = setup();
  let r = c.run("render.sh"); assert.equal(r.status, 0, r.stdout + r.stderr);
  r = c.run("render.sh"); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(c.n(), 2, "two runs, two renders");
  assert.equal(r.stdout.match(/^\s+render\s/gm).length, 1, "the second run lists one render, not both");
  assert.equal(fs.readFileSync(path.join(c.reel, "timings.log"), "utf8").match(/render:start/g).length, 1);
  assert.equal(fs.readFileSync(path.join(c.reel, "timings.history.log"), "utf8").match(/render:start/g).length, 1, "the first run is kept in the history");
});

test("render.sh --final: renders once when final.mp4 is already this edit at this quality, again when something changed or with --force", { skip: skipReason }, () => {
  const c = setup();
  assert.equal(c.run("render.sh").status, 0);                  // the approved draft (1080p brand: draft quality is final quality)
  assert.equal(c.n(), 1);
  let r = c.run("render.sh", "--final"); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(c.n(), 1, "--final did not render the same video again");
  assert.match(r.stdout, /already rendered from this edit at portrait/); assert.match(r.stdout, /--force/);
  const later = new Date(Date.now() + 5000);
  fs.utimesSync(path.join(c.reel, "edit.json"), later, later);   // an edit made after the render
  r = c.run("render.sh", "--final"); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(c.n(), 2, "a changed edit.json renders");
  const after = new Date(Date.now() + 10000); fs.utimesSync(path.join(c.reel, "final.mp4"), after, after);   // (the clock above ran ahead; final.mp4 is now newer than the edit)
  assert.equal(c.run("render.sh", "--final").status, 0); assert.equal(c.n(), 2, "and is then current");
  r = c.run("render.sh", "--final", "--force"); assert.equal(r.status, 0); assert.equal(c.n(), 3, "--force renders anyway");
  assert.match(r.stdout, /built \['[^']*'\]/); assert.doesNotMatch(r.stdout, /built.*--force/, "--force is not passed on to the build");
});

test("render.sh --final on a 4K brand still renders after the 1080p draft (different quality), and a failed render leaves no 'done' mark", { skip: skipReason }, () => {
  const c = setup({ resolution: [2160, 3840] });
  assert.equal(c.run("render.sh").status, 0); assert.equal(c.n(), 1);
  assert.equal(c.run("render.sh", "--final").status, 0); assert.equal(c.n(), 2, "4K final is a different render from the 1080p draft");
  assert.equal(c.run("render.sh", "--final").status, 0); assert.equal(c.n(), 2, "and the second --final is current");
  fs.writeFileSync(path.join(c.reel, "..", "..", "skill", "scripts", "build_reel.py"), "import sys; sys.exit(3)\n");
  fs.utimesSync(path.join(c.reel, "edit.json"), new Date(Date.now() + 9000), new Date(Date.now() + 9000));
  assert.notEqual(c.run("render.sh", "--final").status, 0);
  assert.equal(fs.existsSync(path.join(c.reel, ".rendered")), false, "a failed run is not remembered as done");
});

test("render-nonice.sh renders the same way without nice; render.sh uses it", { skip: skipReason }, () => {
  const c = setup();
  assert.equal(c.run("render.sh").status, 0); assert.ok(fs.existsSync(c.nice), "plain render.sh goes through nice");
  fs.rmSync(c.nice);
  const r = c.run("render-nonice.sh"); assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(fs.existsSync(c.nice), false, "render-nonice.sh does not");
  assert.equal(c.n(), 2);
});
