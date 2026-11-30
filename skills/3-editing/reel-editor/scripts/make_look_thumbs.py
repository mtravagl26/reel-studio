#!/usr/bin/env python3
"""Make the small pictures the lookbook shows for each look (Added by By Mel Ross, 0.45.3).

A maintainer tool: run it after adding or changing a look. For every built look in assets/style-menu.json it runs
look_preview.py on a plain sample clip (a drawn stand-in figure on a soft backdrop, made here, nobody's footage) with a
sample brand, keeps the still where the look shows most, and saves it small to assets/look-thumbs/<ID>.jpg.
A look that needs the person's own pictures gets no thumbnail; the lookbook says so on its card.

Usage: python3 make_look_thumbs.py [--only H3,L8] [--jobs 3]
"""

import argparse, json, os, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageStat

HERE = Path(__file__).resolve().parent
SKILL = HERE.parent
OUT = SKILL / "assets" / "look-thumbs"
W, H = 1080, 1920

ap = argparse.ArgumentParser()
ap.add_argument("--only", default="")
ap.add_argument("--jobs", type=int, default=3)
a = ap.parse_args()

work = Path(tempfile.mkdtemp(prefix="look-thumbs-"))
im = Image.new("RGB", (W, H))
d = ImageDraw.Draw(im)
for y in range(H):
    t = y / H
    d.line([(0, y), (W, y)], fill=(int(214 - 40 * t), int(208 - 38 * t), int(190 - 30 * t)))
fig = (120, 128, 110)
d.ellipse((W / 2 - 170, 640, W / 2 + 170, 1020), fill=fig)
d.rounded_rectangle((W / 2 - 420, 1090, W / 2 + 420, 2100), radius=260, fill=fig)
d.rectangle((W / 2 - 70, 990, W / 2 + 70, 1130), fill=fig)
im = im.filter(ImageFilter.GaussianBlur(2))
im.save(work / "sample.png")
subprocess.run(
    [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-loop",
        "1",
        "-i",
        str(work / "sample.png"),
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=48000:cl=mono",
        "-t",
        "12",
        "-r",
        "30",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        str(work / "sample.mp4"),
    ],
    check=True,
)
home = work / "home"
home.mkdir()
(home / "brand.json").write_text(
    json.dumps(
        {
            "name": "Sample",
            "colors": {"main": "#2C3325", "pop": "#D98159", "light": "#F4F1E8"},
            "captions": {"size": 90},
        }
    )
)
base = im.resize((270, 480))

looks = json.load(open(SKILL / "assets" / "style-menu.json"))["looks"]
ids = [i for i, l in looks.items() if l.get("status") in ("built", "partial")]
if a.only:
    ids = [i for i in ids if i in {x.strip().upper() for x in a.only.split(",")}]
OUT.mkdir(parents=True, exist_ok=True)


def one(i):
    out = work / i
    r = subprocess.run(
        [sys.executable, str(HERE / "look_preview.py"), str(work / "sample.mp4"), "--out", str(out), "--ids", i],
        env={**os.environ, "REELS_HOME": str(home)},
        capture_output=True,
        text=True,
    )
    log = r.stdout + r.stderr
    if r.returncode != 0:
        return i, "failed: " + (log.strip().split("\n") or ["?"])[-1][:160]
    if "skipped" in log or "no looks" in log:
        return i, "skipped (needs their own pictures, or can't show on a still)"
    best, score = None, -1
    for f in sorted(out.glob("board/stills_A/frame-*.png")):
        s = Image.open(f).convert("RGB").resize((270, 480))
        v = sum(ImageStat.Stat(ImageChops.difference(s, base)).mean)
        if v > score:
            best, score = s, v
    if best is None:
        return i, "no stills"
    best.save(OUT / f"{i}.jpg", quality=72, optimize=True)
    shutil.rmtree(out, ignore_errors=True)
    return i, f"ok ({score:.1f})"


with ThreadPoolExecutor(max_workers=max(1, a.jobs)) as ex:
    for i, msg in ex.map(one, ids):
        print(i, msg, flush=True)
print(f"{len(list(OUT.glob('*.jpg')))} thumbnails in {OUT}")
