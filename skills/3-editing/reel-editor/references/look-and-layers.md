# Studio look and graphics behind the speaker

Added by By Mel Ross (see the repo NOTICE). Everything runs on this computer; nothing is uploaded.

## Studio look (natural by default)

`scripts/cut.py` applies it while it cuts, so it costs no extra video generation:

| Part | What it does | Setting (`brand.json` → `"enhance"`) |
|---|---|---|
| Exposure | nudges the picture toward a comfortable middle brightness, by a small bounded step, only as far as the clip needs | `"exposure": 1` |
| Color | a touch of contrast and saturation, a hint of warmth; no hue shifts, so skin stays skin | `"color": 1`, `"warmth": 1` |
| Denoise | mild phone-grain cleanup (`hqdn3d`) | `"denoise": 1` |
| Sharpen | mild sharpening of brightness only | `"sharpen": 1` |
| Background | a slight blur behind the speaker, speaker stays sharp (needs the cutout below) | `"background": 1` |

It does not smooth skin: natural, not plastic. **Out of the box only the mild denoise and sharpen are on. The color grade (exposure, color, warmth) and the background blur are OFF**; turn one on by setting it to 1 (for example `"background": 1`). Every amount is a multiplier: 1 is standard strength, 0 is off, 2 is double; `"strength"` scales all of them; `"on": false` turns the whole look off. A reel can override with `"enhance"` in its `edl.json`.

**Review it:** `python3 scripts/enhance.py <reel> compare [--at <seconds>]` writes `enhance_before_after.jpg` (before on the left, after on the right); cut.py also writes one automatically. Look at it before the review step and say what to change ("less sharp", "no background blur").

## Color: iPhone HDR clips and what the files are labelled

iPhone video is often HDR (HLG, BT.2020, sometimes Dolby Vision). ffmpeg without a tone-mapper only relabels those pixels as standard color, so the picture comes out lighter, greyer and cooler than the real scene. So `cut.py` converts an HDR clip up front with **`avconvert`, the HDR to SDR converter built into macOS** (`scripts/hdr2sdr.py`; nothing to install, nothing leaves the computer), keeps the whole length, the sound and the upright orientation, checks the result with ffprobe, and cuts from the converted file (`source_sdr.mp4` in the reel folder, made once and reused; `source_color.json` records what happened). Standard (SDR) clips are not touched.

If the clip is HDR and the conversion is not possible (not a Mac, or `avconvert` failed its check), the clip is used as it is and the build says so: **"color is only approximate"**, and `enhance.json` carries the same note. Tell the person plainly; the fix is to film in "Most Compatible" or run the cut on a Mac. `REEL_NO_AVCONVERT=1` forces that fallback (for comparing).

Handy by itself: `python3 scripts/hdr2sdr.py <clip> --check` says whether a clip is HDR; `python3 scripts/hdr2sdr.py <clip> <out.mp4> [--start S --duration D]` converts a clip or just a span of it (useful before a stabilise/crop step that decodes frames itself).

Every video this editor encodes is labelled BT.709 (`-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv`): the cut, the background-softened master, the full-quality and phone copies. Unlabelled video is guessed differently by different players. If you ever pipe frames through RGB yourself (a Python step, or a `gbrp` filter chain), two ffmpeg defaults shift the color, so say what you mean: encode with `-vf scale=in_range=full:out_range=tv:out_color_matrix=bt709` (the default matrix is the old BT.601), and convert with `scale=flags=accurate_rnd+full_chroma_int` (ffmpeg's default fast YUV to RGB conversion reads about 3 levels dark at HD size). `cutout.py` already does this. A JPG cover has no such label (it is plain sRGB). `enhance.json` in the reel folder records what was applied.

## The cutout

`scripts/cutout.py` makes a person matte with **Apple Vision** (built into macOS, runs on this computer) and cleans it with ffmpeg: edge tightened, 1 px feather, steady across 3 frames. It needs macOS and the Swift compiler (`xcode-select --install`). A 20 s clip takes about 30 s. On other systems (or with `REEL_NO_CUTOUT=1`) there is no cutout: the background blur is skipped and layered graphics fall back to plain overlays in front, and the build says so. Your own white-on-black matte video works too: `python3 scripts/cutout.py <reel> build --matte matte.mp4`.

`python3 scripts/cutout.py <reel> sheet` writes `cutout_check.jpg`: for three moments, the frame, the matte, and the speaker alone on magenta. Look at the edges before layering.

Fixing a matte for one set of footage, in `edit.json`:

```json
"cutout": {"include_dark": [[600, 1120, 480, 340]], "exclude": [[x, y, w, h]], "include": [[x, y, w, h]], "matte": "my-matte.mp4"}
```

(pixels on the 1080x1920 frame). A microphone, or anything dark, that sits in front of the speaker is usually missing from the matte, so a graphic behind them would show through it: `include_dark` adds only the dark pixels inside the box (the microphone and its boom, not the wall or chair around them); an optional fifth number is the darkness limit (default 100, higher takes in lighter objects). `include` adds the whole box, `exclude` removes it (an unwanted blob such as a chair arm), and `matte` brings your own white-on-black matte video instead of Apple Vision. Check the result with `cutout.py <reel> sheet`.

## Layers: behind, in front, or both

Any card in `edit.json` can say where it sits:

```json
{"type": "title", "start": 7.1, "end": 11.6, "text": "six / weeks", "y": 470, "size": 330, "layer": "behind"}
```

- `"layer": "front"` (default): the usual overlay above everything.
- `"layer": "behind"`: between the background and the speaker's cutout. They stand in front of it: big type and shapes behind a head look like part of the scene. Put the card where it overlaps the speaker, or it looks like a normal card.
- `"layer": "both"`: the card sits behind, and a copy also shows in front inside `"front_part"` (`"bottom"` default, `"top"`, or `[x, y, w, h]`), so it weaves around them. Use it for a banner or swoosh that passes behind the head and across the body.

Works for title, tag, card, shot, image, sticker and cta cards; full-frame ones (block, page, motion, follow) stay in front, and the build says so. Behind-the-speaker cards zoom with the camera so they stay anchored to the scene.

## Photos that circle the head (orbit)

Added by By Mel Ross (0.7.0).

```json
{"type": "orbit", "start": 6.0, "end": 12.0, "src": ["shots/a.jpg", "shots/b.jpg", "shots/c.jpg"]}
```

1 to 6 photos, graphics or GIFs travel round an oval ring. On the far side of the ring they pass behind the speaker's head; on the near side they pass in front and grow a little. Each photo is drawn twice, under and over the speaker's cutout, and the two copies swap at the far left and right of the ring, where the photo is beside the head.

- **Where the ring goes** comes from the cutout (`cutout.head_box`): `"level": "crown"` (default) rings the top of the head and keeps the near side above the eyes; `"level": "chest"` rings below the chin. The build prints the ring it chose (`orbit card 0: ring centre (540, 426), 250 x 50 px`). Override with `"center": [x, y]`, `"rx"`, `"ry"`. The head is a guess from the silhouette, not face detection: look at a frame before delivering.
- `"size"` (photo width in px; default 40% of the head's width, between 120 and 200), `"period"` (seconds per lap, default 4), `"dir": -1` (other way round), `"depth"` (how much bigger the near side is, default 0.16), `"frame": false` (no white border).
- It needs the cutout, so macOS (or a matte of your own). Without one, or where the cutout fails its edge check, the photos show on the near side of the ring only and fade at the sides, and the build says so. Tell them.
- Keep it short (4 to 8 s) and use it once in a reel. Captions carry on underneath; with `"level": "chest"` check the ring does not sit on them.

**Edge check, shot by shot.** Before a card is layered, `cutout.py check` looks at the matte for that stretch: the speaker must fill a plausible share of the frame, the matte must not jump or flicker, and its edges must be clean rather than mushy. If a shot fails, that card is drawn as a plain overlay in front, and the build prints which shot and why (`note: card 1 at 13.0s (tag): not layered behind the speaker (...)`). Tell them when that happens.

Render time: the speaker layer is a transparent WebM (`cutout/person.webm`, VP9 with alpha) that HyperFrames draws above the behind graphics; a 20 s reel renders in about a minute.

## Stickers and the clip strip (0.49.0, Style Menu L26 and L27)

`stickers` puts 3 to 6 of the person's pictures around the head and shoulders. Each picture is cut out of its background by `cutout.object_cutout()` (Apple Vision, `scripts/sticker_cutout.swift`, macOS 14 or later, cached by the picture's hash in `~/reels/cache/stickers`). A picture that is already see-through is used as it is. On any other computer, or when no object is found, the picture shows whole inside a white sticker border and the build log says how many did. Placement uses the head box from the speaker cutout when there is one, and a usual talking-head position when there isn't. A sticker that would sit on the face is moved to the nearer side, and one on the captions is lifted above them; the build log names each picture it moved.

`strip` takes a still from each clip, or 5 frames of the reel itself when it is given fewer than 2, and slides the row at `speed` px a second. It adds no time to the reel.

## The full-screen cutaway (0.52.0, Style Menu L28)

`{"type": "cutaway", "src": "photos/x.jpg", "start": s, "end": e, "zoom": 1.08, "focus": [0.5, 0.4], "in": "cut", "out": "cut"}` cuts to 1 picture, GIF or clip that fills the 1080x1920 frame while the voice keeps going, then cuts back. It is different from `page`, the inset and the Roundup slide: the speaker is not on screen at all, and nothing frames or blurs the picture.

- **Layer.** It is drawn in `mid`: over the speaker video and anything behind or beside the speaker, under the front graphics, the captions and the hand trail.
- **Fit.** The picture covers the frame and the overflow is cropped. `focus` (0 to 1 across, 0 to 1 down) is the point that stays in frame and that the zoom pushes toward. A wide picture loses its sides: set `focus` to the part that matters, or use a tall picture.
- **Zoom.** Runs the whole card with `sine.inOut`. A number is the end scale (1 = none, at most 1.3). `"out"` goes from 1.08 to 1.
- **In and out.** `"cut"` or `"fade"` (0.15 s).
- **Length.** No `end` means 2 s. The build log notes a cutaway under 1.2 s or over 4 s.
- **Captions.** Any caption on screen during a cutaway gets the dark backing a full-screen slide's captions get. `"cutaway_captions": false` in brand.json turns it off.
- **Camera zooms.** An `edit.json` `punch` time that lands inside a cutaway is skipped, and the log says how many.
- **Sound.** A clip plays muted. The reel's length and its sound are unchanged.

