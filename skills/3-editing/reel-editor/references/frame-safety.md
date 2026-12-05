<!-- Added by By Mel Ross (frame safety). -->
# Graphics that don't read: the frame check, badges and the sticker check

Three things a person should never have to open frames to find: words running off the edge, a small picture nobody can see, a pale logo lost in busy footage. The editor now finds them, fixes what it safely can, and says in plain words what it did.

## 1. Text inside the frame (every build)

`build_reel.py` hands its job to `scripts/frame_safety.py`, which runs the build, opens the page it wrote in headless Chrome (HyperFrames' own browser, else an installed Chrome, about a second) and measures where every card's words really land on the 1080x1920 frame. Words that pass the left or right edge, or sit nearer than `safe_margin` (brand.json, default 40 px), are fixed by building that card again smaller, down to a floor of 60% of its size. The result is checked again (up to 3 corrections).

- Kinds that can be shrunk: `title`, `tag`, `cta` and every kind in `_SIZE0` (`arctitle`, `note`, `quote`, `xlist`, `stat`, ...). Other kinds (`card`, `shot`, `tiles`, ...) are reported, not resized.
- Nothing is written to `edit.json`: the person's own `size` and `scale` stay as they set them; the shrink is applied at build time only.
- Output is `note:` lines (what was shrunk, and by how much) and `warning:` lines (what could not be fixed: already at the floor, or a kind that can't be resized). The Edit page and Touch-ups show these as build notes; `storyboard.py` carries them too. Read both kinds out to the person.
- No Chrome: titles are estimated from letters and size, and the note says it was an estimate. `brand.json` `{"frame_check": false}` or `REEL_FRAME_CHECK=0` switches the check off.
- The build leaves `proj/frame_cards.json` (every card and picture, where they sit, what the check did). QA reads it.

## 2. `badge` for popups and stickers

`"badge": true` (white), `"brand"` (the brand's `light` colour) or `"#RRGGBB"` on a `popup` or `sticker` draws a rounded-square plate behind the picture, sized to it (a margin of about 10% of its size, soft shadow). It works for GIF, PNG and SVG; the picture stays where it was placed and the plate grows outwards. A photo with a badge is not given the white photo border as well. `"frame": true` keeps the border instead. `brand.json` `"badge": true` makes it the default for every picture and sticker that doesn't say (video clips excepted). The Edit page's graphic card has a **Plate behind the picture** list.

## 3. Sticker size and contrast (QA)

`scripts/qa.py` calls `scripts/frame_qa.py`. For each picture it sets the picture's own pixels against the footage behind it (`master.mp4`, the cut before graphics, at the middle of the card). A picture is flagged when it is small (longest side under 240 px of 1080), or when more than 60% of it is within 1.6x the brightness of what is behind it, and the line says to turn on `"badge": true`. Text still outside the frame after the build **fails** the check; a flagged picture is advice only. QA reports the measured pieces under *Measured* and says so under *Not checked* when it could not (no build record, no Chrome, `edit.json` changed after the build). The older "cards: text inside the frame" look is still a person's look; this check does not replace looking at readability.
