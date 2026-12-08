#!/usr/bin/env python3
"""Added by By Mel Ross. Text that leaves the frame: found at build time, shrunk when that is safe, and said in plain words.

build_reel.py hands its job to run_build() below. That runs the real build (as a child, so the build's own code is untouched),
opens the page it wrote in headless Chrome (the same Chrome the cover and storyboard use, about a second) and measures where
every card's words really land on the 1080x1920 frame. A card whose words run past the left or right edge (or sit closer to it
than "safe_margin", default 40 px) is built again with that card smaller, down to a floor of 60% of its size. What was changed and
what could not be fixed come out as "note:" and "warning:" lines, which the Edit page and the Touch-ups page already show
as build notes. Nothing is written to edit.json: a card's own size is the person's choice and stays as they set it.

Without Chrome the check falls back to an estimate from the words and font size of titles, and says so.
"brand.json" {"frame_check": false} or REEL_FRAME_CHECK=0 switches it off. {"safe_margin": px} sets the margin.

Usage (build_reel.py does this itself): python3 frame_safety.py <reel-folder>  - measures an already-built project and prints the notes.
"""

import glob, html, json, os, re, subprocess, sys
from pathlib import Path

W, H = 1080, 1920
FLOOR = 0.6  # no card is shrunk below 60% of the size it was built at: smaller than that is not readable on a phone
MAX_BUILDS = 4  # the first build plus up to 3 corrections (each correction measures the result again)

NAMES = {
    "title": "title",
    "arctitle": "arched title",
    "tag": "label",
    "cta": "button",
    "note": "note",
    "quote": "quote box",
    "card": "list card",
    "xlist": "check list",
    "stat": "number card",
    "tiles": "icon tiles",
    "chips": "chips",
    "columns": "columns",
    "shot": "website shot",
    "popup": "picture",
    "polaroids": "photo cards",
    "block": "colour screen",
    "chapter": "chapter card",
}

# Runs inside the built page (scripts, videos and sound taken out) once its fonts are in: the box of every word of every card.
MEASURE_JS = r"""
(function () {
  function go() {
    var out = {};
    var els = document.querySelectorAll('[id]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!/^k\d+$/.test(el.id)) continue;
      var l = 1e9, t = 1e9, r = -1e9, b = -1e9, n = 0;
      var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        var tn = w.currentNode;
        if (!tn.nodeValue.trim()) continue;
        // 0.63.0: a chrome word's letters are an SVG drawing sized by the build to fit (Chrome reports SVG text boxes too wide)
        if (tn.parentNode && tn.parentNode.closest && tn.parentNode.closest('.chrome')) continue;
        var rg = document.createRange();
        rg.selectNodeContents(tn);
        var rs = rg.getClientRects();
        for (var j = 0; j < rs.length; j++) {
          var q = rs[j];
          if (q.width < 1 || q.height < 1) continue;
          l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); n++;
        }
      }
      if (n) out[el.id] = [Math.round(l), Math.round(t), Math.round(r), Math.round(b)];
    }
    var p = document.createElement('pre'); p.id = 'fsout'; p.textContent = JSON.stringify(out); document.body.appendChild(p);
  }
  var ready = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  ready.then(function () { setTimeout(go, 60); });
})();
"""


def find_chrome():
    """A Chrome that can print a page's DOM: HyperFrames' own headless shell first (fast), then an installed browser."""
    pick = os.environ.get("REEL_CHROME")  # a path to use instead, or "none" to behave as if there is no Chrome (tests)
    if pick:
        return None if pick == "none" else pick if os.access(pick, os.X_OK) else None
    cands = sorted(glob.glob(str(Path("~/.cache/hyperframes/chrome").expanduser() / "chrome-headless-shell/*/*/chrome-headless-shell")))
    cands += [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    ]
    import shutil

    cands += [shutil.which("google-chrome") or "", shutil.which("chromium") or ""]
    return next((c for c in cands if c and os.access(c, os.X_OK)), None)


def measure(proj, chrome=None):
    """{card id: [left, top, right, bottom]} of each card's words on the 1080x1920 frame, or None when it can't be measured."""
    chrome = chrome or find_chrome()
    page = Path(proj) / "index.html"
    if not chrome or not page.exists():
        return None
    src = page.read_text()
    src = re.sub(r"<script\b.*?</script>", "", src, flags=re.S)  # no timeline: every card sits where its CSS puts it
    src = re.sub(r"<video\b.*?</video>", "", src, flags=re.S)
    src = re.sub(r"<audio\b[^>]*>(</audio>)?", "", src)
    src = src.replace("</body>", f"<script>{MEASURE_JS}</script></body>")
    tmp = Path(proj).resolve() / "_frame_measure.html"
    try:
        tmp.write_text(src)
        base = [chrome, "--disable-gpu", "--hide-scrollbars", f"--window-size={W},{H}", "--force-device-scale-factor=1", "--virtual-time-budget=4000", "--dump-dom"]
        if "headless-shell" not in chrome:
            base.insert(1, "--headless=new")
        r = subprocess.run([*base, tmp.as_uri()], capture_output=True, text=True, timeout=60)
        m = re.search(r'<pre id="fsout">(.*?)</pre>', r.stdout, re.S)
        return json.loads(html.unescape(m.group(1))) if m else None
    except (OSError, subprocess.SubprocessError, ValueError):
        return None
    finally:
        tmp.unlink(missing_ok=True)


def estimate(rec):
    """No Chrome: the widest line of a title, from its letters and size (0.6 em a letter). Same box shape as measure()."""
    out = {}
    for c in rec.get("cards", []):
        lines = c.get("est") or []
        if lines:
            w = max(n * px * 0.6 for n, px in lines)
            out[c["id"]] = [round((W - w) / 2), 0, round((W + w) / 2), 0]
    return out


def said(c):
    name = NAMES.get(c.get("type"), c.get("type") or "graphic")
    label = re.sub(r"\s+", " ", str(c.get("label") or "").replace("/", " ")).strip()
    return f'the {name} "{label[:40]}"' if label else f"the {name}"


def problems(rec, boxes, margin):
    """Cards whose words leave the safe frame: [{card, sides, clipped, w}]. Words that are only low or high are not judged here."""
    out = []
    for c in rec.get("cards", []):
        b = boxes.get(c["id"])
        if not b:
            continue
        l, t, r, bt = b
        sides = [s for s, bad in (("left", l < margin), ("right", r > W - margin)) if bad]
        low = bt > H and bt - t > 1
        if not sides and not low:
            continue
        out.append(
            {
                "card": c,
                "sides": sides,
                "bottom": low,
                "clipped": l < 0 or r > W,
                "w": r - l,
            }
        )
    return out


def _edge_words(p):
    s = p["sides"]
    where = "the left and right edges" if len(s) == 2 else f"the {s[0]} edge" if s else "the bottom edge"
    return where


def notes_for(rec, fit, boxes_final, margin, estimated, seen=None):
    """The plain-language lines: what was shrunk, and what is still outside."""
    lines = []
    by_id = {c["id"]: c for c in rec.get("cards", [])}
    left = {p["card"]["id"]: p for p in problems(rec, boxes_final, margin)}
    how = " (estimated from its words; Chrome was not found to measure it)" if estimated else ""
    for key, k in sorted(fit.items(), key=lambda kv: by_id_key(rec, kv[0])):
        c = next((x for x in rec["cards"] if x["key"] == key), None)
        if not c or c["id"] in left or k >= 0.999:
            continue
        edge = (seen or {}).get(key)
        edge = "the " + edge + " edge" if edge in ("left", "right", "bottom") else "the left and right edges" if edge == "both" else "the edge"
        lines.append(
            f"note: {said(c)} (at {c['start']:.1f} s) ran past {edge} of the frame{how}, so it was made {round(k * 100)}% of its size and now fits. "
            "Pick its own size on the Edit page if you want it another way."
        )
    for cid, p in left.items():
        c = p["card"]
        at = f"(at {c['start']:.1f} s)"
        cut = "cut off at" if p["clipped"] or p["bottom"] else "too close to"
        if c.get("knob") and fit.get(c["key"], 1) <= FLOOR + 0.001:
            lines.append(
                f"warning: {said(c)} {at} is still {cut} {_edge_words(p)} at {round(FLOOR * 100)}% of its size, the smallest the editor will make it{how}. "
                'Shorten the words, or break them over 2 lines with "/".'
            )
        elif c.get("knob"):
            lines.append(
                f"warning: {said(c)} {at} is still {cut} {_edge_words(p)}{how} after it was made smaller. Shorten the words or move it."
            )
        else:
            lines.append(
                f"warning: {said(c)} {at} is {cut} {_edge_words(p)}{how}, and the editor can't resize this kind by itself. Shorten its words."
            )
    return lines


def by_id_key(rec, key):
    return next((c["start"] for c in rec["cards"] if c["key"] == key), 0)


def run_build(script, args):
    """Build the reel, measure it, correct it, and print what build_reel.py would have printed plus the notes. Returns the exit code."""
    env = {**os.environ, "REEL_FIT_CHILD": "1"}
    env.pop("REEL_FIT", None)

    def build(fit):
        e = dict(env)
        if fit:
            e["REEL_FIT"] = json.dumps(fit)
        return subprocess.run([sys.executable, script, *args], capture_output=True, text=True, env=e)

    r = build({})
    reel = Path(args[0]).expanduser()
    proj = Path(os.environ.get("REEL_PROJ_DIR") or reel / "proj")
    rec_file = proj / "frame_cards.json"
    rec = None
    if r.returncode == 0 and os.environ.get("REEL_FRAME_CHECK", "1") != "0":
        try:
            rec = json.loads(rec_file.read_text())
        except (OSError, ValueError):
            rec = None
    notes, fit, seen, measured = [], {}, {}, False
    first = r
    try:
        if rec and rec.get("enabled", True) and rec.get("cards"):
            margin = int(rec.get("margin", 40))
            chrome = find_chrome()
            boxes = measure(proj, chrome)
            estimated = boxes is None
            if estimated:
                boxes = estimate(rec)
            measured = not estimated
            for _ in range(MAX_BUILDS - 1):
                bad = [p for p in problems(rec, boxes, margin) if p["card"].get("knob")]
                step = {}
                for p in bad:
                    key = p["card"]["key"]
                    seen.setdefault(key, "both" if len(p["sides"]) == 2 else p["sides"][0] if p["sides"] else "bottom")
                    cur = fit.get(key, 1.0)
                    if cur <= FLOOR + 0.001:
                        continue
                    allowed = W - 2 * margin
                    need = (allowed / p["w"]) * 0.98 if p["w"] > allowed else 0.92
                    step[key] = max(FLOOR, round(cur * min(need, 0.98), 3))
                if not step:
                    break
                fit.update(step)
                r2 = build(fit)
                if r2.returncode != 0:  # a correction that breaks the build is dropped: the first build stands
                    for k in step:
                        fit.pop(k, None)
                    break
                r = r2
                boxes = measure(proj, chrome) if not estimated else None
                if boxes is None:
                    boxes = estimate_after(rec, fit)
            notes = notes_for(rec, fit, boxes, margin, estimated, seen)
            rec["fit"] = {"measured": measured, "scaled": fit, "notes": notes}
            try:
                rec_file.write_text(json.dumps(rec, indent=1))
            except OSError:
                pass
    except Exception as e:  # the check must never stop a build: the first build stands
        r, notes = first, [f"note: the frame check could not run ({str(e)[:120]}), so text was not checked against the edges."]
    sys.stdout.write(r.stdout)
    sys.stderr.write(r.stderr)
    for n in notes:
        print(n)
    return r.returncode


def estimate_after(rec, fit):
    """The estimate again after a card was made smaller (only used when there is no Chrome)."""
    out = {}
    for c in rec.get("cards", []):
        lines = c.get("est") or []
        if lines:
            k = fit.get(c["key"], 1.0)
            w = max(n * px * 0.6 for n, px in lines) * k
            out[c["id"]] = [round((W - w) / 2), 0, round((W + w) / 2), 0]
    return out


if __name__ == "__main__":
    # measure a project that is already built: frame_safety.py <reel-folder>
    reel = Path(sys.argv[1]).expanduser()
    proj = Path(os.environ.get("REEL_PROJ_DIR") or reel / "proj")
    rec = json.loads((proj / "frame_cards.json").read_text())
    boxes = measure(proj)
    if boxes is None:
        sys.exit("could not measure: no Chrome found, or the page did not load")
    left = notes_for(rec, {}, boxes, int(rec.get("margin", 40)), False)
    print("\n".join(left) or "every card's words are inside the frame")
