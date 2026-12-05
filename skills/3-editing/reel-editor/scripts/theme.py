#!/usr/bin/env python3
"""Added by By Mel Ross (themes, 0.8.0). A theme is the style of a reel, kept apart from the brand.

  brand.json   who you are: name, colors, call to action, word list, sound levels, where files go
  theme        how it looks: fonts, caption look, title look, how cards are shaped and move

Pick one with  "theme": "editorial"  in ~/reels/brand.json, per reel with "theme" in edit.json, or for one build with
`build_reel.py <reel> --theme bold`. No theme set = brand.json exactly as before.

A theme is a folder with theme.json, looked for in ~/reels/themes/<name>/ first (your own, or a pack you added) and then in this
skill's themes/<name>/. theme.json:

  "brand"  settings laid over brand.json (fonts, captions, zoom, title_outline, colors.caption ...). Your colors stay yours:
           a theme writes "@main", "@pop" or "@light" where it wants one of them.
  "cards"  defaults per card type, used when a card does not set that field itself: {"title": {"align": "center"}}
  "css"    extra style rules added after the built-in ones. "@main" "@pop" "@light" and "@head" "@body" "@accent" "@hand"
           (the font families) are filled in.
  "menu"   the Style Menu looks that suit the theme, for whoever plans the edit. Not used by the build.

  "look"   (Modified by By Mel Ross, after 0.61.4) settings in place of raw CSS: the title's last-line accent, the highlighted caption
           word, and dark gradients at the top and bottom. See references/look-settings.md. The same "look" block works in
           brand.json (yours, wins over the theme), in "theme_overrides" and in edit.json (one reel).

brand.json "theme_overrides": {...} is laid over the theme last, for the one or two things you want to keep your own way.
brand.json "text_on_accent": "#FFFFFF" is the text color for caption words that sit on a box in your accent color. It wins
over every theme, and over colors.caption in brand.json and theme_overrides (a caption_highlight you picked still wins).
A font "file" in a theme may be a bare file name: it is looked for in the theme folder, themes/_fonts/, this skill's
assets/fonts/, then ~/reels/fonts/.

  python3 theme.py list                      the themes this machine has
  python3 theme.py show <name>               the brand that results from laying <name> over ~/reels/brand.json
"""

import copy, json, os, re, sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
NAME_OK = re.compile(r"^[a-z0-9][a-z0-9_-]{0,40}$")


def home_dir():
    return Path(os.environ.get("REELS_HOME", "~/reels")).expanduser()


def theme_dirs(home=None):
    return [Path(home or home_dir()) / "themes", SKILL / "themes"]


def available(home=None):
    out = {}
    for d in reversed(theme_dirs(home)):  # your own folder wins over the built-in one
        if d.is_dir():
            for p in sorted(d.iterdir()):
                if (p / "theme.json").exists() and NAME_OK.match(p.name):
                    out[p.name] = p
    return out


def merge(base, over):
    """Lay `over` on `base`: dicts merge key by key, anything else (None included) replaces."""
    out = copy.deepcopy(base)
    for k, v in (over or {}).items():
        out[k] = merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else copy.deepcopy(v)
    return out


def _tokens(value, colors):
    if isinstance(value, str) and value in ("@main", "@pop", "@light"):
        return colors.get(value[1:], {"main": "#141414", "pop": "#B9C8A5", "light": "#FFFFFF"}[value[1:]])
    if isinstance(value, dict):
        return {k: _tokens(v, colors) for k, v in value.items()}
    if isinstance(value, list):
        return [_tokens(v, colors) for v in value]
    return value


def _font_file(name, folder, home):
    p = Path(name).expanduser()
    if p.is_absolute():
        return str(p)
    for d in (
        folder,
        folder.parent / "_fonts",
        SKILL / "themes" / "_fonts",
        SKILL / "assets" / "fonts",
        Path(home) / "fonts",
    ):
        if (d / name).exists():
            return str(d / name)
    # not found: the build warns and falls back, as for any missing font
    return str(Path(home) / "fonts" / name)


def _highlight(v):
    """The clean parts of a "caption_highlight" setting: words and text = a hex color, bg = a hex color or "none"."""
    if not isinstance(v, dict):
        return {}
    hexc = lambda x: isinstance(x, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", x)
    out = {}
    if hexc(v.get("words")):
        out["words"] = v["words"]
    # 0.27.0: a box behind all the caption words, and the caption size
    if (
        hexc(v.get("box"))
        or v.get("box") == "none"
        or (
            isinstance(v.get("box"), str)
            and re.fullmatch(r"rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\)", v["box"])
        )
    ):
        out["box"] = v["box"]
    if isinstance(v.get("size"), (int, float)) and not isinstance(v.get("size"), bool) and 60 <= v["size"] <= 160:
        out["size"] = int(v["size"])
    if hexc(v.get("text")):
        out["text"] = v["text"]
    if hexc(v.get("bg")) or v.get("bg") == "none":
        out["bg"] = v["bg"]
    return out


def _with_highlight(brand, hl):
    brand["caption_highlight"] = hl
    # 0.27.0: the caption box and size picked on the pages
    if "box" in hl or "size" in hl:
        caps = dict(brand.get("captions") or {})
        if hl.get("box") == "none":
            caps.pop("bg", None)
        elif hl.get("box"):
            caps["bg"] = hl["box"]
        if hl.get("size"):
            caps["size"] = hl["size"]
        brand["captions"] = caps
    # only from the older caption_style
    if hl.get("y"):
        brand["captions"] = {**(brand.get("captions") or {}), "y": hl["y"]}
    if hl.get("words"):
        brand["colors"] = {**(brand.get("colors") or {}), "caption": hl["words"]}
    return brand


def _style_look(brand, home):
    """Added by By Mel Ross (0.50.0, the My style page). brand.json "style": {"captions": "C11", "opening": "H7"} is the
    caption look and the opening look picked once for every reel. The caption look's own settings (its recipe's "brand"
    block in assets/style-menu.json: captions, fonts) are returned here, to lay over the look. The opening look is for
    whoever drafts the reel (see SKILL.md); it changes nothing in this file."""
    st = brand.get("style") if isinstance(brand.get("style"), dict) else {}
    cid = st.get("captions")
    if not isinstance(cid, str) or not re.fullmatch(r"C\d{1,3}", cid):
        return {}
    try:
        look = json.load(open(SKILL / "assets" / "style-menu.json"))["looks"].get(cid) or {}
    except (OSError, ValueError, KeyError):
        return {}
    if look.get("status") not in ("built", "partial") or look.get("group") != "Captions":
        return {}
    over = (look.get("recipe") or {}).get("brand") or {}

    def fill(o):
        if isinstance(o, str):
            return o.replace("{skill}", str(SKILL)).replace("{reels}", str(home))
        if isinstance(o, dict):
            return {k: fill(v) for k, v in o.items()}
        return [fill(v) for v in o] if isinstance(o, list) else o

    return fill({k: v for k, v in over.items() if k in ("captions", "fonts", "title_char")})


# ---- look settings (Added by By Mel Ross, after 0.61.4) -------------------------------------------------------------------------
# Raw CSS was the only way to say "the last title line is orange and heavy", "the highlighted word is serif italic with no box"
# or "dark gradients top and bottom". These are the same things as settings. Every key is optional; a key that is missing
# leaves the look as it is. Bad values are dropped, never guessed at.
HEX6 = re.compile(r"#[0-9a-fA-F]{6}")
FONT_ROLES = ("head", "body", "accent", "hand", "serif")


def _num(v, lo, hi):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and lo <= v <= hi else None


def shadow_css(value):
    """A text-shadow from a setting: "none" is no shadow, #RRGGBB is a soft shadow in that color. Anything else is None."""
    if value == "none":
        return "none"
    if isinstance(value, str) and HEX6.fullmatch(value):
        r, g, b = (int(value[i : i + 2], 16) for i in (1, 3, 5))
        return f"0 2px 4px rgba({r},{g},{b},.55), 0 4px 24px rgba({r},{g},{b},.55)"
    return None


def luminance(hex6):
    """Relative luminance (0 dark, 1 light) of a #RRGGBB color."""
    ch = [int(hex6[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, b = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in ch]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    """WCAG contrast ratio of two #RRGGBB colors."""
    x, y = sorted((luminance(a), luminance(b)), reverse=True)
    return (x + 0.05) / (y + 0.05)


def clean_look(look):
    """The usable part of a "look" block. title_accent / caption_accent: color, font, weight, italic, shadow (caption_accent
    also box); title: shadow; gradient: top, bottom (0 to 1), top_height, bottom_height (percent of the frame), color."""
    if not isinstance(look, dict):
        return {}
    out = {}

    def group(name, keys):
        g = look.get(name)
        if not isinstance(g, dict):
            return
        o = {}
        for k in keys:
            v = g.get(k)
            if k == "color" and isinstance(v, str) and HEX6.fullmatch(v):
                o[k] = v.upper()
            elif k == "font" and v in FONT_ROLES:
                o[k] = v
            elif k == "weight" and _num(v, 100, 900) is not None:
                o[k] = int(round(v / 100.0)) * 100
            elif k == "italic" and isinstance(v, bool):
                o[k] = v
            elif k == "shadow" and shadow_css(v) is not None:
                o[k] = v.upper() if v != "none" else v
            elif k == "box" and (v == "none" or (isinstance(v, str) and HEX6.fullmatch(v))):
                o[k] = v.upper() if v != "none" else v
        if o:
            out[name] = o

    group("title_accent", ("color", "font", "weight", "italic", "shadow"))
    group("title", ("shadow",))
    group("caption_accent", ("color", "font", "weight", "italic", "box", "shadow"))
    g = look.get("gradient")
    if isinstance(g, dict):
        o = {}
        for k, lo, hi in (("top", 0, 1), ("bottom", 0, 1), ("top_height", 10, 80), ("bottom_height", 10, 80)):
            if _num(g.get(k), lo, hi) is not None:
                o[k] = round(float(g[k]), 3)
        if isinstance(g.get("color"), str) and HEX6.fullmatch(g["color"]):
            o["color"] = g["color"].upper()
        if o:
            out["gradient"] = o
    return out


def gradient_css(g):
    """The CSS rule for a full-height dark gradient over the video (behind titles and captions), or "" when there is none.
    #back sits above the video and the cut-out of the speaker, under every graphic. The look's own halo in #behind is
    under the video, and #mid::before would dim titles."""
    g = g if isinstance(g, dict) else {}
    top, bot = g.get("top") or 0, g.get("bottom") or 0
    if top <= 0 and bot <= 0:
        return ""
    col = g.get("color") if isinstance(g.get("color"), str) and HEX6.fullmatch(g["color"]) else "#000000"
    r, gr, b = (int(col[i : i + 2], 16) for i in (1, 3, 5))
    rgba = lambda a: f"rgba({r},{gr},{b},{a:.3g})"
    th, bh = g.get("top_height", 34), g.get("bottom_height", 38)
    stops = []
    if top > 0:
        stops += [f"{rgba(top)} 0%", f"{rgba(top * .55)} {th * .53:.3g}%", f"{rgba(0)} {th:.3g}%"]
    else:
        stops += [f"{rgba(0)} 0%"]
    if bot > 0:
        stops += [f"{rgba(0)} {100 - bh:.3g}%", f"{rgba(bot * .57)} {100 - bh * .58:.3g}%", f"{rgba(bot)} 100%"]
    else:
        stops += [f"{rgba(0)} 100%"]
    return (
        '#back::before { content: ""; position: absolute; left: 0; top: 0; width: 100%; height: 100%; '
        f'background: linear-gradient(to bottom, {", ".join(stops)}); pointer-events: none; }}'
    )


def _css_box(css, sel_re, colors):
    """What a theme's own CSS puts behind text whose selector matches sel_re: a hex (@pop, @main, @light or #RRGGBB written in
    the rule), "none" for a transparent background, or None when no rule says. Only used to tell whether caption words sit
    on the accent color."""
    for m in re.finditer(r"([^{}]+)\{([^}]*)\}", css):
        if re.search(sel_re, m.group(1).strip()):
            b = re.search(r"background(?:-color)?\s*:\s*(@pop|@main|@light|#[0-9a-fA-F]{6}|transparent|none)\b", m.group(2))
            if b:
                v = b.group(1)
                return colors.get(v[1:]) if v.startswith("@") else ("none" if v in ("transparent", "none") else v)
    return None


def apply_text_on_accent(brand, hl, theme_css=""):
    """brand.json "text_on_accent": the text color for caption words that sit on a box in the accent color (colors.pop). One setting
    in place of colors.caption, colors.caption_accent, theme_overrides.colors and caption_highlight written 3 times over.
    It wins over the theme and over brand.json's own colors.caption. A caption_highlight the person picked (the words or
    the highlighted word's text) still wins: that is a pick for exactly that thing. Roles it set are named in brand["_locked"],
    so the build's unreadable-pair check (0.61.4) keeps the color and says so instead of swapping it."""
    toa = brand.get("text_on_accent")
    if not (isinstance(toa, str) and HEX6.fullmatch(toa)):
        return
    c = brand.get("colors") or {}
    pop = str(c.get("pop") or "").upper()
    if not pop:
        return
    tiles = brand.get("caption_tiles") if isinstance(brand.get("caption_tiles"), dict) else {}
    if brand.get("caption_tiles") == "off":  # a caption look picked on My style turns the look's own boxes off, CSS included
        theme_css = ""
    caps = brand.get("captions") or {}
    ca = (brand.get("look") or {}).get("caption_accent") or {}
    same = lambda x: isinstance(x, str) and x.upper() == pop
    # the box behind all the words: the person's pick, then the theme's CSS (it is drawn last), then the bar or tiles
    box_all = (
        None
        if hl.get("box") == "none"
        else hl.get("box")
        or _css_box(theme_css, r"^\.cap(?:\s+span)?(?::[a-z-]+(?:\([^)]*\))?)*$", c)
        or caps.get("bg")
        or tiles.get("box")
    )
    # the box behind the highlighted word, else the one under all the words
    box_acc = (
        None
        if hl.get("bg") == "none"
        else hl.get("bg") or (ca.get("box") if ca.get("box") != "none" else None) or _css_box(theme_css, r"\.acc\b", c) or tiles.get("bg") or box_all
    )
    if ca.get("box") == "none" and not hl.get("bg"):
        box_acc = None
    locked, out_c = [], dict(c)
    if same(box_all) and not hl.get("words"):
        out_c["caption"] = toa.upper()
        locked.append("caption")
    if same(box_acc) and not hl.get("text"):
        out_c["caption_accent"] = toa.upper()
        locked.append("caption_accent")
    brand["colors"] = out_c
    if locked:
        brand["_locked"] = locked


def _finish(out, hl, theme_look, brand_raw, edit, theme_css=""):
    """The last steps of load_brand, the same with or without a theme: the look settings (theme < brand.json < theme_overrides <
    edit.json), then text_on_accent, then the person's caption picks."""
    colors = out.get("colors", {})
    layers = [theme_look, brand_raw.get("look"), (brand_raw.get("theme_overrides") or {}).get("look") if isinstance(brand_raw.get("theme_overrides"), dict) else None, edit.get("look")]
    look = {}
    for layer in layers:
        look = merge(look, clean_look(_tokens(layer, colors)))
    out["look"] = look
    ca = look.get("caption_accent") or {}
    if ca.get("color") and not hl.get("text"):  # the look's highlight color; a color picked on the pages still wins
        out["colors"] = {**colors, "caption_accent": ca["color"]}
    toa = edit.get("text_on_accent") if isinstance(edit.get("text_on_accent"), str) else None
    if toa and HEX6.fullmatch(toa):
        out["text_on_accent"] = toa
    apply_text_on_accent(out, hl, theme_css)
    return _with_highlight(out, hl)


# Added by By Mel Ross (after 0.61.4): an old look name that still opens a look. brand.json or edit.json files that say
# "lamplight-bold" get Lamplight, which is now the white, no-box, serif-highlight look that name was.
THEME_ALIASES = {"lamplight-bold": "lamplight"}


def load_brand(home=None, reel=None, name=None, quiet=False):
    """brand.json with the chosen theme laid over it. Adds "_theme": {"name", "css", "cards", "dir"} when a theme applies."""
    home = Path(home or home_dir())
    brand = json.load(open(home / "brand.json"))
    _edit = {}
    if reel is not None:
        try:
            _edit = json.load(open(Path(reel) / "edit.json"))
        except (OSError, ValueError):
            _edit = {}
        if not isinstance(_edit, dict):
            _edit = {}
    # Added by By Mel Ross (0.16.0): colors for this reel only. edit.json "colors": {"main", "pop", "light"} is laid over the
    # brand's colors before the theme reads them, so every card, caption highlight and cover uses them. Set on the pages.
    mine = (
        {
            k: v
            for k, v in (_edit.get("colors") or {}).items()
            if k in ("main", "pop", "light") and isinstance(v, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", v)
        }
        if isinstance(_edit.get("colors"), dict)
        else {}
    )
    if mine:
        brand["colors"] = {**(brand.get("colors") or {}), **mine}
    # Added by By Mel Ross (0.19.0): sound effects are the person's choice. A look can only set the starting point (0.40.1, see
    # "sfx_default" below). They are on unless brand.json says
    # "sfx": "none"; edit.json "sfx" ("none" | "subtle" | "lots") sets it for one reel. Both are set by switches on the pages.
    sfx_own = _edit.get("sfx") if _edit.get("sfx") in ("none", "subtle", "lots") else brand.get("sfx")
    if sfx_own is not None:
        brand["sfx"] = sfx_own
    # Added by By Mel Ross (0.23.0): caption colors the person picked. "caption_highlight": {"words": "#RRGGBB" (the other words),
    # "text": "#RRGGBB" (the highlighted word), "bg": "#RRGGBB" | "none" (a box behind it)} in brand.json (every reel) or edit.json
    # (this reel). Laid on after the theme, never under it, with or without a theme. edit.json "caption_colors": {"caption",
    # "caption_accent"} is the same thing written by hand before the pages had it; it is still read, under caption_highlight.
    _old = _edit.get("caption_colors") if isinstance(_edit.get("caption_colors"), dict) else {}
    # edit.json "caption_style": {"bg", "size", "y"} is an older hand-written form of the caption box and size (one reel); still read
    _cs = _edit.get("caption_style") if isinstance(_edit.get("caption_style"), dict) else {}
    _csy = (
        {"y": int(_cs["y"])}
        if isinstance(_cs.get("y"), (int, float)) and not isinstance(_cs.get("y"), bool) and 100 <= _cs["y"] <= 1800
        else {}
    )
    hl = {
        **_highlight(brand.get("caption_highlight")),
        **_highlight({"words": _old.get("caption"), "text": _old.get("caption_accent")}),
        **_highlight({"box": _cs.get("bg"), "size": _cs.get("size")}),
        **_csy,
        **_highlight(_edit.get("caption_highlight")),
    }
    if name is None and reel is not None:
        name = _edit.get("theme")
    name = name or brand.get("theme")
    name = THEME_ALIASES.get(name, name) if isinstance(name, str) else name  # Lamplight Bold was folded into Lamplight
    _style = _style_look(brand, home)  # 0.50.0: the caption look picked once on the My style page
    if not name or name == "none":
        return _finish(merge(brand, _style), hl, {}, brand, _edit)
    folder = available(home).get(name) if NAME_OK.match(str(name)) else None
    if not folder:
        if not quiet:
            print(
                f"warning: theme {name!r} not found (have: {', '.join(available(home)) or 'none'}); using brand.json as it is"
            )
        return _finish(merge(brand, _style), hl, {}, brand, _edit)
    theme = json.load(open(folder / "theme.json"))
    # Added by By Mel Ross (0.58.0): a look can carry its own colors. brand.json "look_colors": {"<look>": {"pop": "#RRGGBB"}}
    # is laid over the brand's 3 colors while that look is in use, so 1 look can have its own accent and the others keep
    # the brand's. Colors set for 1 reel still win.
    _lc = (brand.get("look_colors") or {}).get(name) if isinstance(brand.get("look_colors"), dict) else None
    if isinstance(_lc, dict):
        _own = {
            k: v
            for k, v in _lc.items()
            if k in ("main", "pop", "light") and isinstance(v, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", v)
        }
        brand = {**brand, "colors": {**(brand.get("colors") or {}), **_own, **mine}}
    colors = brand.get("colors", {})
    out = merge(brand, _tokens(theme.get("brand", {}), colors))
    out = merge(out, _tokens(brand.get("theme_overrides", {}), colors))
    out = merge(out, _style)
    if _style.get("captions") is not None:
        # the caption look replaces the theme's own caption styling: its tiles, its caption colors and its accent shadow.
        # Captions go back to white with the brand's accent color, unless the caption look names its own.
        if out.get("caption_tiles"):
            out["caption_tiles"] = "off"
        _sc = (_style.get("colors") or {}) if isinstance(_style.get("colors"), dict) else {}
        out["colors"] = {
            **(out.get("colors") or {}),
            "caption": _sc.get("caption", "#FFFFFF"),
            "caption_accent": _sc.get("caption_accent", (brand.get("colors") or {}).get("pop", "#B9C8A5")),
        }
        out.pop("caption_accent_shadow", None)
    for role, f in (out.get("fonts") or {}).items():
        if isinstance(f, dict) and f.get("file"):
            f["file"] = _font_file(f["file"], folder, home)
    if sfx_own is not None:
        out["sfx"] = sfx_own
    elif theme.get("sfx_default") == "none":
        # Added by By Mel Ross (0.40.1): a look may start silent ("sfx_default": "none" in its theme.json, as Minimal does).
        # It is only a starting point: the switch on the pages (brand.json or edit.json "sfx") still wins either way.
        out["sfx"] = "none"
    else:
        out.pop("sfx", None)
    out["_theme"] = {
        "name": name,
        "dir": str(folder),
        "css": theme.get("css", []),
        "cards": _tokens(theme.get("cards", {}), colors),
    }
    _tcss = theme.get("css", [])
    return _finish(
        out,
        hl,
        merge(theme.get("look") or {}, (theme.get("brand") or {}).get("look") or {}),
        brand,
        _edit,
        "\n".join(_tcss) if isinstance(_tcss, list) else str(_tcss),
    )


def css_for(brand, families):
    """The theme's extra CSS with color and font names filled in. `families`: {"head": "'Lora-head', ...", ...}."""
    t = brand.get("_theme")
    if not t:
        return ""
    c = brand.get("colors", {})
    rep = {
        "@main": c.get("main", "#141414"),
        "@pop": c.get("pop", "#B9C8A5"),
        "@light": c.get("light", "#FFFFFF"),
        **{f"@{r}": fam for r, fam in families.items()},
    }
    css = "\n".join(t["css"]) if isinstance(t["css"], list) else str(t["css"])
    css = re.sub(r"</?style[^>]*>|<[^>]*>", "", css)  # a theme is styling only: no tags can ride along
    return re.sub(r"@(main|pop|light|head|body|accent|hand)\b", lambda m: rep.get(m.group(0), m.group(0)), css)


def apply_card_defaults(brand, cards):
    t = brand.get("_theme")
    if not t:
        return
    for c in cards:
        for k, v in (t["cards"].get(c.get("type"), {}) or {}).items():
            c.setdefault(k, v)


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["list"]:
        for n, p in available().items():
            t = json.load(open(p / "theme.json"))
            print(f"{n:14} {t.get('name', n)}: {t.get('summary', '')}")
    elif a[:1] == ["show"] and len(a) > 1:
        print(json.dumps(load_brand(name=a[1]), indent=1))
    else:
        sys.exit(__doc__)
