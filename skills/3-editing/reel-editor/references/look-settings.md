# Look settings: a look as settings, not CSS

Added by By Mel Ross (0.62.0).

A look used to need raw CSS for three common things: a different style on the last line of a title, a different style on
the highlighted caption word, and dark gradients top and bottom. They are settings now. The old way (a theme's `css`
list) still works and is still added; a setting is drawn after it, so a setting wins over the same thing said in CSS.

Someone who says "white words, orange serif highlights, dark gradients top and bottom" gets it from the **My style**
page (`/my-style`: Title ending, Highlighted words, Gradients, Words on an accent box), with no CSS and no file edits.

## The `look` block

It goes in the same JSON in any of these places. Later wins, key by key:

1. a theme's `theme.json`, as `"look": {...}` (or inside its `"brand"`),
2. `brand.json` `"look"` (the person's own: this is what My style writes, and it beats the theme),
3. `brand.json` `"theme_overrides": {"look": {...}}`,
4. `edit.json` `"look"` (one reel).

`@main`, `@pop` and `@light` stand for the brand's colors, as everywhere in a theme. Every key is optional. A key that is
missing leaves the look as it is. A value that isn't valid (a color that isn't `#RRGGBB`, a font that isn't one of
`head`, `body`, `accent`, `hand`, `serif`) is dropped.

```json
"look": {
  "title_accent":   {"color": "#F08A4B", "font": "head", "weight": 700, "italic": false, "shadow": "#000000"},
  "title":          {"shadow": "#000000"},
  "caption_accent": {"color": "#F08A4B", "font": "accent", "weight": 700, "italic": true, "box": "none", "shadow": "#000000"},
  "gradient":       {"top": 0.66, "bottom": 0.7, "top_height": 34, "bottom_height": 38, "color": "#000000"}
}
```

| Setting | What it does |
|---|---|
| `title_accent` | The **last line** of a title with 2 or more lines: `color`, `font` (a font role), `weight` (100 to 900), `italic` (true or false), `shadow`. A `*highlighted*` word inside that line takes the line's color as well (before, it kept its own, which is why the CSS needed `!important` on child elements). A light color gets a dark soft shadow unless you say `"shadow": "none"`. A title card with `"last_line": false` is left alone. |
| `title` | `shadow` for every title. A card's own `"shadow"` wins. |
| `caption_accent` | The highlighted caption word: `color`, `font`, `weight`, `italic`, `shadow`, and `box`: `"none"` draws it with no box (a look's tile or bar behind it is switched off for the word), or a `#RRGGBB` box. A color or box picked on the Edit page's Captions box for this reel or in `caption_highlight` still wins. |
| `gradient` | A dark gradient over the video and the speaker, under every title, graphic and caption. `top` and `bottom` are strengths from 0 to 1 (0 or missing = none at that edge), `top_height` and `bottom_height` are how far it reaches, in percent of the frame (10 to 80, default 34 and 38), `color` defaults to black. It is a `#back::before` rule: `#back` sits above the video and the cut-out, so the gradient is seen. A look's own halo in `#behind` is under the video and can't be seen, and `#mid::before` would dim titles. |

Shadow values: `"#RRGGBB"` is a soft shadow in that color, `"none"` is no shadow.

### Lamplight, as settings

The shipped Lamplight look is written this way in its `theme.json`, with no CSS for the colors, so its orange is a default that
the My style page's **Highlight color** dots (or any `brand.json` `look`) replace:

```json
"look": {
  "title_accent":   {"color": "#F08A4B", "font": "head", "weight": 700, "italic": false},
  "caption_accent": {"color": "#F08A4B", "font": "accent", "weight": 400, "italic": true, "box": "none"},
  "gradient":       {"top": 0.66, "bottom": 0.7}
}
```

### The Highlight color dots

My style has one row, **Highlight color**, under Overall look: "As the look has it" and 10 colors. A dot writes the same color
to `look.title_accent.color` and `look.caption_accent.color` in `brand.json`; "As the look has it" takes both colors out
again. It works in every look. The per-part rows (Title ending, Highlighted words, Gradients, Words on an accent box) are
under **Fine-tune**, closed until opened. A pale dot gets a dark edge by itself (next section).

### Pale colors get an edge by themselves, and Touch-ups has the dots too

A pale color (relative luminance over 0.4: Butter yellow, Grossular Green, Peach Mousse, Nantucket Breeze, Flushing Pink and
most of the others, but not the bright orange) set as `look.title_accent.color` or `look.caption_accent.color` is drawn with a
dark edge (`-webkit-text-stroke` `rgba(25,22,18,.8)`, `paint-order: stroke fill`), even with Outlines off, because pale words
over a light wall cannot be read. A plain default color is never changed. Turning Outlines off for titles or captions on My
style (an explicit "No outline") turns the edge off for that part. A caption highlight on a tile or box keeps its own colors.
Minimal's highlighted word is heavy with a dark edge of its own, in every color.

The per-reel **Touch-ups** page has the same Highlight color row (the same 10 colors, in the same order). It writes
`edit.json` `"look"` (`title_accent.color` and `caption_accent.color`) for that reel only, which beats My style's and the
theme's; "As my style has it" takes the two colors out again. A different color already in `edit.json` is replaced and the
page says so. `POST /api/highlight-color {"color": "#RRGGBB" | ""}`.

## `text_on_accent`: one setting for text on the accent box

`brand.json` `"text_on_accent": "#FFFFFF"`. When caption words sit on a box in the accent color (`colors.pop`: a look's tiles,
a caption bar, or a box its CSS draws with `@pop`), their text takes this color, **whatever the theme says**. It used to
take 3 places to hold for every theme: `colors.caption` and `colors.caption_accent` in `brand.json`,
`theme_overrides.colors`, and `caption_highlight.text`.

- It applies to **all the words** when the box behind them is the accent color, and to **the highlighted word** when its
  own box is (or, with no box of its own, when all the words are on one). Words on a white box, or on no box, are left
  alone.
- It beats the theme, `colors.caption` in `brand.json` and `theme_overrides`. A `caption_highlight` picked on the Edit
  page (the words, or the highlighted word's text) is a pick for exactly that thing and still wins. `edit.json`
  `"text_on_accent"` sets it for one reel.
- **Contrast.** Since 0.61.4 the build swaps a caption color it can't read (contrast under 2.5 to 1) on its box. A
  `text_on_accent` is a choice, so the build keeps it and prints `NOTE (tell them)` with the ratio. The My style page shows
  the same warning next to the color. White on a bright orange is about 2.5 to 3, which is why the 0.61.4 swap used to
  take it back.
- A theme's raw CSS that hard-codes a text color with `!important` is the theme's own and is not touched. Use the
  settings above.

## Color and shadow on a title or note

`color` (`#RRGGBB`) and `shadow` (`#RRGGBB` or `"none"`) on a `title`, `note` or `arctitle` card (`color` also on a `quote`).
For example the cream "part 8" title over a cream sweater: `{"color": "#FFFFFF", "shadow": "#000000"}`.

- **Where to set them.** The Edit page's graphic card for a title, note or arched title has **Text color** and **Shadow behind
  the words** (saved on the board as `color` and `shadow`; the import writes them onto the card). Touch-ups has the same 2
  controls. The editor's `card_set` accepts them (`review/editor-core.mjs`); an empty value takes the key off, so the look's
  own color and shadow come back.
- **Re-imports carry them.** `scripts/touchups.py` carries every changed field of a card by its id, so a color or shadow set
  by hand in `edit.json` or on Touch-ups comes through the next import (the test is `tests/reel-look-settings.test.mjs`).
  A card whose moment is cut now is left out and reported, as before.
- **Contrast defaults.** With no `shadow`, a title gets the look's (`look.title.shadow`) or none. A light `title_accent` color
  gets a dark shadow by default.

## Where it is read

`scripts/theme.py` (`clean_look`, `shadow_css`, `gradient_css`, `apply_text_on_accent`, `load_brand`) lays the settings over the
brand. `scripts/build_reel.py` draws them. `review/my-style.html` and `review/editor-server.mjs` (`GET`/`POST /api/my-style`
take `look` and `text_on_accent`) are the page. `review/editor-core.mjs` has `cleanLook`, the same check in JavaScript.
