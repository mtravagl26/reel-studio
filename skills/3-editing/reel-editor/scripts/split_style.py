"""Added by By Mel Ross (0.61.0): the Split screen style. A talking-head reel where the presenter stays in the bottom half
the whole reel and the top half always shows a graphic for the idea being said; captions are a small boxed label of 2 or 3
words on the seam between the halves. No full-screen cuts back to the presenter.

edit.json "layout": "split" turns it on (the home page's Talking head > Split screen asks for it). Optional settings:

  "split": {"zoom": "auto" | 0.8-1.6,   how close the bottom half is cropped (auto: head about a third of the width)
            "face_y": 520,               where the eyes sit in the original frame, when the head can't be found
            "header": "HARBOR & CO",     the small words in the panel's header strip (default: brand.json "handle" or "name")
            "bg": "#hex",                the panel's colour (default: the brand's light colour)
            "bar": "#hex" | false}       the bar over the panel (default: the brand's main colour; false: none)

build_reel.py does the drawing with the split-screen parts that already exist in roundup.py (the presenter's video crop and
the picture panel); this module only decides where things go:

  prepare()      moves every card into the top panel (default heights, smaller titles), turns full-frame kinds into ones
                 that fit the panel, and holds each graphic until the next one starts so the panel is never empty
  seam_chunks()  splits captions into labels of 2 or 3 words that are whole phrases
  crop()         how the presenter's clip is cropped into the bottom half
  crop_check()   whether a clip's framing can give a usable face-and-shoulders bottom half (framing_check.py shows it)
"""

W, H = 1080, 1920
SEAM = 960  # the line between the top panel and the presenter
PANEL_TOP = 270  # graphics start under Instagram's top bar (220 px) and the panel's header strip
PANEL_BOTTOM = 900  # and stop above the seam label
HOOK_BY = 1.0  # a first graphic that starts within this many seconds is on screen from frame 1
BAR_H = 204  # the bar over the panel: the stretch Instagram's own buttons cover
CAP_PX = 50  # the seam label's text size
CAP_BOX_H = 74  # its height with the box

TITLE_SCALE = 1.2  # a title with no size of its own: big enough to fill the panel's width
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
    "chrome": 600,  # 0.63.0: the centre of a chrome word, in the top panel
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


def _title_scale(c):
    """A title with no size of its own: 1 or 2 lines are made bigger to fill the panel, 3 or more keep to its height."""
    return TITLE_SCALE if len(str(c.get("text", "")).split("/")) <= 2 else SHRINK


def place(c):
    """Default spot in the top panel for a card with none of its own. Changes the card in place."""
    t = c.get("type")
    if t in PANEL_Y and "y" not in c and t not in ("title", "tiles"):
        c["y"] = PANEL_Y[t]
    if t == "title":
        # titles are fitted for the full frame; the panel is a third of its height. With no height of their own they are
        # centred in the panel once their size is known (build_reel.py)
        if "scale" not in c:
            c["scale"] = _title_scale(c)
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
    if t == "tiles" and "y" not in c:
        c["_panel_center"] = True  # the block is centred once its size is known (build_reel.py)
    if t == "popup" and not ("x" in c and "y" in c):
        pos = c.get("pos") or "center"
        col = 280 if "left" in pos else 800 if "right" in pos else 540
        size = _num(
            c.get("size"), 440 if str(c.get("src", "")).lower().endswith((".mp4", ".mov", ".m4v", ".webm")) else 360
        )
        c.update(pos="custom", x=col, y=585, size=int(min(max(size, 460), 480 if col != 540 else 600)))
    return c


def tile_grid(n, label_h, gap):
    """(columns, tile size, top) for n tiles in the top panel: the biggest tiles that fit under the label, in as few rows
    as that takes (a 2nd row only when it makes them clearly bigger), with the whole block centred in the panel."""
    best = (n, 0)
    for cols in range(n, 0, -1):
        rows = -(-n // cols)
        wide = (W - 140 - gap * (cols - 1)) / cols
        tall = (PANEL_BOTTOM - PANEL_TOP - label_h - gap * (rows - 1)) / rows / 1.08
        size = int(min(wide, tall, 330))
        if size > best[1] * 1.15:
            best = (cols, size)
    cols, size = best
    rows = -(-n // cols)
    return cols, size, center_y(label_h + rows * int(size * 1.08) + gap * (rows - 1))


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
                    c["scale"] = _title_scale(c)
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
    # the first graphic is up from the first frame, already drawn: a panel that fills in half a second late reads as empty
    if groups and min(_num(c.get("start"), 0) for c in groups[0]) <= HOOK_BY:
        for c in groups[0]:
            if _num(c.get("start"), 0) <= HOOK_BY:
                c["start"] = 0.0
                c["_instant"] = True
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


# Words a label must not end on, or be all by itself: they belong to what comes next ("the", "of", "that", "now search the").
_OPEN = set(
    "a an the this that these those my your our his her its their some any no every each "
    "of to in on at by for with from into onto over under about after before between through without than as like "
    "and or but so if when while because that which who whose where "
    "is are was were am be been being do does did has have had will would can could should may might must "
    "i you we they he she it there here "
    "not just very really also then now once most more less all both".split()
)


def _bare(w):
    return str(w.get("text", "")).strip().lower().strip(".,!?;:\"'()[]…-")


def _stops(w):
    """The word ends a sentence or a clause (the transcript's own punctuation)."""
    return str(w.get("text", "")).strip()[-1:] in ".!?;:,…"


_SOFT = set(
    "i you we they he she it there here then now also really just very not once had has have did do does".split()
)
_STARTS = _OPEN | set("one so every let once first next".split())


def _opens(w):
    """The word starts a sentence: it has a capital and is an everyday word, not a name ("And", "So", "One"; not "I")."""
    t = str(w.get("text", "")).strip()
    b = _bare(w)
    return t[:1].isupper() and b in _STARTS and b != "i" and not b.startswith("i'")


def _label_cost(ws, last):
    """How badly these words read as one seam label. `last`: they end the sentence, where any ending is a natural one."""
    n, end = len(ws), ws[-1]
    cost = {1: 6.0, 2: 0.0, 3: 0.0, 4: 5.0}[n]
    if n == 1 and _bare(end) in _OPEN:
        cost += 100  # "that" alone
    if not last and not _stops(end) and _bare(end) in _OPEN:
        # "now search the": the article belongs to the next label. "and then I" reads less broken, so it costs less
        cost += 5 if _bare(end) in _SOFT else 12
    if _stops(end):
        cost -= 1.5  # ends where the speaker pauses
    if any(_stops(w) and str(w.get("text", "")).strip()[-1:] in ".!?" for w in ws[:-1]):
        cost += 20  # a sentence end in the middle of a label
    if n > 1 and _bare(ws[0]) in _OPEN:
        cost -= 0.5  # "of the team", "and it works": starts where a phrase starts
    return cost


def _phrases(ws):
    """One sentence's words as labels of 2 or 3 words (1 or 4 only where nothing else reads right), each a whole phrase:
    none ends on an article, a preposition or another word that belongs to what follows."""
    n = len(ws)
    best = [(0.0, 0)] + [(float("inf"), 0)] * n
    for j in range(1, n + 1):
        for size in (1, 2, 3, 4):
            i = j - size
            if i < 0 or best[i][0] == float("inf"):
                continue
            cost = best[i][0] + _label_cost(ws[i:j], j == n)
            if cost < best[j][0]:
                best[j] = (cost, i)
    out, j = [], n
    while j > 0:
        i = best[j][1]
        out.append(ws[i:j])
        j = i
    return out[::-1]


def seam_chunks(captions, most=3, pause=0.45):
    """Captions as seam labels: whole phrases of 2 or 3 words that end on a natural break. The caption lines are joined back
    into sentences first (a line ends a sentence when its last word has a full stop, or the speaker pauses for `pause` s
    before the next line), then each sentence is cut where it reads best. A label starts on its first word and ends where
    the next starts."""
    caps = [c for c in captions if c.get("words")]
    rest = [c for c in captions if not c.get("words")]
    runs = []
    for c in caps:
        prev = runs[-1][-1] if runs else None
        last = prev["words"][-1] if prev else None
        joined = (
            prev is not None
            and str(last.get("text", "")).strip()[-1:] not in ".!?"
            and c["start"] - prev["end"] < pause
            and prev.get("pos") == c.get("pos")
        )
        if joined:
            runs[-1].append(c)
        else:
            runs.append([c])
    out = list(rest)
    for run in runs:
        ws = [(w, c) for c in run for w in c["words"]]
        # a transcript without full stops still shows where a sentence starts: a capital on an everyday word ("And", "So")
        cuts = [0] + [k for k in range(1, len(ws)) if _opens(ws[k][0]) and not _stops(ws[k - 1][0])] + [len(ws)]
        parts = [p for a_, b_ in zip(cuts, cuts[1:]) for p in _phrases([w for w, _ in ws[a_:b_]])]
        k = 0
        for j, part in enumerate(parts):
            src = ws[k][1]
            k += len(part)
            a = run[0]["start"] if j == 0 else part[0]["t"]
            b = parts[j + 1][0]["t"] if j + 1 < len(parts) else run[-1]["end"]
            out.append(
                {
                    **{k_: v for k_, v in src.items() if k_ not in ("words", "start", "end")},
                    "start": a,
                    "end": max(b, a + 0.2),
                    "words": part,
                }
            )
    return sorted(out, key=lambda c: c["start"])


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


def frame_html(bg, line, header, header_font, header_color, face, bar=None):
    """The panel behind every graphic (its colour, a thin frame and a header strip) and the presenter in the bottom half.
    `face` is roundup.face_video's html for the bottom half. `bar`: the colour of the bar over the panel. Instagram draws
    its own buttons over the top 220 px, so no graphic can go there; the bar makes that stretch part of the design
    instead of a blank band."""
    top = f'<div class="sft" style="background:{bar}"></div>' if bar else ""
    hdr = f'<div class="sfh" style="{header_font};color:{header_color}">{header}</div>' if header else ""
    return (
        f'<div id="splitf" class="splitf" style="background:{bg}">'
        f'{top}<div class="sfr" style="border-color:{line}"></div>{hdr}'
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
.sft {{ position: absolute; left: 0; right: 0; top: 0; height: {BAR_H}px; }}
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
