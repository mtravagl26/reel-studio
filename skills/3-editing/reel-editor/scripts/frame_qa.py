#!/usr/bin/env python3
"""Added by By Mel Ross. The QA step's look at graphics that don't read: text that left the frame, and pictures (popups, stickers,
GIFs, SVG logos) that are small or sit too close in brightness to the footage behind them.

qa.py calls check(). It reads proj/frame_cards.json, which build_reel.py writes (where each card and picture sits, and what the
frame check in frame_safety.py found), takes the footage behind each picture from master.mp4 (the cut, before graphics) and sets
the picture's own pixels against it. A picture that is small or mostly within 1.6x the brightness of what is behind it is flagged,
with a suggestion to switch on "badge": true (a white rounded plate behind it). A flag is advice, never a failed check.

Usage: python3 frame_qa.py <reel-folder>   prints the same lines QA prints."""

import json, os, re, shutil, subprocess, sys
from pathlib import Path

W, H = 1080, 1920
SMALL = 240  # a picture whose longest side is under this many px (of 1080) is small on a phone
GRID = 24  # the picture and the footage behind it are each compared at 24 px across
RATIO = 1.6  # a pixel within this brightness ratio of what is behind it does not stand out
LOST = 0.6  # more of the picture than this blends into the footage: flagged


def _lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _lum(r, g, b):
    return 0.2126 * _lin(r) + 0.7152 * _lin(g) + 0.0722 * _lin(b)


def _ratio(a, b):
    hi, lo = max(a, b), min(a, b)
    return (hi + 0.05) / (lo + 0.05)


def _raw(args, w, h, pix):
    """Decoded pixels from ffmpeg as a list of tuples, or None."""
    r = subprocess.run(["ffmpeg", "-v", "error", *args, "-f", "rawvideo", "-pix_fmt", pix, "-"], capture_output=True, timeout=60)
    n = {"rgb24": 3, "rgba": 4}[pix]
    if r.returncode != 0 or len(r.stdout) < w * h * n:
        return None
    d = r.stdout
    return [tuple(d[i * n : (i + 1) * n]) for i in range(w * h)]


def _chrome():
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import frame_safety

    return frame_safety.find_chrome()


def _svg_rgba(path, w, h, work):
    """An SVG drawn by Chrome on a clear background, at 8x the grid, then brought down to the grid."""
    chrome = _chrome()
    if not chrome:
        return None
    pg, png = work / "_svg.html", work / "_svg.png"
    pg.write_text(
        f'<!doctype html><body style="margin:0;background:transparent"><img src="{Path(path).resolve().as_uri()}" style="width:{w * 8}px;height:{h * 8}px;object-fit:contain;display:block"></body>'
    )
    cmd = [chrome, "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000", f"--window-size={w * 8},{h * 8}", f"--screenshot={png}"]
    if "headless-shell" not in chrome:
        cmd.insert(1, "--headless=new")
    subprocess.run([*cmd, pg.as_uri()], capture_output=True, timeout=60)
    if not png.exists():
        return None
    return _raw(["-i", str(png), "-frames:v", "1", "-vf", f"scale={w}:{h}:flags=area"], w, h, "rgba")


def _find(reel, home, src):
    for cand in (reel / src, home / "assets" / src, Path(src).expanduser()):
        if cand.exists():
            return cand
    return None


def _dims(path):
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(path)],
        capture_output=True,
        text=True,
    )
    try:
        w, h = [int(x) for x in r.stdout.strip().split(",")[:2]]
        return (w, h) if w > 0 and h > 0 else None
    except ValueError:
        return None


def _svg_dims(path):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    try:
        import reel_assets

        return reel_assets.svg_size(path)
    except Exception:
        return None


def check_pictures(reel, home, recs, master, work):
    """Lines about every non-clip picture: small, or blending into the footage. Returns (lines, how many were looked at)."""
    lines, n, flagged = [], 0, 0
    md = _dims(master)
    for p in recs:
        if p.get("clip") or p.get("framed"):
            continue
        name = Path(str(p.get("src", ""))).name or "picture"
        where = f"{p.get('type', 'picture')} \"{name}\" at {p['start']:.1f} s ({p['id']})"
        src = _find(reel, home, p.get("src", ""))
        l, t, w, h = p["box"]
        dims = (_svg_dims(src) if src and src.suffix.lower() == ".svg" else _dims(src)) if src else None
        if dims and p.get("type") == "sticker":
            h = round(w * dims[1] / dims[0])
        n += 1
        issues = []
        if max(w, h) < SMALL and not p.get("badge"):
            issues.append(f"it is small ({round(w)} px wide on a 1080 px frame)")
        gw = GRID
        gh = max(4, min(60, round(gw * h / max(w, 1))))
        if md and src and l >= 0 and t >= 0 and l + w <= W and t + h <= H:
            s = md[1] / H
            tm = (p["start"] + p["end"]) / 2
            bg = _raw(
                ["-ss", f"{tm:.2f}", "-i", str(master), "-frames:v", "1", "-vf", f"crop={int(w * s)}:{int(h * s)}:{int(l * s)}:{int(t * s)},scale={gw}:{gh}:flags=area"],
                gw,
                gh,
                "rgb24",
            )
            if p.get("badge"):  # the plate hides the footage: it has to stand out from it, in its own colour
                hexc = p["badge"].lstrip("#")
                hexc = "".join(ch * 2 for ch in hexc) if len(hexc) == 3 else hexc
                try:
                    pc = tuple(int(hexc[i : i + 2], 16) for i in (0, 2, 4))
                except ValueError:
                    pc = None
                if bg and pc:
                    pl = _lum(*pc)
                    lost = sum(1 for px in bg if _ratio(pl, _lum(*px)) < RATIO) / len(bg)
                    if lost > LOST:
                        issues.append(f"its badge is close in brightness to the footage behind it ({round(lost * 100)}% of the plate): pick another badge colour")
            else:
                fg = None
                if src.suffix.lower() == ".svg":
                    fg = _svg_rgba(src, gw, gh, work)
                else:
                    fg = _raw(["-i", str(src), "-frames:v", "1", "-vf", f"scale={gw}:{gh}:flags=area,format=rgba"], gw, gh, "rgba")
                if bg and fg:
                    solid = [(f, b) for f, b in zip(fg, bg) if f[3] >= 128]
                    if len(solid) >= 4:
                        lost = sum(1 for f, b in solid if _ratio(_lum(*f[:3]), _lum(*b)) < RATIO) / len(solid)
                        if lost > LOST:
                            busy = ""
                            ys = [_lum(*b) for b in bg]
                            mean = sum(ys) / len(ys)
                            if (sum((y - mean) ** 2 for y in ys) / len(ys)) ** 0.5 > 0.12:
                                busy = ", and the footage behind it is busy"
                            issues.append(f"{round(lost * 100)}% of it is close in brightness to the footage behind it{busy}")
                else:
                    lines.append(f"          {where}: contrast not measured (the picture could not be read here)")
        elif p.get("type") and (l < 0 or t < 0 or l + w > W or t + h > H):
            issues.append("part of it is outside the frame")
        if issues:
            flagged += 1
            tip = ' Turn on "badge": true on this card (a white rounded plate behind it).' if not p.get("badge") else ""
            lines.append(f"          {where}: {'; '.join(issues)}.{tip}")
    return lines, n, flagged


def check(reel, home, video):
    """(lines to print, measured labels, not-checked labels, failed check names)."""
    out, measured, unmeasured, fails = [], [], [], []
    rec_file = reel / "proj" / "frame_cards.json"
    try:
        rec = json.loads(rec_file.read_text())
    except (OSError, ValueError):
        unmeasured += ["text inside the frame (no build record: build the reel first)", "picture size and contrast (no build record)"]
        return out, measured, unmeasured, fails
    ed = reel / "edit.json"
    if ed.exists() and ed.stat().st_mtime > rec_file.stat().st_mtime + 1:
        unmeasured += ["text inside the frame and picture contrast (edit.json changed after the last build)"]
        return out, measured, unmeasured, fails
    # text inside the frame: what the build measured (and shrank)
    fit = rec.get("fit") or {}
    cards = len(rec.get("cards", []))
    warns = [n for n in fit.get("notes", []) if n.startswith("warning:")]
    if not rec.get("enabled", True):
        unmeasured.append("text inside the frame (switched off with frame_check: false)")
    elif not fit:
        unmeasured.append("text inside the frame (the build did not measure it)")
    elif not fit.get("measured"):
        unmeasured.append("text inside the frame (Chrome was not found: only titles were estimated)")
    else:
        measured.append(f"text inside the frame ({cards} cards)")
    for n in fit.get("notes", []):
        out.append("text      " + re.sub(r"^(note|warning):\s*", "", n))
    if warns and fit.get("measured"):
        fails.append("text outside the frame")
    # pictures
    pics = [p for p in rec.get("pics", []) if p.get("start") is not None]
    master = reel / "master.mp4"
    if not pics:
        measured.append("picture size and contrast (no pictures)")
    elif not master.exists() or not shutil.which("ffmpeg"):
        unmeasured.append("picture size and contrast (needs master.mp4 and ffmpeg)")
    else:
        import tempfile

        try:
            with tempfile.TemporaryDirectory() as td:
                lines, n, flagged = check_pictures(reel, home, pics, master, Path(td))
            out.append(f"pictures  {n} checked, {flagged} flagged" if n else "pictures  none to check")
            out += lines
            measured.append(f"picture size and contrast ({n} pictures, {flagged} flagged)")
        except Exception as e:  # the check must never stop QA
            out.append(f"pictures  NOT CHECKED: {e}")
            unmeasured.append("picture size and contrast (the check could not run)")
    return out, measured, unmeasured, fails


if __name__ == "__main__":
    reel = Path(sys.argv[1]).expanduser()
    home = Path(os.environ.get("REELS_HOME", "~/reels")).expanduser()
    lines, m, u, f = check(reel, home, reel / "final.mp4")
    print("\n".join(lines))
    print("Measured:", ", ".join(m) or "nothing", "| Not checked:", ", ".join(u) or "nothing", "| Failed:", ", ".join(f) or "none")
