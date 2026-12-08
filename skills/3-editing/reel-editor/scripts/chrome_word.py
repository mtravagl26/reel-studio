#!/usr/bin/env python3
"""Added by By Mel Ross (0.63.0, the Chrome Pop look). Chrome balloon words: a word drawn as an inflated foil party balloon
(iridescent silver, rounded script) that pops in on a punchline. Two ways to draw one:

  css     free, the default with no OpenAI key. The word is set in Pacifico (OFL) and an SVG filter gives it the balloon
          chrome: a rounded height map, chrome-like light bands, pastel tints, a bright highlight and a thin seam. It is
          drawn live in the page, so it is sharp at any size, costs nothing and sends nothing anywhere.
  openai  the closest match to a real foil balloon, but it costs money: about $0.20 per word (gpt-image-2, 1536x1024,
          quality high; OpenAI's price on 2026-12-08, check https://openai.com/api/pricing/). Only used when an OpenAI key
          is there. The word is made on a flat green background and keyed out to a see-through PNG.

Which one: "chrome": {"engine": "auto" | "css" | "openai"} in brand.json or edit.json, or "engine" on 1 chrome card.
"auto" (the default) = openai when a key is found, css when not. The key is read from the environment (OPENAI_API_KEY) or,
when brand.json says "chrome": {"key_file": "~/path/to/.env"}, from the OPENAI_API_KEY= line of that file. The key is never
written anywhere: not into the reel, the project, the cache or any log.

Each word is made once. Made words are kept in ~/reels/chrome-words/ (and copied into the reel's chrome/ folder), so a
rebuild, another reel with the same word, or a re-render costs nothing. The live preview on the pages never calls OpenAI:
it uses a word already made, or the css chrome.

The only network call in this file is the request to api.openai.com, and only with a key and the openai engine.

  python3 chrome_word.py make "wow"                 make (or find) the chrome PNG for a word; prints its path
  python3 chrome_word.py svg "wow" --out wow.html   a page with the free css chrome, to look at in a browser
  python3 chrome_word.py key raw.png out.png        key a green-background picture to a see-through PNG
"""

import base64, hashlib, html, json, os, re, shutil, subprocess, sys, tempfile, urllib.error, urllib.request
from pathlib import Path

COST_PER_WORD = 0.20  # USD, gpt-image-2 1536x1024 high, as measured on 2026-12-08
PROMPT_VERSION = 1  # bump when the prompt changes, so cached words are made again


def home_dir():
    return Path(os.environ.get("REELS_HOME", "~/reels")).expanduser()


def cache_dir():
    return home_dir() / "chrome-words"


def slug(text):
    return re.sub(r"[^a-z0-9]+", "_", str(text).strip().lower()).strip("_")[:40] or "word"


def prompt(word):
    # the prompt tested and approved on 2026-12-08
    return (
        f'The word "{word}" written as inflated metallic foil party balloon letters: puffy, rounded, '
        "connected bubbly script lettering, glossy chrome silver with soft iridescent pastel reflections (pale pink, lilac, mint), "
        f'bright specular highlights and subtle crimped balloon seams, realistic 3D. Exactly the text "{word}", spelled correctly, lowercase. '
        "Centered, the whole word fully visible with margin, isolated on a perfectly flat, uniform pure chroma-key green background (#00FF00), "
        "evenly lit, no shadow, no gradient, no other objects. The balloon reflections are silver, white and pastel only, never green."
    )


def cache_name(word):
    h = hashlib.sha1(f"{PROMPT_VERSION}|{str(word).strip().lower()}".encode()).hexdigest()[:8]
    return f"{slug(word)}-{h}.png"


def settings(brand=None, edit=None):
    out = {"engine": "auto"}
    for layer in (brand or {}).get("chrome"), (edit or {}).get("chrome"):
        if isinstance(layer, dict):
            out.update({k: v for k, v in layer.items() if k in ("engine", "key_file", "font")})
    if out.get("engine") not in ("auto", "css", "openai"):
        out["engine"] = "auto"
    return out


def find_key(conf=None):
    """The OpenAI key from the environment, else from the OPENAI_API_KEY= line of brand.json chrome.key_file. None if neither."""
    k = os.environ.get("OPENAI_API_KEY", "").strip()
    if k:
        return k
    kf = (conf or {}).get("key_file")
    if isinstance(kf, str) and kf.strip():
        p = Path(kf).expanduser()
        try:
            for line in p.read_text().splitlines():
                line = line.strip()
                if line.startswith("export "):
                    line = line[7:].strip()
                if line.startswith("OPENAI_API_KEY="):
                    v = line.split("=", 1)[1].strip().strip("'\"")
                    if v:
                        return v
        except OSError:
            return None
    return None


def generate(word, out, key, timeout=300):
    """One OpenAI image request: the word as a chrome balloon on flat green. Raises RuntimeError on failure (the key is never in the message)."""
    body = json.dumps(
        {
            "model": "gpt-image-2",
            "prompt": prompt(word),
            "size": "1536x1024",
            "quality": "high",
            "background": "opaque",
            "output_format": "png",
            "n": 1,
        }
    ).encode()
    req = urllib.request.Request(
        "https://api.openai.com/v1/images/generations",
        data=body,
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"},
    )
    try:
        r = json.load(urllib.request.urlopen(req, timeout=timeout))
    except urllib.error.HTTPError as e:
        msg = e.read()[:300].decode("utf8", "replace").replace(key, "***")
        raise RuntimeError(f"OpenAI said {e.code}: {msg}") from None
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise RuntimeError(f"could not reach OpenAI: {e}") from None
    try:
        Path(out).write_bytes(base64.b64decode(r["data"][0]["b64_json"]))
    except (KeyError, IndexError, TypeError, ValueError):
        raise RuntimeError("OpenAI sent no picture back") from None


def _probe(src):
    info = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", str(src)]
        )
    )["streams"][0]
    return info["width"], info["height"]


def key_green(src, out):
    """A green-background picture to a see-through PNG cropped to the word. numpy when it is installed (the key tested on
    2026-12-08: spill = G - max(R,B), opaque below 25, clear above 110, 3x3 soften, despill), else ffmpeg's chromakey."""
    W, H = _probe(src)
    try:
        import numpy as np
    except ImportError:
        np = None
    if np is not None:
        raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(src), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])
        im = np.frombuffer(raw, np.uint8).reshape(H, W, 3).astype(np.float32)
        r, g, b = im[..., 0], im[..., 1], im[..., 2]
        mx = np.maximum(r, b)
        a = 1 - np.clip((g - mx - 25) / (110 - 25), 0, 1)
        p = np.pad(a, 1, mode="edge")
        a = sum(p[i : i + H, j : j + W] for i in range(3) for j in range(3)) / 9
        a[a < 0.04] = 0
        g = np.where(g > mx, mx, g)
        rgba = np.dstack([r, g, b, a * 255]).clip(0, 255).astype(np.uint8)
        ys, xs = np.where(a > 0.08)
        if not len(ys):
            raise RuntimeError("nothing left after the green was keyed out")
        pad = 24
        y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad, H)
        x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad, W)
        crop = np.ascontiguousarray(rgba[y0:y1, x0:x1])
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{x1 - x0}x{y1 - y0}", "-i", "-", "-frames:v", "1", str(out)],
            input=crop.tobytes(),
            check=True,
        )
        return
    # no numpy: ffmpeg keys the green, takes the green cast off the edges, and the box round the word comes from bbox
    keyed = Path(tempfile.mkdtemp(prefix="chrome-key-")) / "k.png"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vf", "format=rgba,chromakey=0x00FF00:0.30:0.10,despill=type=green", "-frames:v", "1", str(keyed)],
        check=True,
    )
    log = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", str(keyed), "-vf", "alphaextract,lut=y='if(gt(val,20),255,0)',bbox", "-f", "null", "-"],
        capture_output=True,
        text=True,
    ).stderr
    m = re.findall(r"x1:(\d+) x2:(\d+) y1:(\d+) y2:(\d+)", log)
    if m:
        x1_, x2_, y1_, y2_ = map(int, m[-1])
        pad = 24
        x0, y0 = max(x1_ - pad, 0), max(y1_ - pad, 0)
        w_, h_ = min(x2_ + pad, W - 1) - x0 + 1, min(y2_ + pad, H - 1) - y0 + 1
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(keyed), "-vf", f"crop={w_}:{h_}:{x0}:{y0}", "-frames:v", "1", str(out)], check=True)
    else:
        shutil.copyfile(keyed, out)
    shutil.rmtree(keyed.parent, ignore_errors=True)


def png_for(word, conf, may_spend=True, log=print):
    """The chrome PNG for a word, or None (draw the css chrome). Looks in the cache first; makes one only when the engine
    allows OpenAI, a key is found and may_spend is True (False for the live preview)."""
    engine = conf.get("engine", "auto")
    if engine == "css":
        return None
    cached = cache_dir() / cache_name(word)
    if cached.exists():
        return cached
    key = find_key(conf)
    if not key:
        if engine == "openai":
            log(f'chrome word "{word}": the openai engine needs an OpenAI key (OPENAI_API_KEY); drawn with the free css chrome')
        return None
    if not may_spend:
        log(f'chrome word "{word}": the preview uses the free css chrome; the build makes the OpenAI one (about ${COST_PER_WORD:.2f})')
        return None
    if os.environ.get("REEL_CHROME_OFFLINE") == "1":
        log(f'chrome word "{word}": REEL_CHROME_OFFLINE=1, so no OpenAI call; drawn with the free css chrome')
        return None
    cache_dir().mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="chrome-word-"))
    try:
        log(f'chrome word "{word}": making it with OpenAI gpt-image-2 (about ${COST_PER_WORD:.2f}, up to a few minutes)')
        generate(word, tmp / "raw.png", key)
        key_green(tmp / "raw.png", tmp / "keyed.png")
        shutil.copyfile(tmp / "keyed.png", cached)
        return cached
    except (RuntimeError, subprocess.CalledProcessError, OSError) as e:
        log(f'chrome word "{word}": OpenAI chrome failed ({e}); drawn with the free css chrome')
        return None
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# ---- the free chrome: Pacifico + an SVG filter ------------------------------------------------------------------------
# Pacifico advance widths per 1000 units (measured in Chrome), so the word can be sized with no font library.
_ADV = {
    **dict(zip("abcdefghijklmnopqrstuvwxyz", [458, 475, 404, 493, 411, 371, 449, 490, 222, 229, 521, 368, 732, 484, 453, 457, 449, 495, 394, 413, 460, 420, 666, 580, 449, 412])),
    **dict(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ", [786, 827, 686, 836, 686, 712, 811, 873, 495, 743, 937, 673, 1232, 884, 816, 805, 816, 880, 693, 697, 890, 763, 1217, 712, 851, 721])),
    **dict(zip("0123456789", [543, 376, 560, 520, 577, 518, 541, 497, 512, 541])),
    " ": 265, "!": 340, "?": 476, ".": 257, ",": 257, "'": 290, "-": 403, "&": 851,
}
# the tuned look at a 180 px reference size: stroke (puff) 12, height-map blur 11, surface 26, light 36 deg, highlight .6
REF = 180
LOOK = {"puff": 12, "blur": 11, "surface": 26, "elevation": 36, "shine": 0.6}
_R = "0.40 0.64 0.93 0.72 0.97 0.84 0.78 1 1 1"
_G = "0.40 0.62 0.80 0.84 0.97 0.78 0.88 0.98 1 1"
_B = "0.48 0.72 0.94 0.90 0.99 0.94 0.92 1 1 1"


def text_width(text, px):
    return sum(_ADV.get(ch, 470) for ch in str(text)) * px / 1000


def svg(text, width, uid="cw", family="'Chrome Pacifico', 'Pacifico', cursive", max_height=500):
    """Inline SVG of the free chrome word, at most `width` px wide and `max_height` px tall (a short word is not blown up).
    Returns (markup, width, height). The filter is drawn at the 180 px reference size and the whole SVG is scaled by its
    viewBox, so the look is the same at any size."""
    t = str(text)
    tw = text_width(t, REF) + 2 * LOOK["puff"] + 40
    vw, vh = max(tw, 300), REF * 1.75
    height = int(round(min(width * vh / vw, max_height)))
    width = int(round(height * vw / vh))
    base = REF * 1.12
    g = f"{uid}g"
    f = f"{uid}f"
    markup = (
        f'<svg class="chw" width="{int(width)}" height="{height}" viewBox="0 0 {vw:.0f} {vh:.0f}" overflow="visible" aria-label="{html.escape(t)}">'
        f'<defs><linearGradient id="{g}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="{vw:.0f}" y2="{vh * 0.9:.0f}">'
        '<stop offset="0" stop-color="#ffd0ec"/><stop offset=".18" stop-color="#ffffff"/><stop offset=".36" stop-color="#f4cdf0"/>'
        '<stop offset=".52" stop-color="#d4f4ea"/><stop offset=".68" stop-color="#ffffff"/><stop offset=".84" stop-color="#ffd0ec"/>'
        '<stop offset="1" stop-color="#ddd0ff"/></linearGradient>'
        f'<filter id="{f}" x="-10%" y="-30%" width="120%" height="160%" color-interpolation-filters="sRGB">'
        f'<feGaussianBlur in="SourceAlpha" stdDeviation="{LOOK["blur"]}" result="hb"/>'
        '<feComposite in="hb" in2="SourceAlpha" operator="in" result="h"/>'
        f'<feDiffuseLighting in="h" surfaceScale="{LOOK["surface"]}" diffuseConstant="1" lighting-color="#fff" result="diff"><feDistantLight azimuth="225" elevation="{LOOK["elevation"]}"/></feDiffuseLighting>'
        f'<feComponentTransfer in="diff" result="env"><feFuncR type="table" tableValues="{_R}"/><feFuncG type="table" tableValues="{_G}"/><feFuncB type="table" tableValues="{_B}"/></feComponentTransfer>'
        '<feBlend in="env" in2="SourceGraphic" mode="multiply" result="tinted"/>'
        f'<feSpecularLighting in="h" surfaceScale="{LOOK["surface"]}" specularConstant="1" specularExponent="26" lighting-color="#fff" result="spec"><fePointLight x="{vw * 0.26:.0f}" y="-260" z="380"/></feSpecularLighting>'
        f'<feComposite in="tinted" in2="spec" operator="arithmetic" k1="0" k2="1" k3="{LOOK["shine"]}" k4="0" result="lit"/>'
        '<feComposite in="lit" in2="SourceAlpha" operator="in" result="body"/>'
        '<feMorphology in="SourceAlpha" operator="erode" radius="2" result="inner"/>'
        '<feComposite in="SourceAlpha" in2="inner" operator="out" result="rim"/>'
        '<feFlood flood-color="#a7a1b8" flood-opacity=".8"/><feComposite in2="rim" operator="in" result="rimc"/>'
        '<feMerge><feMergeNode in="body"/><feMergeNode in="rimc"/></feMerge></filter></defs>'
        f'<text x="{vw / 2:.0f}" y="{base:.0f}" text-anchor="middle" font-family="{html.escape(family)}" font-size="{REF}" '
        f'fill="url(#{g})" stroke="url(#{g})" stroke-width="{LOOK["puff"]}" stroke-linejoin="round" stroke-linecap="round" '
        f'paint-order="stroke fill" filter="url(#{f})">{html.escape(t)}</text></svg>'
    )
    return markup, width, height


def _page(words, font_url):
    rows = "".join(svg(w, 900, f"w{i}")[0] for i, w in enumerate(words))
    return (
        '<!doctype html><html><head><meta charset="utf-8"><style>'
        f'@font-face {{ font-family: "Chrome Pacifico"; src: url("{font_url}"); }}'
        "html,body{margin:0;background:#3b4a3d} svg{display:block;margin:20px auto}</style></head>"
        f"<body>{rows}</body></html>"
    )


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["make"] and len(a) > 1:
        brand = {}
        try:
            brand = json.load(open(home_dir() / "brand.json"))
        except (OSError, ValueError):
            pass
        conf = settings(brand)
        p = png_for(a[1], {**conf, "engine": "openai" if conf["engine"] == "auto" else conf["engine"]})
        print(p or "no PNG made: the free css chrome is used for this word")
    elif a[:1] == ["svg"] and len(a) > 1:
        out = Path(a[a.index("--out") + 1]) if "--out" in a else Path("chrome-words.html")
        font = Path(__file__).resolve().parent.parent / "themes" / "_fonts" / "Pacifico-Regular.ttf"
        words = [w for w in a[1:] if not w.startswith("--") and w != str(out)]
        out.write_text(_page(words, font.as_uri()))
        print(out)
    elif a[:1] == ["key"] and len(a) == 3:
        key_green(a[1], a[2])
        print(a[2])
    else:
        sys.exit(__doc__)
