# Chrome words and the Chrome Pop look

Added by By Mel Ross (0.63.0).

## The look

`"theme": "chrome-pop"` in `brand.json` (every reel) or `edit.json` (one reel), or pick **Chrome Pop** on the My style page.

- **Captions** build up word by word (each word appears at its moment with a small rise, 0.14 s), lower centre (y 1560),
  in Lora Italic 62 px, pale lime `#E6F5A0`, with a subtle shadow.
- **Highlighted words** (`"accent": true`) switch to a chunky rounded sans, heavy, a little larger (66 px), bright lime
  `#D7F25A`. The lime is the look's own default (`look.caption_accent.color`), so a Highlight color picked on My style wins.
- **Chrome words**: 2 or 3 punchline words per reel pop in as iridescent silver foil balloon letters (below). Fewer is
  better: one every 5 to 10 seconds at most.

The caption line is hidden while a chrome word is up: a line that is showing when the word pops in is cleared at that
moment, and a line that starts while the word is up waits until it has gone (or is left out if less than 0.4 s is left).

## The chrome card

```json
{"type": "chrome", "text": "wow", "start": 4.3}
```

| Field | Default | What it does |
|---|---|---|
| `text` | (needed) | The word or 2 short words. Drawn lowercase. |
| `start` | (needed) | When the word is said. The pop starts 0.05 s before. Tie it to the word with `"on_word"` like any card. |
| `end` | `start` + 1.3 | When it pops out. The float in between is about 1 s. |
| `y` | 1330 | Centre of the word, in frame pixels. Moved down below the chin when it would touch the face (the build says so). |
| `w` | 860 | Widest it can be (300 to 1000). A short word is not blown up: it keeps the letter size of a longer one. |
| `tilt` | -4, 3, -3 in turn | Degrees. |
| `src` | none | Your own see-through PNG of the word, used as it is. |
| `engine` | from `brand.json` | `auto`, `css` or `openai`, for this word only. |
| `sound` | off | `true` adds a soft pop. |

The motion: 0 to 110% in 0.15 s with a tilt, settle to 100% in 0.10 s (the wobble), a gentle float (10 px up and back),
then 112% and out in 0.2 s. A soft drop shadow sits under it. In a split screen the word goes in the top panel.

It works in every look, not only Chrome Pop.

## Where the chrome comes from

| Engine | Cost | What you get |
|---|---|---|
| `css` | free | Drawn in the page with SVG: Pacifico (OFL, bundled) puffed out with a rounded stroke, a height map lit for chrome bands, pastel pink, mint and lilac tints, a bright highlight and a thin seam. Sharp at any size. Nothing is sent anywhere. |
| `openai` | about **$0.20 a word** | A real-looking foil balloon from OpenAI `gpt-image-2` (1536x1024, quality high), made on flat green and keyed to a see-through PNG. Price as of 2026-12-08; check [OpenAI's pricing](https://openai.com/api/pricing/). |

`brand.json` `"chrome": {"engine": "auto"}` (the default): `openai` when an OpenAI key is found, `css` when not.
Set `"engine": "css"` to never spend money, or `"openai"` to say you expect it (with no key the build says so and draws
the free one).

**The key.** Only from the environment (`OPENAI_API_KEY`), or from a file you name: `"chrome": {"key_file":
"~/somewhere/.env"}` reads the `OPENAI_API_KEY=` line of that file. Keep that file outside this repo. The key is never
written to the reel, the project, the cache or the build log. Never put a key in `brand.json` itself.

**Made once.** Each word is kept in `~/reels/chrome-words/` (and copied into the reel's `chrome/` folder), so a rebuild,
a re-render or another reel with the same word costs nothing. Delete a file there to make that word again. The live
preview on the pages never calls OpenAI: it shows a word already made, or the free chrome, and the build makes the rest.
`REEL_CHROME_OFFLINE=1` stops every OpenAI call for one build.

The only network call is the image request to `api.openai.com`, and only with a key and the `openai` or `auto` engine.

## By hand

```bash
python3 scripts/chrome_word.py make "wow"                 # make (or find) the OpenAI PNG for a word, prints its path
python3 scripts/chrome_word.py svg wow yes --out a.html   # a page with the free chrome, to look at in a browser
python3 scripts/chrome_word.py key raw.png out.png        # key any green-background picture to a see-through PNG
```

The key step uses NumPy when it is installed (the key that was tested and approved) and ffmpeg's `chromakey` and
`despill` when it is not.

## Fonts

| Part | Font | Licence |
|---|---|---|
| Captions | Lora Italic | SIL OFL 1.1 (bundled, `themes/_fonts/OFL-Lora.txt`) |
| Highlighted words and titles | Nunito Black (a static 900 instance of the Nunito variable font) | SIL OFL 1.1, no Reserved Font Name (bundled, `OFL-Nunito.txt`) |
| Free chrome words | Pacifico | SIL OFL 1.1 (bundled, `OFL-Pacifico.txt`) |

The look was designed with **Arial Rounded MT Bold** for the highlighted words. That font belongs to Monotype and comes
with macOS and Microsoft Office; it can't be shipped here. Nunito Black is the free stand-in: rounded ends, heavy, close in
width. On a Mac that has Arial Rounded you can use it for your own reels:

```json
"theme_overrides": {"fonts": {"accent": {"family": "Arial Rounded MT Bold", "file": "/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf", "weight": 700}}}
```

## Check before you share

Grab a still at every chrome word: the word sits under the chin, the caption line is gone while it is up, nothing is
cut off at the edges. The free chrome is close to a balloon, not the same: it has no crimped seams or wrinkles. Pick the
OpenAI one when the reel is a showpiece.
