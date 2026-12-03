"""Added by By Mel Ross (0.61.0): the Split screen style. A talking-head reel where the presenter stays in the bottom half
the whole reel and the top half always shows a graphic for the idea being said; captions are a small boxed label of 2 or 3
words on the seam between the halves. No full-screen cuts back to the presenter.

edit.json "layout": "split" turns it on (the home page's Talking head > Split screen asks for it). Optional settings:

  "split": {"zoom": "auto" | 0.8-1.6,   how close the bottom half is cropped (auto: head about a third of the width)
            "face_y": 520,               where the eyes sit in the original frame, when the head can't be found
            "header": "BY MEL ROSS",     the small words in the panel's header strip (default: brand.json "handle" or "name")
            "bg": "#hex"}                the panel's colour (default: the brand's light colour)

build_reel.py does the drawing with the split-screen parts that already exist in roundup.py (the presenter's video crop and
the picture panel); this module only decides where things go:

  prepare()      moves every card into the top panel (default heights, smaller titles), turns full-frame kinds into ones
                 that fit the panel, and holds each graphic until the next one starts so the panel is never empty
  seam_chunks()  splits captions into labels of at most 3 words
  crop()         how the presenter's clip is cropped into the bottom half
  crop_check()   whether a clip's framing can give a usable face-and-shoulders bottom half (framing_check.py shows it)
"""

import math

W, H = 1080, 1920
SEAM = 960  # the line between the top panel and the presenter
PANEL_TOP = 270  # graphics start under Instagram's top bar (220 px) and the panel's header strip
PANEL_BOTTOM = 900  # and stop above the seam label
CAP_PX = 50  # the seam label's text size
CAP_BOX_H = 74  # its height with the box

# where each kind sits in the top panel when the card doesn't say ("y" set by hand always wins)
PANEL_Y = {
    "title": 300,
    "quote": 300,
    "columns": 290,
    "chips": 420,
    "note": 320,
    "tag": 560,
    "cta": 600,
    "shot": 260,
    "polaroids": 300,
    "xlist": 300,
    "stat": 360,
    "tiles": 300,
    "search": 330,
    "formula": 330,
    "card": 290,
    "strip": 300,
    "sticker": 560,
}
# kinds that would cover the whole frame (and the presenter): each becomes a kind that fits the panel
FULL_FRAME = ("split", "cutaway", "inset", "page", "block", "chapter", "statement", "follow", "arctitle")
# kinds that need the presenter's whole body or the full frame to make sense: left out, with a note
LEFT_OUT = ("orbit",)
# small extras that sit beside a graphic rather than being one: they don't count toward "one graphic at a time"
EXTRAS = ("arrow", "sticker", "tag")


def _num(v, d):
    try:
        return float(v) if v is not None and not isinstance(v, bool) else float(d)
    except (TypeError, ValueError):
        return float(d)


def is_split(edit, brand=None):
    return (edit.get("layout") or (brand or {}).get("layout")) == "split"


def _title_text(c):
    """The words a full-frame card says, as a title's "line / line" text."""
    t = c.get("type")
    if t == "block":
        return " / ".join(x for x in (c.get("top"), c.get("bottom")) if x)
    if t == "statement":
        acc = [x.strip() for x in str(c.get("accent", "")).split("/") if x.strip()]
        lines = [x for x in [str(c.get("text", "")).strip()] if x] + [f"*{acc[0]}*"] if acc else []
        return " / ".join(lines or [str(c.get("text", ""))])
    if t == "follow":
        ws = c.get("words") or []
        return " ".join(f"*{w['text']}*" if w.get("accent") else w["text"] for w in ws if w.get("text"))
    if t in ("inset", "page"):
        return str(c.get("title") or c.get("slide_title") or "")
    return str(c.get("text") or c.get("title") or "")


def convert(c):
    """One card as it shows in the split screen. Returns (card or None, note or None)."""
    t = c.get("type")
    if t in LEFT_OUT:
        return None, f"{t} card at {_num(c.get('start'), 0):.1f}s left out: it needs the presenter's whole frame"
    if t not in FULL_FRAME:
        return c, None
    keep = {k: c[k] for k in ("start", "end", "sfx", "off", "quiet") if k in c}
    src = c.get("src")
    if t in ("split", "cutaway", "inset") and src:
        return {**keep, "type": "panel", "src": src, **{k: c[k] for k in ("fit", "from", "loop") if k in c}}, None
    if t == "page" and str(c.get("bg", "")).lower().endswith(
        (".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp4", ".mov")
    ):
        return {**keep, "type": "panel", "src": c["bg"]}, None
    text = _title_text(c).strip()
    if not text:
        return None, f"{t} card at {_num(c.get('start'), 0):.1f}s left out: it has no picture or words for the top half"
    return {
        **keep,
        "type": "title",
        "text": text,
    }, f"{t} card at {_num(c.get('start'), 0):.1f}s drawn as a title in the top half"


def place(c):
    """Default spot in the top panel for a card with none of its own. Changes the card in place."""
    t = c.get("type")
    if t in PANEL_Y and "y" not in c and t != "title":
        c["y"] = PANEL_Y[t]
    if t == "title":
        # titles are fitted for the full frame; the panel is a third of its height. With no height of their own they are
        # centred in the panel once their size is known (build_reel.py)
        if "scale" not in c:
            c["scale"] = 0.85
        if "y" not in c:
            c["_panel_center"] = True
        txt = str(c.get("text", ""))
        # one word in the accent colour: the last word, unless the card marks its own or says "auto_accent": false
        if "*" not in txt and "^" not in txt and c.get("auto_accent", True):
            lines = txt.split("/")
            words = lines[-1].strip().split(" ")
            if words and words[-1]:
                words[-1] = f"*{words[-1]}*"
                lines[-1] = " " + " ".join(words) if len(lines) > 1 else " ".join(words)
                c["text"] = "/".join(lines)
    if t == "tiles" and c.get("layout") == "column":
        # a column of tiles runs down the whole frame; in the top half they sit in one row
        c.pop("layout", None)
        c.pop("side", None)
        c.pop("y", None)
        c["y"] = PANEL_Y["tiles"]
    if t == "popup" and not ("x" in c and "y" in c):
        pos = c.get("pos") or "center"
        col = 280 if "left" in pos else 800 if "right" in pos else 540
        size = _num(
            c.get("size"), 440 if str(c.get("src", "")).lower().endswith((".mp4", ".mov", ".m4v", ".webm")) else 360
        )
        c.update(pos="custom", x=col, y=585, size=int(min(max(size, 420), 440 if col != 540 else 600)))
    return c


def center_y(height):
    """The top of something `height` px tall, centred in the panel's graphics area."""
    return int(max(PANEL_TOP, (PANEL_TOP + PANEL_BOTTOM) / 2 - height / 2))


def fit_box(left, top, w, h):
    """A picture's box moved (and made smaller if needed) so it sits inside the top half, clear of the seam label."""
    k = min(1.0, (PANEL_BOTTOM - PANEL_TOP) / max(h, 1), (W - 80) / max(w, 1))
    cx, cy = left + w / 2, top + h / 2
    w, h = max(int(w * k), 1), max(int(h * k), 1)
    left = int(min(max(cx - w / 2, 40), W - 40 - w))
    top = int(min(max(cy - h / 2, PANEL_TOP), PANEL_BOTTOM - h))
    return left, top, w, h


SHRINK = 0.8  # graphics placed for the full frame, made smaller to fit the top half


def _from_full(y):
    """A height set for the full frame, moved into the top half (the full frame's graphics area above the head, from
    about 150 px down, shrunk)."""
    return int(PANEL_TOP + max(0.0, _num(y, 150) - 150) * SHRINK)


def _extent(c):
    """Roughly how far down a placed card reaches: (top, bottom) in px."""
    y = _num(c.get("y"), PANEL_TOP)
    if c.get("type") == "popup":
        s = _num(c.get("size"), 360)
        return y - s / 2, y + s / 2
    if c.get("type") == "title":
        n = len(str(c.get("text", "")).split("/"))
        return y, y + n * _num(c.get("size"), 150) * _num(c.get("scale"), SHRINK) * 0.9
    return y, y + 300


def _groups(cards, phrase_end):
    """Cards that start while the first of their group is still up belong together (a title in 2 parts, 2 pictures side
    by side): they show and leave together."""
    out = []
    for c in sorted(cards, key=lambda c: _num(c.get("start"), 0)):
        a = _num(c.get("start"), 0)
        if out:
            g0 = out[-1][0]
            a0 = _num(g0.get("start"), 0)
            b0 = _num(g0.get("end"), 0) if isinstance(g0.get("end"), (int, float)) else phrase_end(a0)
            if a < min(b0, a0 + 1.5):
                out[-1].append(c)
                continue
        out.append([c])
    return out


def prepare(cards, dur, phrase_end):
    """Cards for a split-screen reel: converted, placed in the top panel, and held so one graphic (or one group shown
    together) is up at a time and the panel is never left empty between them. A group whose heights were set for the full
    frame (any of them above the panel) is moved into the panel as a whole, so its parts keep their order. Returns
    (cards, notes, gaps); gaps are (start, end) stretches over 1 s with no graphic, for the build to report."""
    out, notes = [], []
    for c in cards:
        if not isinstance(c, dict):
            continue
        c2, note = convert(dict(c))
        if note:
            notes.append(note)
        if c2 is None:
            continue
        # the split screen is one flat picture: nothing goes behind the presenter, and captions keep running under titles
        c2.pop("layer", None)
        c2.setdefault("quiet", False)
        out.append(c2)
    main = [c for c in out if c.get("type") not in EXTRAS]
    groups = _groups(main, phrase_end)
    for g in groups:
        ys = [c for c in g if "y" in c and c.get("type") in PANEL_Y or (c.get("type") == "popup" and "y" in c)]
        if any(_num(c.get("y"), PANEL_TOP) < PANEL_TOP for c in ys):
            for c in ys:
                c["y"] = _from_full(c["y"])
                if c.get("type") == "popup" and c.get("size"):
                    c["size"] = int(_num(c["size"], 360) * SHRINK)
                if c.get("type") == "title" and "scale" not in c:
                    c["scale"] = SHRINK
            # then the group as a whole is centred in the panel
            ext = [_extent(c) for c in ys]
            top, bottom = min(e[0] for e in ext), max(e[1] for e in ext)
            shift = max(PANEL_TOP - top, center_y(bottom - top) - top)
            for c in ys:
                c["y"] = int(c["y"] + shift)
    # a title in 2 parts gets 1 accent word, on its last part
    for g in groups:
        titles = [c for c in g if c.get("type") == "title"]
        for c in titles[:-1]:
            c.setdefault("auto_accent", False)
    for c in out:
        place(c)
    for k, g in enumerate(groups):
        a = min(_num(c.get("start"), 0) for c in g)
        ends = [
            _num(c.get("end"), 0) if isinstance(c.get("end"), (int, float)) else phrase_end(_num(c.get("start"), 0))
            for c in g
        ]
        nxt = min(_num(c.get("start"), dur) for c in groups[k + 1]) if k + 1 < len(groups) else dur
        for c, b in zip(g, ends):
            if c.get("hold", True) is not False:
                # held to the next graphic (or the end), and cut short where the next one starts: one at a time
                b = nxt
            c["end"] = round(max(_num(c.get("start"), 0) + 0.5, min(b, nxt, dur)), 3)
    gaps, t = [], 0.0
    for c in sorted(main, key=lambda c: _num(c.get("start"), 0)):
        a = _num(c.get("start"), 0)
        if a - t > 1.0:
            gaps.append((round(t, 2), round(a, 2)))
        t = max(t, _num(c.get("end"), a))
    if dur - t > 1.0:
        gaps.append((round(t, 2), round(dur, 2)))
    return out, notes, gaps


def seam_chunks(captions, most=3):
    """Captions as labels of at most `most` words, split evenly (4 words = 2 + 2, 5 = 3 + 2), each starting on its first
    word and ending where the next starts."""
    out = []
    for c in captions:
        ws = c.get("words") or []
        if len(ws) <= most:
            out.append(c)
            continue
        n = math.ceil(len(ws) / most)
        size = [len(ws) // n + (1 if j < len(ws) % n else 0) for j in range(n)]
        k = 0
        parts = []
        for s in size:
            parts.append(ws[k : k + s])
            k += s
        for j, part in enumerate(parts):
            a = c["start"] if j == 0 else part[0]["t"]
            b = parts[j + 1][0]["t"] if j + 1 < len(parts) else c["end"]
            out.append(
                {
                    **{k_: v for k_, v in c.items() if k_ not in ("words", "start", "end")},
                    "start": a,
                    "end": max(b, a + 0.2),
                    "words": part,
                }
            )
    return out


def crop(head, zoom="auto", face_y=520):
    """How the presenter's 1080x1920 clip sits in the 1080x960 bottom half: (scale, cx, head_top) for roundup.face_video.
    head = framing_check.find_head's box (fractions of the frame) or None."""
    if head:
        z = _num(zoom, 0) if zoom != "auto" else max(1.0, min(1.5, 0.36 / max(head.get("w", 0.36), 0.05)))
        return max(0.8, min(1.6, z)), head.get("cx", 0.5), head.get("top")
    z = 1.0 if zoom == "auto" else max(0.8, min(1.6, _num(zoom, 1.0)))
    return z, 0.5, None


def crop_check(head):
    """Can this framing give a usable face-and-shoulders bottom half? {"state": pass | note | retake | skipped, detail, fix}."""
    if not head:
        return {
            "state": "skipped",
            "detail": "Couldn't find your head, so the split-screen crop couldn't be checked.",
            "fix": "Check by eye: your face and shoulders should fill the middle of the frame.",
        }
    scale, cx, top = crop(head)
    face_h = head.get("h", 0.2) * H * scale  # the head's height inside the bottom half, in px
    chin = (head["top"] + head.get("h", 0.2)) * H
    left, right = head["cx"] - head.get("w", 0.3) / 2, head["cx"] + head.get("w", 0.3) / 2
    if face_h > 960 * 0.62:
        return {
            "state": "retake",
            "detail": "You're so close that your face would fill the whole bottom half, with no shoulders.",
            "fix": "Step back so your head and shoulders fit with room around them.",
        }
    if chin > H * 0.9:
        return {
            "state": "retake",
            "detail": "You sit so low in the frame that the bottom half would cut off below your chin.",
            "fix": "Raise the phone or sit up so your face is in the upper middle of the frame.",
        }
    if left < 0.01 or right > 0.99:
        return {
            "state": "retake",
            "detail": "Your head touches the edge of the frame, so the bottom half would cut it off.",
            "fix": "Move to the middle of the frame.",
        }
    if face_h < 960 * 0.22:
        return {
            "state": "note",
            "detail": "You're far from the camera: in the bottom half your face will look small.",
            "fix": "Step closer. Your head should be about a third of the frame's width.",
        }
    if not 0.3 <= cx <= 0.7 and scale <= 1.0:
        return {
            "state": "note",
            "detail": "You're off to one side, so you won't be centred in the bottom half.",
            "fix": "Stand in the middle of the frame.",
        }
    return {"state": "pass", "detail": "Your face and shoulders crop well into the bottom half."}


def frame_html(bg, line, header, header_font, header_color, face):
    """The panel behind every graphic (its colour, a thin frame and a header strip) and the presenter in the bottom half.
    `face` is roundup.face_video's html for the bottom half."""
    hdr = f'<div class="sfh" style="{header_font};color:{header_color}">{header}</div>' if header else ""
    return (
        f'<div id="splitf" class="splitf" style="background:{bg}">'
        f'<div class="sfr" style="border-color:{line}"></div>{hdr}'
        f'<div class="sfl" style="background:{line}"></div>'
        f'<div class="spb">{face}</div></div>'
    )


def panel_box():
    """(x, y, w, h) of a picture or recording in the top panel."""
    return 70, PANEL_TOP + 10, 940, PANEL_BOTTOM - PANEL_TOP - 10


def seam_label(cid, words_html, font_css, bg, color):
    """A caption on the seam: a small box in the accent colour."""
    return (
        f'<div id="{cid}" class="cap seam" style="top:{SEAM - CAP_BOX_H // 2}px">'
        f'<span class="sb" style="{font_css};background:{bg};color:{color}">{words_html}</span></div>'
    )


CSS = f"""
.splitf {{ position: absolute; inset: 0; overflow: hidden; }}
.splitf .spb {{ position: absolute; left: 0; top: {SEAM}px; width: 1080px; height: {H - SEAM}px; overflow: hidden; background: #000; }}
.sfr {{ position: absolute; left: 28px; right: 28px; top: 236px; height: {SEAM - 236 - 28}px; border: 3px solid; border-radius: 26px; opacity: .35; }}
.sfh {{ position: absolute; left: 60px; top: 222px; padding: 0 14px; letter-spacing: .16em; text-transform: uppercase; line-height: 28px; }}
.sfl {{ position: absolute; left: 0; right: 0; top: {SEAM - 3}px; height: 6px; }}
.cap.seam {{ left: 0; right: 0; text-align: center; line-height: 1; text-shadow: none !important; -webkit-text-stroke: 0 !important; }}
.cap.seam .sb {{ display: inline-block; padding: 12px 30px 14px; border-radius: 14px; letter-spacing: -.01em; white-space: nowrap; box-shadow: 0 8px 22px rgba(0,0,0,.22); }}
.cap.seam span span {{ background: transparent !important; padding: 0 !important; margin: 0 !important; color: inherit !important; text-shadow: none !important; }}
.pnl {{ position: absolute; overflow: hidden; border-radius: 26px; box-shadow: 0 18px 44px rgba(0,0,0,.22); background: #000; }}
.shot .vp {{ height: 560px; }}
.imgs {{ top: 290px; }}
"""
