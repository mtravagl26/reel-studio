#!/usr/bin/env python3
"""Bridge between a reel folder and the Reel Review page.
  export <reel> <proposal.json> <out-dir>   build reel.json (the page's data) + assets to upload
  import <reel> <review.json>               turn the person's decisions into edl.json + edit.json for cut.py/render.sh
The cut timeline is computed by review/core.js (run with node), the same file the page uses, so review and render agree.

proposal.json (Claude writes this per reel):
  {"title", "proposedCut": [[srcStart, srcEnd], ...] (kept lines), "accentWords": ["claude", ...],
   "cards": [{"id","type","kind","what","anchor":"word","after":srcSec,"end_anchor"?,"place":[x,y,w,h], "sfx":{"name","db"}, ...build_reel fields}]}

   An alternate may also carry "why" (one short reason it is recommended, shown on its tile) and "lookId" (a Style Menu look id).
   The Edit page offers them as "Try another"; the pick swaps in at the same words and builds with no further help.
"""

import json, os, re, shutil, subprocess, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pacing import pacing

HERE = Path(__file__).resolve().parent
CORE = HERE.parent / "review" / "core.js"
HOME = Path(os.environ.get("REELS_HOME", "~/reels")).expanduser()
norm = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())


def raw_clip(reel):  # the raw clip's name keeps its extension (raw.mov from an iPhone, raw.mp4 from Android)
    return next(iter(sorted(reel.glob("raw.*"))), reel / "raw.mov")


def node(reel_json, decisions):
    # data goes in on stdin: long clips would overflow the command-line length limit
    js = f"""const C=require({json.dumps(str(CORE))});const I=JSON.parse(require("fs").readFileSync(0,"utf8"));const R=I.r,D=I.d;
const P=C.plan(R,D);process.stdout.write(JSON.stringify({{spans:P.spans,cutDur:P.cutDur,pauses:P.pauses,speed:P.speed,speedPick:C.speedPick(D),
captions:C.captions(R,D,P),graphics:C.graphics(R,D,P),hash:C.hash(D)}}));"""
    return json.loads(
        subprocess.run(
            ["node", "-e", js],
            input=json.dumps({"r": reel_json, "d": decisions}),
            capture_output=True,
            text=True,
            check=True,
        ).stdout
    )


SIZABLE = (
    "title",
    "arctitle",
    "note",
    "quote",
    "sticker",
    "popup",
    "polaroids",
    "xlist",
    "stat",
)  # build_reel.py reads "scale" on these
# the kinds whose "y" (top edge) can be set, same list as FIELDS in review/editor-core.mjs
MOVES_UP_DOWN = ("tag", "title", "cta", "quote", "chips", "columns", "note", "shot", "stat")


def _cap_style(b):
    """How captions look under a themed brand, in the words the page's Captions box uses."""
    caps, cols, hl, tiles = (
        b.get("captions") or {},
        b.get("colors") or {},
        b.get("caption_highlight") or {},
        b.get("caption_tiles") or {},
    )
    return {
        "size": caps.get("size", 104),
        "words": cols.get("caption", "#FFFFFF"),
        "text": hl.get("text") or cols.get("caption_accent", "#FF7DB8"),
        "bg": hl.get("bg") or tiles.get("bg") or "none",
        "box": caps.get("bg") or tiles.get("box") or "none",
        "mode": caps.get("mode", "phrase"),
    }


def _sfx_library():
    try:
        mf = json.load(open(Path(__file__).resolve().parent.parent / "assets" / "sfx-manifest.json"))
        return {e["name"] for e in mf.get("effects", [])}
    except Exception:
        return set()


def _sfx_choice():
    try:
        v = json.load(open(HOME / "brand.json")).get("sfx")
    except Exception:
        v = None
    return v if v in ("none", "subtle", "lots") else None


def export(reel, proposal, out):
    out.mkdir(parents=True, exist_ok=True)
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import theme as _theme  # Added by By Mel Ross (themes)

    brand = _theme.load_brand(HOME, reel, quiet=True)
    src = [w for w in json.load(open(reel / "transcript.json")) if w["text"].strip()]
    words = [{"text": w["text"], "s": round(w["start"], 3), "e": round(w["end"], 3)} for w in src]
    # Whisper's word times run back to back, hiding pauses. Measure real silences in the cleaned voice (threshold just
    # above this clip's noise floor) and pull word edges back to them, so pauses show up as gaps the review can trim.
    import array, math, wave

    wf = wave.open(str(reel / "voice.wav"))
    sr = wf.getframerate()
    pcm = array.array("h")
    pcm.frombytes(wf.readframes(wf.getnframes()))
    hop = int(sr * 0.05)
    lev = sorted(
        20 * math.log10(max(1.0, math.sqrt(sum(x * x for x in pcm[i : i + hop : 4]) / (hop / 4))) / 32768)
        for i in range(0, len(pcm) - hop, hop)
    )
    thresh = min(lev[len(lev) // 10] + 5, -20)
    sd = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-i",
            str(reel / "voice.wav"),
            "-af",
            f"silencedetect=noise={thresh:.1f}dB:d=0.15",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
    ).stderr
    sil = list(
        zip(
            map(float, re.findall(r"silence_start: ([\d.]+)", sd)), map(float, re.findall(r"silence_end: ([\d.]+)", sd))
        )
    )
    for a, b in sil:
        for w in words:
            if w["s"] < a < w["e"] and a - w["s"] > 0.08:
                w["e"] = round(a, 3)
            elif a <= w["s"] < b and w["e"] - b > 0.08:
                w["s"] = round(b, 3)
    # fillers ("um", "uh") found by tighten.py's Whisper pass: slot them in as removable words
    fj = reel / "fillers.json"
    if fj.exists():
        import false_starts as _fs

        _tr = json.load(open(fj))["transcription"]
        for _k, t in enumerate(_tr):
            txt = t["text"].strip()
            # 0.26.0: the filler pass also writes down a stumbled word said twice ("with with") that the main pass tidied away
            stumble = (
                _k + 1 < len(_tr)
                and norm(txt)
                and norm(txt) == norm(_tr[_k + 1]["text"])
                and norm(txt) not in _fs.OK_TWICE
                and _tr[_k + 1]["offsets"]["from"] - t["offsets"]["to"] < 1000
            )
            if norm(txt) in set(pacing(brand)["fillers"]) or stumble:
                s, e = t["offsets"]["from"] / 1000, t["offsets"]["to"] / 1000
                if not any(w["s"] < e - 0.05 and w["e"] > s + 0.05 for w in words):
                    words.append(
                        {
                            "text": txt.strip(",.").lower(),
                            "s": round(s, 3),
                            "e": round(max(e, s + (0.12 if stumble else 0.25)), 3),
                            "filler": True,
                            **({"stumble": True} if stumble else {}),
                        }
                    )
                else:  # Whisper folded the um into a neighbouring word: split it off so cutting it removes its audio
                    e = round(max(e, s + (0.12 if stumble else 0.25)), 3)
                    for w in words:
                        if w["s"] < e - 0.05 and w["e"] > s + 0.05 and not w.get("filler"):
                            # starts with the um: start after it
                            if w["s"] >= s - 0.05:
                                w["s"] = round(min(e, w["e"] - 0.05), 3)
                            elif w["e"] <= e + 0.05:
                                w["e"] = round(s, 3)  # word ends with the um: end before it
                    words.append(
                        {
                            "text": txt.strip(",.").lower() if stumble else "um",
                            "s": round(s, 3),
                            "e": e,
                            "filler": True,
                            **({"stumble": True} if stumble else {}),
                        }
                    )
        words.sort(key=lambda w: w["s"])
    keep = proposal["proposedCut"]
    proposed_cut = [
        i
        for i, w in enumerate(words)
        if not w.get("filler") and not any(a <= (w["s"] + w["e"]) / 2 <= b for a, b in keep)
    ]
    # Added by By Mel Ross (0.26.0): false starts (doubled words, restarted phrases, broken-off words, a sentence said twice)
    # are added to the proposed cut and labelled on the page. The person unticks any they want to keep.
    import false_starts

    false = false_starts.find(words, proposed_cut)
    # Modified by By Mel Ross: "keep this repeat" is a decision stored with the review decisions (keepRepeats), so a re-export
    # leaves those out of the proposed cut instead of cutting them again. The page still lists them, with a keep/cut toggle.
    try:
        _dec = json.load(open(reel / "review_db" / "review" / "current.json"))
    except (OSError, ValueError):
        _dec = {}
    _keep = false_starts.kept(_dec if isinstance(_dec, dict) else {})
    for f in false:
        f["text"] = " ".join(words[i]["text"] for i in f["w"])
        f["at"] = words[f["w"][0]]["s"]
        f["keep"] = false_starts.is_kept(f, _keep)
    proposed_cut = sorted(set(proposed_cut) | {i for f in false if not f["keep"] for i in f["w"]})
    json.dump(false, open(reel / "false_starts.json", "w"), indent=1)
    # pauses Claude keeps on purpose: after a question or exclamation, or longer than 0.8 s after a sentence end
    keep_pauses = [
        i
        for i in range(len(words) - 1)
        if re.search(r"[?!]$", words[i]["text"])
        or (re.search(r"[.]$", words[i]["text"]) and words[i + 1]["s"] - words[i]["e"] > 0.8)
    ]
    acc = set(proposal.get("accentWords", []))
    mode = brand.get("captions", {}).get("mode", "phrase")
    caps, cur = [], []
    for i, w in enumerate(words):
        if w.get("filler"):
            continue
        cur.append(i)
        nxt = next((j for j in range(i + 1, len(words)) if not words[j].get("filler")), None)
        if (
            mode == "word"
            or len(cur) >= 3
            or re.search(r"[.,!?;:]$", w["text"])
            or (nxt and words[nxt]["s"] - w["e"] > 0.35)
        ):
            caps.append({"w": cur, "acc": [k for k in cur if norm(words[k]["text"]) in acc]})
            cur = []
    if cur:
        caps.append({"w": cur, "acc": [k for k in cur if norm(words[k]["text"]) in acc]})
    board = []
    ENTRANCE_SFX = {
        "title": ("snap", -11),
        "block": ("swish", -12),
        "card": ("swish", -13),
        "tag": ("pop", -14),
        "note": ("swish", -13),
        "cta": ("coin", -12),
        "shot": ("swish", -12),
        "image": ("swish", -13),
        "sticker": ("pop", -13),
        "popup": ("pop", -13),
        "orbit": ("whoosh", -15),
        "polaroids": ("swish", -13),
        # the first sound each card type plays in build_reel.py
        "xlist": ("swish", -13),
        "stat": ("pop", -13),
        "tiles": ("swish", -13),
        "page": ("swish", -12),
        "motion": ("swish", -12),
        "follow": ("sparkle", -12),
        # 0.31.0: the Roundup layout
        "chapter": ("swish", -13),
        "split": ("swish", -14),
        "inset": ("swish", -14),
    }
    # Modified by By Mel Ross: "after" is a hint, not a floor. The word's nearest start is taken (card_timing.find_anchor), a
    # card is never dropped quietly, and the ones that cannot be placed are named here and in the next build's notes.
    import card_timing as _ct

    _anchor_notes, _unplaced = [], []
    for c in proposal["cards"]:
        _what = f'{c.get("type", "graphic")} "{c["id"]}"'
        hit = _ct.find_anchor(words, c.get("anchor", ""), c.get("after"))
        if hit is None:
            _unplaced.append(
                f'{_what} was NOT placed: the word "{c.get("anchor", "")}" is not in the transcript'
                + (f' (looked near {float(c["after"]):.1f} s)' if c.get("after") is not None else "")
                + ". Fix its anchor in proposal.json and export again"
            )
            continue
        if hit["note"]:
            _anchor_notes.append(
                f'{_what} was placed on {hit["how"]} word "{words[hit["i"]]["text"]}" at {words[hit["i"]]["s"]:.2f} s: {hit["note"]}'
            )
        hits = [hit["i"]]
        g = {k: v for k, v in c.items() if k not in ("anchor", "after", "end_anchor")}
        # Added by By Mel Ross (0.16.0): the build gives each graphic an entrance sound by its type even when the plan names none,
        # but the review page only listed sounds the plan named, so its Sound effects list could be empty for a reel that has
        # sounds. The page now shows the sound the build will use (same name and level), so it can be heard and switched off.
        # listed even when sounds are off, so the page can show what switching them on gives
        if "sfx" not in g and g.get("type") in ENTRANCE_SFX:
            g["sfx"] = {"name": ENTRANCE_SFX[g["type"]][0], "db": ENTRANCE_SFX[g["type"]][1]}
        # Added by By Mel Ross (0.57.0): "alts", up to 3 other ways to show this line, for the Edit page's "Try another".
        # Each needs a "type"; anything that would move it (its own id, anchor or words) is dropped, so an alternate
        # always sits where the graphic it replaces sits.
        if "alts" in g:
            alts = [
                {k: v for k, v in a.items() if k not in ("id", "anchor", "after", "end_anchor", "w0", "w1", "alts")}
                for a in (g["alts"] if isinstance(g["alts"], list) else [])
                if isinstance(a, dict) and isinstance(a.get("type"), str) and a["type"]
            ][:3]
            if alts:
                g["alts"] = alts
            else:
                del g["alts"]
        g["w0"] = hits[0]
        if c.get("end_anchor"):
            e = [i for i, w in enumerate(words) if norm(w["text"]) == norm(c["end_anchor"]) and i >= hits[0]]
            if e:
                g["w1"] = e[0]
            else:
                _anchor_notes.append(
                    f'{_what} has end_anchor "{c["end_anchor"]}", which is not said after its start word, so it ends with its phrase'
                )
        board.append(g)
    for _n in _unplaced + _anchor_notes:
        print("NOTE (tell them):", _n)
    _ct.save_notes(reel, "export", _unplaced)  # the build repeats these as notes on the page until the next export fixes them
    reel_json = {
        "title": proposal["title"],
        "srcDur": float(
            subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(raw_clip(reel))],
                capture_output=True,
                text=True,
            ).stdout
        ),
        "speed": pacing(brand)["speed"],
        "pacing": pacing(brand),
        "words": words,
        "proposedCut": proposed_cut,
        "keepPauses": keep_pauses,
        "captions": caps,
        "board": board,
        "falseStarts": false,
        "sfxOn": brand.get("sfx", "subtle") != "none",
        # 0.40.1: what the person set for every reel ("none" | "subtle" | "lots"), or None when they never chose. With None
        # the page follows the look: on, except a look marked "quiet".
        "sfxChoice": _sfx_choice(),
        # 0.16.0: the color box starts from these
        "colors": {
            k: brand.get("colors", {}).get(k, d_)
            for k, d_ in (("main", "#141414"), ("pop", "#B9C8A5"), ("light", "#FFFFFF"))
        },
        "style": {
            "capSize": brand["captions"].get("size", 104),
            "capY": brand["captions"].get("y", 1250),
            "mode": mode,
            "editorial": brand["captions"].get("style") == "editorial",
            "cap": brand["colors"].get("caption", "#FFFFFF"),
            "acc": (brand.get("caption_highlight") or {}).get("text")
            or brand["colors"].get("caption_accent", "#FF7DB8"),
            "accBg": (brand.get("caption_highlight") or {}).get("bg") or "none",
            # 0.27.0: a box behind all the words   # 0.23.0: the box behind the highlighted word
            "capBox": brand["captions"].get("bg") or "none",
            "main": brand["colors"]["main"],
            "case": brand["captions"].get("case", "lower"),
            # 0.26.0: captions high or low, and the 3 zones a caption can be moved to (same numbers as build_reel.py)
            "layout": (json.load(open(reel / "edit.json")) if (reel / "edit.json").exists() else {}).get("layout")
            or brand.get("layout")
            or "captions-low",
            "zones": {
                "top": brand["captions"].get("y_high", 290),
                "middle": 900,
                "bottom": brand["captions"].get("y", 1250),
                # 0.61.0: the Split screen style's captions, on the seam between the halves (split_style.py)
                "seam": 923,
            },
        },
        "grade": brand.get("grade"),
        # Added by By Mel Ross (0.9.0): the themes this machine has, for the page's "Look for this reel" picker
        # 0.46.1: the caption look with no look laid over the brand, for the page's Captions box
        "capsBase": _cap_style(_theme.load_brand(HOME, None, "none", quiet=True)),
        "themes": [
            {
                "id": n,
                # 0.46.1: what captions look like under this look, so the Captions box shows the truth when a look is picked
                "caps": _cap_style(_theme.load_brand(HOME, None, n, quiet=True)),
                "name": json.load(open(p / "theme.json")).get("name", n),
                "summary": json.load(open(p / "theme.json")).get("summary", ""),
                "quiet": json.load(open(p / "theme.json")).get("sfx_default")
                == "none",  # 0.40.1: starts with no sound effects
            }
            for n, p in _theme.available(HOME).items()
        ],
        "theme": (brand.get("_theme") or {}).get("name", ""),
        # Added by By Mel Ross (0.10.1): the brand's graphics amount, for the dial on the Graphics tab
        "graphicsAmount": {"minimal": "few", "balanced": "some", "busy": "lots"}.get(
            brand.get("graphics", "balanced"), "some"
        ),
    }
    P = node(reel_json, {"cut": proposed_cut})
    if false:
        nk = sum(1 for f in false if f["keep"])
        print(
            f'FALSE STARTS: {len(false) - nk} found and added to the proposed cut (listed in false_starts.json). They show on the review page as "false start" with a keep/cut toggle; the person\'s choice is remembered, so it holds after the next export.'
            + (
                f" {nk} more were found again but left in, because the person chose to keep them earlier."
                if nk
                else ""
            )
        )
    print(
        f"{len(words)} words ({sum(1 for w in words if w.get('filler'))} fillers), {len(caps)} captions, {len(board)} graphics, "
        f"proposed cut {P['cutDur']:.1f}s, {len(P['pauses'])} pauses ({len(keep_pauses)} kept on purpose)"
    )
    json.dump(reel_json, open(out / "reel.json", "w"))
    return reel_json


def split_words(caps):
    """One caption per word (0.34.8): each lasts until the next word starts, or its caption ends."""
    out = []
    for c in caps:
        ws = c["words"]
        for k, w in enumerate(ws):
            end = ws[k + 1]["t"] if k + 1 < len(ws) else c["end"]
            out.append(
                {**{x: y for x, y in c.items() if x != "words"}, "start": w["t"], "end": round(end, 3), "words": [w]}
            )
    return out


def group_words(caps):
    """Back from one word at a time to short phrases (0.34.8): up to 3 words, a new caption after a pause over 0.35 s."""
    out = []
    for c in caps:
        g = out[-1] if out else None
        if (
            g
            and len(g["words"]) < 3
            and c["start"] - g["end"] <= 0.35
            and g.get("pos") == c.get("pos")
            and not re.search(r"[.,!?;:]$", g["words"][-1]["text"])
        ):
            g["words"] += c["words"]
            g["end"] = c["end"]
        else:
            out.append({**c, "words": list(c["words"])})
    return out


CAPMODES = ("phrase", "spoken", "word")


def look_settings(d):
    """The reel-wide look the page's decisions produce, in edit.json's words (the same keys touchups.LOOK_KEYS names)."""
    out = {}
    if d.get("capmode") in CAPMODES:
        out["caption_mode"] = d["capmode"]
    # picked on the review page ("" = my brand as it is)
    if d.get("theme") is not None:
        out["theme"] = d["theme"] or "none"
    # 0.19.0: the master switch on the review page
    if d.get("sfxAll") in ("on", "off"):
        out["sfx"] = "subtle" if d["sfxAll"] == "on" else "none"
    # 0.16.0: colors for this reel, picked on the review page
    if isinstance(d.get("colors"), dict):
        col = {
            k: v
            for k, v in d["colors"].items()
            if k in ("main", "pop", "light") and isinstance(v, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", v)
        }
        if col:
            out["colors"] = col
    # 0.26.0: captions above the head or at the bottom; 0.61.0: "split" is the Split screen style
    if d.get("layout") in ("captions-high", "captions-low", "split"):
        out["layout"] = d["layout"]
    # 0.63.0: the captions dragged to an exact height on the page (100 to 1800, the build's own limits). The height is the low
    # position's, so a dragged reel is "captions-low" unless it is a Split screen reel (which ignores it).
    cy = d.get("capY")
    if isinstance(cy, (int, float)) and not isinstance(cy, bool) and 100 <= cy <= 1800 and out.get("layout") != "split":
        out["caption_style"] = {"y": int(cy)}
        out["layout"] = "captions-low"
    # 0.23.0: caption colors picked on the review page
    if isinstance(d.get("highlight"), dict):
        import theme as _th

        hl = _th._highlight(d["highlight"])
        if hl:
            out["caption_highlight"] = hl
    return out


def decisions_from_look(d, look):
    """The reverse: write a look that was set by hand in edit.json into the page's decisions, so the page shows what is built."""
    import theme as _th

    for k, v in look.items():
        if k == "theme":
            d["theme"] = "" if v == "none" else v
        elif k == "sfx":
            d["sfxAll"] = "off" if v == "none" else "on"
        elif k == "caption_mode":
            d["capmode"] = v
        elif k == "caption_highlight":
            d["highlight"] = _th._highlight(v)
        elif k == "caption_style":
            y = v.get("y") if isinstance(v, dict) else None
            if isinstance(y, (int, float)) and not isinstance(y, bool):
                d["capY"] = int(y)
        else:  # colors, layout: same words on both sides
            d[k] = v
    return d


def style_picks_theme(reel):
    """The look picked on the Looks page (style-picks.json), or None."""
    try:
        t = json.load(open(Path(reel) / "style-picks.json")).get("theme")
    except (OSError, ValueError, AttributeError):
        return None
    return t if isinstance(t, str) and t else None


def do_import(reel, review):
    reel_json = json.load(open(reel / "review_reel.json"))
    d = json.load(open(review)) if Path(review).exists() else {}
    # same defaults as the page's blank() + decisions(), so the build's fingerprint matches what the page computes
    d = {"restoredFillers": [], "restoredPauses": [], "trimmedPauses": [], "board": {}, "sfxOff": {}, **d}
    # [] is a real decision ("cut nothing"), not "unset"
    if d.get("cut") is None:
        d["cut"] = reel_json["proposedCut"]
    if d.get("captions") is None:
        d["captions"] = reel_json["captions"]
    # Added by By Mel Ross (0.9.0): keep what was done on the touch-ups page (or by hand in edit.json) since the last import
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import touchups

    # Modified by By Mel Ross: a repeat the person chose to keep (keepRepeats) is not cut, whatever an older cut list says
    import false_starts as _fs2

    _kept_words = {
        i
        for f in reel_json.get("falseStarts") or []
        if f.get("text") and f.get("at") is not None and _fs2.is_kept(f, _fs2.kept(d))
        for i in f["w"]
    }
    if _kept_words and any(i in _kept_words for i in d["cut"]):
        print(
            f"KEPT REPEATS: {len({i for i in d['cut'] if i in _kept_words})} word(s) of a repeat you chose to keep were still in the cut list; they stay in the reel."
        )
        d["cut"] = [i for i in d["cut"] if i not in _kept_words]
    carry = touchups.collect(reel)
    # 0.62.0: ONE look, however it was set. The page's decisions are what gets built, so a look chosen anywhere else is folded
    # into them first (and written back, below, so the page shows what is built):
    #  1. a look picked on the Looks page (style-picks.json) counts when the page has not picked one;
    #  2. a look set by hand in edit.json since the last import stays, unless the page changed that same setting too, in which
    #     case the page's choice stands and the hand edit is reported, never dropped silently.
    look_back = {}
    picked = style_picks_theme(reel)
    if d.get("theme") is None and picked:
        d["theme"] = picked
        look_back["theme"] = picked
    use, look_kept, look_lost = touchups.resolve_look(carry, look_settings(d))
    if use:
        decisions_from_look(d, use)
        look_back.update(use)
    also_cut = [i for i in touchups.cut_words(carry, reel_json["words"]) if i not in set(d["cut"])]
    # pieces dropped on the touch-ups page become cut words here
    if also_cut:
        d["cut"] = sorted(set(d["cut"]) | set(also_cut))
    if (also_cut or look_back) and Path(review).exists():
        saved = json.load(open(review))
        if also_cut:
            saved["cut"] = d["cut"]
        for k in ("theme", "sfxAll", "capmode", "highlight", "colors", "layout", "capY"):
            if look_back and k in d and d[k] != saved.get(k):
                saved[k] = d[k]
        saved["updatedAt"] = f"touch-ups-{len(d['cut'])}-{also_cut[0] if also_cut else 'look'}"
        json.dump(saved, open(review, "w"))
    P = node(reel_json, d)
    json.dump(
        {
            "source": raw_clip(reel).name,
            "audio": "voice.wav",
            "keep": [[round(a, 3), round(b, 3)] for a, b in P["spans"]],
            # 0.54.0: a speed picked for this reel on the Cut tab. cut.py and the editor use it in place of the brand's.
            # 0.55.0: always written, picked or not. The captions and graphics above are timed at this speed, so the cut
            # must use it too, even when brand.json's speed was changed (on My style) after this reel's draft was made.
            **({"speed": P.get("speedPick") or P["speed"]} if (P.get("speedPick") or P.get("speed")) else {}),
        },
        open(reel / "edl.json", "w"),
    )
    caps = [
        {
            "start": round(c["start"], 3),
            "end": round(c["end"], 3),
            "words": [
                {"text": re.sub(r"[.,!?;:]+$", "", w["text"]), "t": round(w["t"], 3), "accent": w["accent"]}
                for w in c["words"]
            ],
            # 0.26.0: moved on the review page
            **({"pos": c["pos"]} if c.get("pos") in ("top", "middle", "bottom", "hide") else {}),
        }
        for c in P["captions"]
        if not c.get("gone")
    ]
    # Added by By Mel Ross (0.34.8): how captions highlight, picked on the review page. "phrase" = only the words they mark,
    # "spoken" = each word lights up as it's said, "word" = one word at a time.
    capmode = d.get("capmode") if d.get("capmode") in ("phrase", "spoken", "word") else None
    if capmode == "word":
        caps = split_words(caps)
    elif capmode and (reel_json.get("style") or {}).get("mode") == "word":
        caps = group_words(caps)
    cards, changes, places = [], [], []
    WHERE = {
        "center": "the middle of the screen, even where it covers part of the face",
        "top-center": "the top, above the head",
        "top-left": "the top left",
        "top-right": "the top right",
        "middle-left": "left of the face",
        "middle-right": "right of the face",
        "lower": "the bottom, in the lower third (move the captions to the top for that moment if they would overlap)",
    }
    _gone, _moved = [], []  # Modified by By Mel Ross: cards whose words were cut are named, not dropped quietly
    _nm = lambda g: f'{g.get("type", "graphic")} "{g["id"]}" ({g.get("what") or g.get("text") or g.get("title") or ""})'.replace(" ()", "")
    for g in P["graphics"]:
        if g.get("gone") and g.get("state") != "d":
            _gone.append(_nm(g))
        if g.get("gone") or g["state"] == "d":
            continue
        if g.get("moved") and g.get("wk") is not None:
            _moved.append(
                f'{_nm(g)} sat on a word that is cut now, so it moved to "{reel_json["words"][g["wk"]]["text"]}" at cut {g["start"]:.1f}s'
            )
        note = ((d.get("board") or {}).get(g["id"]) or {}).get("note")
        # 0.10.2: their own pictures
        mine = [
            f
            for f in ((d.get("board") or {}).get(g["id"]) or {}).get("files") or []
            if isinstance(f, str) and re.fullmatch(r"popups/[\w.\- ]+", f)
        ]
        # Added by By Mel Ross (0.47.0): 1 picture, GIF or clip of theirs with no note is a straight swap. The build does it:
        # the graphic becomes a popup of that file, at the same time, where the outline was (or where they put it).
        swap = g["state"] == "c" and len(mine) == 1 and not (note or "").strip()
        if g["state"] == "c" and not swap:
            changes.append(
                f"{g['id']} @ cut {g['start']:.1f}s: {note or '(no note)'}"
                + (f". Use their own picture(s), already in the reel folder: {', '.join(mine)}" if mine else "")
            )
        spec = {
            k: v
            for k, v in g.items()
            if k
            not in (
                "id",
                "kind",
                "what",
                "w0",
                "w1",
                "state",
                "place",
                "moved",
                "wk",
                "gone",
                "dragged",
                "placed",
                "guessed",
                "mine",
                "alts",  # 0.57.0: the alternates stay in the draft (proposal.json), not on the built card
                "alt",
                "why",  # 0.63.0: page-only notes on an alternate
                "lookId",
                "name",
                "group",  # 0.53.0: several pictures on 1 scene: which scene, which picture, how many, and how arranged
                "gk",
                "gn",
                "arr",
            )
        }
        spec.update(start=round(g["start"], 3), end=round(g["end"], 3), id=g["id"])
        # Added by By Mel Ross: the word it landed on, so the timing sweep (card_timing.py) can check it against the voice
        if g.get("wk") is not None and 0 <= g["wk"] < len(reel_json["words"]):
            _aw = re.sub(r"[.,!?;:]+$", "", reel_json["words"][g["wk"]]["text"])
            if norm(_aw):
                spec["anchor_word"] = _aw
        gtype = g.get("type")
        if swap:
            _keep = {k: spec[k] for k in ("start", "end", "id", "sfx", "layer") if k in spec}
            if gtype == "popup":
                _keep.update({k: spec[k] for k in ("pos", "x", "y", "size", "rotate") if k in spec})
            elif isinstance(g.get("place"), (list, tuple)) and len(g["place"]) == 4:
                _px, _py, _pw, _ph = g["place"]
                _keep.update(pos="custom", x=int(_px + _pw / 2), y=int(_py + _ph / 2))
            else:  # 0.49.1: no outline was recorded for it: top of the frame, clear of the face
                _keep.update(pos="top-center")
            spec = {"type": "popup", "src": mine[0], **_keep}
            if mine[0].lower().endswith((".gif", ".mp4", ".mov", ".m4v", ".webm")):
                spec["loop"] = True
            gtype = "popup"
        if g["id"] in (d.get("sfxOff") or {}) and d["sfxOff"][g["id"]]:
            spec["sfx"] = False
        else:
            # Added by By Mel Ross (0.42.0): a sound swapped on the Audio tab ("sfxPick": {graphic id: library name})
            _pick = (d.get("sfxPick") or {}).get(g["id"])
            if isinstance(_pick, str) and _pick in _sfx_library():
                _old = spec.get("sfx") if isinstance(spec.get("sfx"), dict) else {}
                spec["sfx"] = {"name": _pick, "db": _old.get("db", -12)}
        # Added by By Mel Ross (0.16.0): where they put it on the review page. A layer applies to any card; a place is written
        # straight onto a popup, and passed to you in words for the other kinds (their place is set by different fields).
        _b = (d.get("board") or {}).get(g["id"]) or {}
        _where, _layer = _b.get("where") if _b.get("where") in WHERE else None, (
            _b.get("layer") if _b.get("layer") in ("front", "behind") else None
        )
        # Added by By Mel Ross (0.44.0): dragged on the video on the new Edit page ("xy" on the board entry). A popup or sticker
        # goes anywhere (its centre); the kinds below only move up and down (their top edge). Other kinds keep their place.
        _xy = _b.get("xy") if isinstance(_b.get("xy"), dict) else None
        if _xy and isinstance(_xy.get("y"), (int, float)):
            if gtype in ("popup", "sticker") and (swap or isinstance(_xy.get("x"), (int, float))):
                spec.update(
                    x=int(max(-200, min(1280, _xy.get("x", spec.get("x", 540))))), y=int(max(0, min(1920, _xy["y"])))
                )
                if gtype == "popup":
                    spec["pos"] = "custom"
            elif _b.get("state") == "c" and _b.get("files") and isinstance(_xy.get("x"), (int, float)):
                # 0.45.2: it is becoming their own picture or GIF, which you make. Put its centre where they dragged it.
                places.append(
                    f"{g['id']} ({spec.get('type', 'card')}) @ cut {g['start']:.1f}s: centre the new picture at x={int(_xy['x'])}, y={int(_xy['y'])} on the 1080x1920 frame"
                )
            elif gtype in MOVES_UP_DOWN:
                spec["y"] = int(max(0, min(1800, _xy["y"])))
                if (
                    isinstance(_xy.get("x"), (int, float)) and abs(_xy["x"] - 540) > 24
                ):  # sideways is yours to do: these kinds only take "y"
                    places.append(
                        f"{g['id']} ({spec.get('type', 'card')}) @ cut {g['start']:.1f}s: also move it sideways so its centre sits at x={int(_xy['x'])} of 1080"
                    )
        if _layer == "behind":
            spec["layer"] = "behind"
        elif _layer == "front":
            spec.pop("layer", None)
            spec["layer"] = "front"
        # Added by By Mel Ross (0.28.0): words changed on the review page go straight into the card
        WORD_KEYS = {"text": 80, "title": 80, "sub": 30, "label": 60, "value": 16, "delta": 12}
        for k, v in (_b.get("set") or {}).items() if isinstance(_b.get("set"), dict) else []:
            if k in WORD_KEYS and isinstance(v, str) and (k in spec or k in ("sub", "delta")):
                v = re.sub(r"[\r\n\t]+", " ", v).strip()[: WORD_KEYS[k]]
                if v or k in ("sub", "delta"):
                    spec[k] = v
            elif k in ("rows", "items") and isinstance(v, list) and k in spec:
                rows = [re.sub(r"[\r\n\t]+", " ", str(x)).strip()[:40] for x in v if str(x).strip()][:6]
                if rows:
                    spec[k] = rows
        # Added by By Mel Ross (0.46.2): bigger or smaller, set on the graphic's card ("scale", 0.55 to 1.75). build_reel.py
        # sizes the kinds in SIZABLE by itself; any other kind is yours to resize.
        _sc = _b.get("scale")
        if isinstance(_sc, (int, float)) and abs(_sc - 1) > 0.01:
            _sc = max(
                0.5, min(2.0, float(_sc))
            )  # 0.61.1: the slider goes from 75% to 200%; older picks down to 55% keep
            if spec.get("type") in SIZABLE:
                spec["scale"] = round(_sc, 2)
            else:
                places.append(
                    f"{g['id']} ({spec.get('type', 'card')}) @ cut {g['start']:.1f}s: make it {round(_sc * 100)}% of its size"
                )
        # Added by By Mel Ross (frame safety): a plate behind a popup or sticker ("badge"), picked on the Edit page: white, or the brand's light colour
        if spec.get("type") in ("popup", "sticker") and _b.get("badge") in ("white", "brand"):
            spec["badge"] = _b["badge"]
        # Added by By Mel Ross (0.46.1): colors picked for this reel on the page win over a highlight color written onto one
        # graphic when the reel was made ("accent_color"), so a highlight nobody chose can't outlast their own colors.
        if isinstance(d.get("colors"), dict) and d["colors"] and "accent_color" in spec:
            spec.pop("accent_color")
        # Added by By Mel Ross (0.45.0): "Line up" for a title, set on the new Edit page (left, center or right)
        if spec.get("type") == "title" and _b.get("align") in ("left", "center", "right"):
            spec["align"] = _b["align"]
        # Modified by By Mel Ross (0.62.0): the words' color and shadow, set on the Edit page for a title, note or arched title
        if spec.get("type") in ("title", "note", "arctitle"):
            if re.fullmatch(r"#[0-9a-fA-F]{6}", str(_b.get("color") or "")):
                spec["color"] = _b["color"]
            if _b.get("shadow") == "none" or re.fullmatch(r"#[0-9a-fA-F]{6}", str(_b.get("shadow") or "")):
                spec["shadow"] = _b["shadow"]
        if _where == "lower" and spec.get("type") == "popup":
            # Added by By Mel Ross (0.49.1): a picture can sit in the lower third too (its centre, above the captions' floor)
            spec.update(pos="custom", x=540, y=1300)
        elif _where and spec.get("type") == "popup" and _where != "lower":
            spec["pos"] = _where
            spec.pop("x", None)
            spec.pop("y", None)
        elif _where:
            places.append(f"{g['id']} ({spec.get('type', 'card')}) @ cut {g['start']:.1f}s: {WHERE[_where]}")
        cards.append(spec)
    punch, last = [], -9.0  # punch-ins on sentence starts in the cut, at most every ~6 s (emphasis, not every line)
    for c in caps:
        if c["start"] - last > 6:
            punch.append(c["start"])
            last = c["start"]
    out = {"captions": caps, "punch": punch, "cards": cards, "hash": P["hash"]}
    out.update(look_settings(d))
    keep = [[round(a, 3), round(b, 3)] for a, b in P["spans"]]
    touchups.ensure_ids(out)
    # what this import wrote, before touch-ups: the next import compares with it
    touchups.save_base(reel, out, keep, P.get("speed") or reel_json.get("speed") or 1.0)
    import theme as _theme_ct

    kept, lost = touchups.apply(
        carry, out, keep, P.get("speed") or reel_json.get("speed") or 1.0, _theme_ct.load_brand(HOME, reel, quiet=True)
    )
    json.dump(out, open(reel / "edit.json", "w"), indent=1)
    print(
        f"cut {P['cutDur']:.1f}s from {len(P['spans'])} spans; {len(caps)} captions; {len(cards)} graphics; hash {P['hash']}"
    )
    if also_cut:
        print(
            f"TOUCH-UPS: {len(also_cut)} word(s) from pieces dropped on the touch-ups page are now cut in the review decisions (words {also_cut[0]}-{also_cut[-1]}). On the claude.ai review page, write the same cut list into review/current so the page matches."
        )
    for k in look_kept + kept:
        print("TOUCH-UP KEPT:", k)
    if picked and "theme" in look_back and look_back["theme"] == picked:
        print(f"TOUCH-UP KEPT: the {picked} look picked on the Looks page")
    for k in look_lost + lost:
        print("TOUCH-UP NOT KEPT (tell them):", k)
    # Added by By Mel Ross: cards that did not make it onto their word, said out loud and repeated in the next build's notes
    if _gone:
        print(f"NOTE (tell them): {len(_gone)} graphic(s) left out because every word they sit on is cut: " + "; ".join(_gone))
    if _moved:
        print("NOTE (tell them): " + "; ".join(_moved))
    import card_timing as _ct

    _ct.save_notes(reel, "import", [f"graphic left out, its words are cut: {x}" for x in _gone] + _moved)
    for c in changes:
        print("CHANGE REQUESTED:", c)
    for c in places:
        print("PLACE IT (set this card's position in edit.json before the render):", c)
    # Added by By Mel Ross (0.10.1): graphics asked for on the Graphics tab. The page can't build them; you do, in edit.json, before the render.
    AMT = {
        "few": "minimal (about 1 every 8-12 s)",
        "some": "balanced (about 1 every 4-6 s)",
        "lots": "busy (about 1 every 2-4 s)",
    }
    if d.get("amount") in AMT:
        print(
            f'GRAPHICS AMOUNT: {AMT[d["amount"]]} for this reel. Add or drop cards in edit.json to match, then export the review again so they can see the new plan.'
        )
    KIND = {
        "choose": "your choice of card",
        "title": "title card",
        "list": "card (rows)",
        "checks": "xlist",
        "label": "tag",
        "note": "note",
        "clip": 'popup whose src is their video clip (plays in a rounded window, no sound; "from" = seconds in, "loop")',
        "number": "stat",
        "photo": "image, shot or popup",
        "gif": "popup with a GIF (references/giphy.md)",
        "carousel": "motion carousel-*",
        "chart": "motion chart (references/motions.md)",
        "counter": "motion count-up",
        "follow": "follow card",
        "social": "motion comment / chat / notification",
        "orbit": "orbit",
    }
    _made = {g["id"] for g in P["graphics"] if g.get("mine")}  # 0.51.0: added on the Scenes tab and built without you
    for w in d.get("wanted") if isinstance(d.get("wanted"), list) else []:
        # audit 3: a damaged decisions file must not stop the import; 0.16.0: done = already in the plan
        if not isinstance(w, dict) or w.get("done") or w.get("id") in _made:
            continue
        print(
            f'GRAPHIC WANTED: {KIND.get(w.get("kind"), "your choice of card")} at the line "{w.get("line", "")}"'
            + (f': {w["note"]}' if w.get("note") else "")
            + (
                f' Use their own picture(s), already in the reel folder: {", ".join(f for f in w["files"] if isinstance(f, str) and re.fullmatch(r"popups/[\w.\- ]+", f))}'
                if w.get("files")
                else ""
            )
            + (f' Put it in {WHERE[w["where"]]}.' if w.get("where") in WHERE else "")
            + (
                f' Layer: {"behind the speaker" if w["layer"] == "behind" else "in front"}.'
                if w.get("layer") in ("front", "behind")
                else ""
            )
            + f". Add it to edit.json. If it needs pictures or numbers you don't have, ask them before the render. So the review page shows it: add the same card to proposal.json, run export again, then run `review_sync.py wanted-done <reel> {w.get('id', 'all')}`."
        )
    # Modified by By Mel Ross: typed notes are answered, not just printed once (note_replies.py reply/done writes the answer back to the page)
    import note_replies

    for line in note_replies.lines_for_import(d, reel):
        print(line)
    if (d.get("brandRequest") or "").strip():
        print("BRAND CHANGE REQUESTED (only apply if confirmed):", d["brandRequest"].strip())
    for r in d.get("revisions") or []:
        print(
            f"REVISION @ {'rough cut' if r.get('rough') else 'cut'} {r['t']:.1f}s"
            + (" (written before the build; act on it before rendering)" if r.get("rough") else "")
            + ":",
            r["text"],
        )


if __name__ == "__main__":
    cmd, reel = sys.argv[1], Path(sys.argv[2]).expanduser()
    if cmd == "export":
        r = export(reel, json.load(open(sys.argv[3])), Path(sys.argv[4]))
        json.dump(r, open(reel / "review_reel.json", "w"))
    elif cmd == "import":
        do_import(reel, sys.argv[3])
    elif cmd == "caption-looks":
        # Added by By Mel Ross (0.46.1): what captions look like under each look, for a reel exported before the page knew.
        # usage: caption-looks <reel>   prints {"base": {...}, "looks": {id: {...}}}
        import theme as _theme

        print(
            json.dumps(
                {
                    "base": _cap_style(_theme.load_brand(HOME, None, "none", quiet=True)),
                    "looks": {
                        n: _cap_style(_theme.load_brand(HOME, None, n, quiet=True))
                        for n in sorted(_theme.available(HOME))
                    },
                }
            )
        )
    elif cmd == "wanted-done":
        # Added by By Mel Ross (0.16.0): mark graphics they asked for as added to the plan, so the page stops listing them as
        # "You asked for" and the next import does not ask for them again. usage: wanted-done <reel> <id>|all
        f = reel / "review_db" / "review" / "current.json"
        d = json.load(open(f))
        which = sys.argv[3] if len(sys.argv) > 3 else "all"
        n = 0
        for w in d.get("wanted") if isinstance(d.get("wanted"), list) else []:
            # 0.52.1: one the person added themselves ("self") is built without you and is never marked done
            if isinstance(w, dict) and not w.get("done") and not w.get("self") and which in ("all", str(w.get("id"))):
                w["done"] = True
                n += 1
        d["updatedAt"] = f"wanted-done-{n}-{which}"
        json.dump(d, open(f, "w"))
        print(f"{n} asked-for graphic(s) marked as added to the plan")
    else:
        sys.exit(__doc__)
