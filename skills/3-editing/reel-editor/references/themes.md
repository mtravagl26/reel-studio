# Themes

Added by By Mel Ross (0.8.0).

A theme is the look of a reel. It is kept apart from the brand.

| | Holds | Lives in |
|---|---|---|
| Brand | Name, colors, call to action, word list, sound levels, where files go | `~/reels/brand.json` |
| Theme | Fonts, caption look, title look, card shapes, how the camera moves | a theme folder |

Pick a theme and the person's colors fill it in. Switching theme never changes their colors or name.

## The 7 themes that ship

| Theme | What it looks like | Style Menu looks that suit it |
|---|---|---|
| `editorial` | Cream serif headlines, small white captions, one word in italic. Nothing bounces. | C2, L7, L8 |
| `bold` | Heavy caps titles, captions in white label boxes, the last title line and the key word in the accent color. | H2, C3, L4, L6, L8 |
| `handwritten` | A handwritten line over heavy caps, torn-paper labels, photos framed like prints. | H3, C1, L2, L6, L9 |
| `whimsical` | Round letters, one script word, small stars round the title, labels and photos that tilt. | H5, L2, L9, the `orbit` card |
| `minimal` (0.32.0) | Big stacked caps in a warm cream serif (Instrument Serif) over the torso, small one-word lowercase captions low on the left, a hand-drawn emphasis word now and then. Nothing bounces. | L6, L9 |
| `lamplight` (0.58.0) | White captions with no box, the highlighted word in a serif italic in bright orange, dark gradients top and bottom. Calm. | L29 statement screen |
| `chrome-pop` (0.63.0) | Captions build up word by word in a small pale-lime serif italic, the highlighted word turns chunky rounded bright lime, and 2 or 3 punchline words pop in below the chin as chrome balloon letters. | the `chrome` card |

### Using `minimal`

- **Titles** show in caps over the torso. Type them in caps, one short line per slash (`"LEAVE IT / FOR 24 / HOURS"`), so each line is sized for its capitals.
- **The hook** is a title with a `sub` line. It moves to the top by itself, and the sub becomes the small, widely spaced handwritten line under it.
- **Captions** are one word at a time, lowercase, low on the left (y 1180), clear of most hair. If yours still reaches them, set `captions.y` in `theme_overrides`. Mark a word `"accent": true` now and then and it turns into the hand-drawn emphasis word in caps.
- **Screenshots and charts**: a `popup` with `"frame": true` gets a white rounded border.
- **The red X**: a `sticker` whose `src` is the full path to `themes/minimal/red-x.svg`, next to a "DO NOT / DO THIS" title and clear of the face (for example x 820, y 1500).
- **The end line**: a `cta` with a short line and an emoji. It shows in white with no pill.

Cream on a white or very bright top is hard to read even with the soft shadow. Check titles over the shirt on real footage, and pick `editorial` or `bold` for a white top.

`python3 scripts/theme.py list` shows what this machine has. Each `theme.json` also lists `menu` (the looks above).

## Choosing one

- **For every reel:** `"theme": "editorial"` in `~/reels/brand.json`.
- **For one reel:** `"theme": "bold"` in that reel's `edit.json`.
- **For one build:** `python3 scripts/build_reel.py <reel> --theme whimsical`.
- **No theme:** leave it out. `brand.json` is used exactly as before.

**See them on my clip** (0.33.0), next to the themes on the home page and on Touch-ups, makes one still of every theme on their own clip, at the same moment, with a sample title and their captions. About a minute; each still shows as it's ready, and on Touch-ups tapping a still picks that theme. It runs `scripts/theme_preview.py <reel-folder | clip> --out <new folder>`.

Ask which theme they want in the setup interview, and show them before they choose:

```bash
python3 scripts/storyboard.py <reel> --out <new folder> --option "A=theme:editorial" --option "B=theme:bold" --option "C=theme:handwritten" --option "D=theme:whimsical" --option "E=theme:minimal" --option "F=theme:lamplight" --option "G=theme:chrome-pop"
```

That makes one image with the same moments of their reel in each theme. Stills only, no render.

A theme does not pick the cards. Plan the edit as usual, and lean on the looks in the table: a `handwritten` reel wants polaroids and a hand-drawn list, a `bold` reel wants a stat card.

## Keeping one thing your own way

`brand.json` `"theme_overrides"` is laid over the theme last:

```json
{"theme": "bold", "theme_overrides": {"captions": {"size": 70}, "fonts": {"head": {"family": "Lora", "file": "~/reels/fonts/Lora.ttf", "weight": 700}}}}
```

## Making or adding a theme

A theme is a folder with `theme.json`. Put it in `~/reels/themes/<name>/` (a folder there wins over a built-in theme of the same name). This is also how a theme pack is added: copy its folders in.

```json
{
  "name": "My theme",
  "summary": "One line on what it looks like.",
  "brand": {"fonts": {"head": {"family": "Anton", "file": "Anton-Regular.ttf", "weight": 400}}, "captions": {"size": 62}, "colors": {"caption": "@light"}},
  "cards": {"title": {"align": "left", "color": "#FFFFFF"}},
  "css": [".tag { border-radius: 10px; }", ".cap .acc { background: @pop; }"]
}
```

- `brand`: anything `brand.json` takes that is about style (`fonts`, `captions`, `zoom`, `title_outline`, `title_tracking`, `caption_accent_shadow`, `colors.caption`, `colors.caption_accent`). Leave `name`, `colors.main` / `pop` / `light`, `vocabulary`, `mix` and `enhance` alone: those are the person's.
- `cards`: defaults per card type, used only when a card does not set that field.
- `look` (0.62.0): title accent, highlighted word and gradients as settings, in place of CSS (`look-settings.md`).
- `css`: extra rules added after the built-in ones. Classes are in `scripts/build_reel.py` (`.title`, `.tl`, `.ol`, `.cap`, `.acc`, `.tag`, `.cta`, `.card`, `.stat`, `.pop`, `.tile`).
- `@main`, `@pop`, `@light` stand for the brand's colors anywhere in the file. In `css`, `@head`, `@body`, `@accent`, `@hand` stand for the font families.
- A font `file` can be a bare file name. It is looked for in the theme folder, `themes/_fonts/`, the skill's `assets/fonts/`, then `~/reels/fonts/`. Ship the font's licence next to it.

## What a theme reaches

The build (`build_reel.py`), captions (`auto_edit.py`), the review page data (`review_sync.py`), the cover (`cover.py`) and the thumbnail studio all read the brand with the theme laid over it. The cut, the sound mix and the picture clean-up do not change with the theme.

Check a new theme on real footage before giving it to anyone: titles over a face, captions over a bright shirt, a long word in the head font.

## Look settings and text on the accent box (0.62.0)

The title's last-line accent, the highlighted caption word and dark gradients top and bottom are settings (`look` in
`theme.json`, `brand.json`, `theme_overrides` or `edit.json`), set on the My style page. `brand.json` `"text_on_accent"` is
the one setting for text on a box in the accent color, over every theme. Raw `css` still works. Read
`look-settings.md` before writing CSS for any of it.

## Outlines (0.56.0)

`brand.json` `"outlines": {"titles": true, "captions": false}` is set on the My style page. A key that is there wins over
the look's `title_outline`; a missing key changes nothing (titles follow the look, captions have no outline). Titles get
the stroke the build already drew for big headline type; captions get an 8 px stroke with `paint-order: stroke fill`.
The color is picked from the text's own lightness: dark (`#141414`) around light words, white around dark words.
`title_outline` (a color) and `title_outline_px` still set the title's color and width when you want something else.

## Lamplight (0.58.0; made over after 0.61.4)

Calm and warm, for talking to the camera. Captions are white, at y 1180, with no bar or box behind them. A highlighted
word (`"accent": true`) is drawn in the serif italic in the look's bright orange, a little larger than the words around it.
A caption that is 1 highlighted word is drawn alone, big. Dark gradients sit across the top and bottom of the video so white
words read on any wall. The opening title is a heavy white line and its last line is bright orange. A `tag` is a light pill
with a check mark. The camera does not push in.

The orange is the look's **default**, not a brand color. It is written in the look's own `look` block in `theme.json`
(`title_accent.color` and `caption_accent.color`, `#F08A4B`), so the brand's accent and colors are untouched, and anything
the person picks wins: the **Highlight color** dots on My style (they write `look.title_accent.color` and
`look.caption_accent.color` to `brand.json`, in every look) and the colors under **Fine-tune**. Do not write the orange
into the theme's `colors` or `brand.colors`: those are laid over `brand.json` and could not be changed.

There is one Lamplight. A "Lamplight Bold" look, which was this one written as settings, is folded into it; a `brand.json` or
`edit.json` that says `"theme": "lamplight-bold"` opens Lamplight (`THEME_ALIASES` in `scripts/theme.py`).

3 graphics came with this look and work in every look:

- `{"type": "statement", "over": "remember:", "text": "a bold line", "accent": "big line / second line"}`: the video goes
  soft and dim and the lines sit in the middle. Captions are hidden while it is up. Use it for the 1 or 2 lines a reel is
  built around, 3 to 4 seconds each.
- `{"type": "search", "text": "what they typed", "note": "a short note"}`: a search bar near the top; the words type in.
- `{"type": "formula", "parts": ["who", "want", "believe"], "done": 1}`: parts joined by plus signs. Put 1 on screen per
  part, each with `done` 1 higher, to fill the row in as the points are made.

## A look's own colors (0.58.0)

`brand.json` `"look_colors": {"lamplight": {"pop": "#F2A541"}}` lays those colors over the brand's 3 while that look is in
use. Other looks keep the brand's. Colors set for 1 reel still win. Keys: `main`, `pop`, `light`, each `#RRGGBB`.


## Chrome Pop (0.63.0)

Playful and bright, for talking to the camera. Captions build up word by word (`"reveal": "pop"` in the look's captions
block: each word appears at its moment with a small rise) in Lora Italic, pale lime `#E6F5A0`, at y 1560 with a subtle
shadow. A highlighted word (`"accent": true`) turns into Nunito Black in bright lime `#D7F25A`, a little larger. The lime is
the look's own default (its `look` block), so a Highlight color picked on My style wins and the brand's colors stay theirs.

Its signature is the `chrome` card: a punchline word as an iridescent silver foil balloon that pops in under the chin,
floats for about a second and pops out, while the caption line steps aside. Use 2 or 3 per reel. It is free by default
(drawn in SVG) and can be made by OpenAI for about $0.20 a word when the person has their own key. The card, the cost,
the key and the fonts (Arial Rounded MT Bold was the design font; Nunito Black is the free stand-in) are in
`chrome-words.md`.

`"reveal": "pop"` works in any look: put it in `captions` in `brand.json` or `theme_overrides`.
