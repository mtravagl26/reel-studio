---
name: reel-editor
description: "Use when someone drops a raw talking-head video (phone clip, selfie video, webcam recording) and wants it edited into a short-form reel, TikTok or YouTube Short in their own brand style - 'edit this', 'make this a reel', 'cut this down', 'add captions and graphics', 'send it to CapCut'. Delivers the full-quality MP4, a phone-size copy and a Reel cover. Also use when they hand over one long recording and want short reels from it ('find my best clips', 'cut this into reels'), the first time someone installs this skill or says 'set up my brand', when they want a cover or thumbnail for a reel ('open my thumbnail studio', 'make a cover'), when they say 'open Unmess Reels' or ask whether a clip is filmed well ('check my clip', 'check my framing'), and when they want a reel with no talking (footage with music, a title and a screen clip)."
---

# Reel editor

Turns a raw talking-head clip into a finished, on-brand vertical reel. Every brand choice (colors, fonts, caption style, sounds, CTA) comes from the person's **brand file**, never from defaults baked into this skill. You do the editing; they only make the calls that are theirs.

> Based on [claude-reel-editor](https://github.com/nicolapocock/claude-reel-editor) by Nicola Pocock (MIT, see `LICENSE`). Modified by By Mel Ross: gentle eased zooms by default, a Reel cover and a phone-size copy with every delivery, delivery back to the footage folder, a local review page when Artifacts aren't available, a render option without `nice`, telemetry off, a studio-look step, graphics that can sit behind the speaker, a 40-effect sound library, and a three-level mix with music that dips under the voice. 0.5.0: a Style Menu (looks called by ID), a storyboard of stills before building, a permanent word list for names, and a true audio crossfade at cuts.

**Local only.** Everything runs on this computer. Never upload, publish or schedule a reel, and never post on their behalf; delivery means files in a folder. The scripts set `HYPERFRAMES_NO_TELEMETRY=1` and `DO_NOT_TRACK=1` unless the person has turned telemetry on themselves.

## Before anything else: is there a brand file?

The workspace is `~/reels/` unless `REELS_HOME` is set.

- **No `~/reels/brand.md`** → run the setup interview in `references/setup-interview.md` first. Do not edit a clip without a brand file, even if they say "just use whatever". The interview takes 5 minutes and it is the whole point of this skill.
- **Brand file exists** → read `brand.md` and `brand.json` in full, then continue.
- **They want to start from an example** → copy `brand/brand.example.json` + `brand/brand.example.md` from this repo to `~/reels/brand.json` + `brand.md`, then walk through the interview to make it theirs (name, colors, fonts, CTA).

## Check the tools (once per machine)

`bash scripts/doctor.sh` - checks ffmpeg, Node, the HyperFrames guides (optional: a warning, never a stop) and (if the brand file says CapCut) the CapCut connector. Fix anything it flags before editing. Install steps are in the repo README.

## Starting from a long recording

If the footage is one long recording (a talk, an interview, a long ramble) and they want short reels from it, find the clips first: `references/find-clips.md`. It ranks 30-60 s moments from the transcript, you read them and propose 3-5, **they choose**, and `scripts/find_clips.py extract` sets up one reel folder per chosen clip with the span to keep. Then carry on with the edit below from step 2 (the transcript is already in the folder).

## The edit, in order

**Before step 1: they choose the kind of reel (0.15.0).** When someone drops in a clip or says "edit this" and the request does not already name the kind of reel, don't start cutting and don't jump to a review or touch-ups page. Start the home page (`node review/home-server.mjs`, see "Home page and framing check") and give them its link, or ask in chat: **Simple talking head** (captions, zooms, few graphics) or **Talking head with graphics** (titles, lists, pictures, GIFs; then give them the looks page link too). Carry on once they have chosen. A request that already says the kind ("as a simple talking head", a request copied from the home page) skips this.

Each reel gets its own folder: `~/reels/<yyyy-mm-dd>-<short-name>/`. Copy the raw clip in as `raw.<ext>` (e.g. `raw.mov`), never edit the original (the thumbnail studio only finds footage named `raw.*`; iPhone HDR clips are converted to standard color automatically at the cut, see `references/look-and-layers.md`, and the build tells you if that was not possible), and write the folder the clip came from into `source_dir.txt` in the reel folder (one line, absolute path): with `"deliver_dir": "footage"` the finished files go back there.

1. **Transcribe** - `python3 scripts/transcribe.py <clip> transcript.json`. Uses ElevenLabs Scribe when `ELEVENLABS_API_KEY` is in `~/.config/reels/.env` (tight word timing; captions land on the word), else local Whisper (free). Local Whisper's word times run late, so `transcribe.py` lines them up with whisper-cli's word alignment (`scripts/word_timing.py`, 0.29.0) and prints how late the word starts still run against the audio. If it prints a `TIP` about `caption_lead`, pass it on once. If it says the alignment didn't run, the times are local Whisper's own and can run 0.1 to 0.5 s late; say so.
2. **Clean the voice** - `bash scripts/clean_audio.sh <clip> voice.wav` (noise removal is on by default; add `--no-denoise` to skip it). A gentle chain: DeepFilterNet at 20 dB, no gate, no presence or air boost, light EQ, de-esser, a 11 kHz roll-off and 2:1 compression, then loudness to -16 LUFS with a true peak under -2 dBTP. Quiet phone recordings sounded distorted when a big gain went through a gate and boosts, so the default stays soft; `LUFS=-14 TRUEPEAK=-1.5` in the environment brings the old level back for a loud, music-led reel (details in `references/sound-and-mix.md`).
3. **Review (their call)** - propose: lines to cut (repeats, false starts, rambles), fillers to drop, CTA moved to the end, and the graphics plan. Length is their call: `brand.json` `"max_seconds"` is a target (default 180 s, the point where Instagram stops recommending a reel to non-followers), so never cut good lines or raise the speed just to get under it; say the length and let them choose. **Wait for their yes before cutting.** This is the step people care most about.
   **Look at the start and end before proposing cuts:** grab a frame every 0.5 s for the first and last 4 s. Cut any camera setup (pointing at the floor/garden, flipping the camera, reaching for the phone) even if words are spoken over it. Start on the first frame where they're settled in shot, and on a word that works as an opener.
   - **Main path: the Reel Review page.** First check that the `Artifact` and `ArtifactData` tools exist in this session (load them through tool search if they're deferred). If they do, follow `references/review.md`: they tap words to cut, watch the live rough cut, check graphics, captions, sound and color, then say "build preview" (0.18.0: at the local link the page's Build preview button runs the build itself; see `references/review-local.md`, last section, for what that leaves to you). Its import step writes `edl.json` + `edit.json`, so skip to step 4's cut and step 5.4's render.
   - **Graphics they ask for on the page** come back from the import as `GRAPHICS AMOUNT:`, `GRAPHIC WANTED:` and `PLACE IT` lines (0.16.0: they can move a graphic and put it in front of the face or behind the head on the review page). Build every one into `edit.json` before the render (`references/review-local.md`, last section).
   - **No Artifact tools: the same page, served locally.** Follow `references/review-local.md` (a small local server, nothing uploaded; they can open it on their phone over the same Wi-Fi). It is one link for the whole reel: review first, and the same link opens touch-ups after the build.
   - **Every reel gets the Edit page's data, including one you build straight through (0.45.1).** Do the "Per reel" steps in `references/review-local.md` before you give anyone the link, even when they asked for a finished reel with no review stop, such as an episode of a series. Without `review_db/reel/current.json` the link can only show a note, the storyboard and Touch-ups. **When they say "set up the Edit page for this reel"** on a reel that is already built: run those "Per reel" steps from its `proposal.json` (write one from `edit.json` and `edl.json` if it is missing, so it describes the reel as built), keep `edit.json` as it is, and tell them their next build from the page starts from that proposal, so hand changes you made in `edit.json` after the proposal are listed for them first.
   - **At the local link, step 1 is the new Edit page (0.43.0).** The reel link opens `/studio`: 4 tabs (Trim, Style, Audio, Wrap up) beside 1 preview. It reads and writes the same `review_db/review/current.json` as the Reel Review page, so everything in `references/review-local.md` about importing, "build preview" and the lines only you can act on is unchanged. Say "the Edit page" and name the tab when you point them somewhere. Touch-ups (`/touchups`) and the storyboard (`/storyboard`) open from Wrap up after the first build. The earlier page is still at `/review`, and the claude.ai Artifact path still publishes it. Details: `references/editor-page.md`, "The swap".
   - **Fallback: review in chat** only if the local page can't run or they prefer chat. Show the transcript as numbered lines (format in `references/rough-cut.md`), then the card list in step 5.
4. **Tighten, then cut + speed** - write `edl.json` from the approved lines, then `python3 scripts/tighten.py <folder>`: it removes fillers and shortens pauses inside the kept lines, as hard as the brand's `"pacing"` says (`natural` default, `tight`, `fast`; presets in `scripts/pacing.py`). They never approve these one by one. Then `REEL_PREVIEW=1 python3 scripts/cut.py <folder>` (if it prints `TIP (tell them once):` about 4K, 60 fps or HDR, pass it on in one line) (cuts at 1080p; a 4K brand's `--final` render re-cuts at 4K later). Speed comes from the same preset unless `brand.json` sets `"speed"`. Listen-check: re-transcribe `master.mp4` and confirm no clipped words at the joins. **Studio look:** `cut.py` also applies the gentle studio look (on by default; `brand.json` `"enhance"`) and a slight background blur behind the speaker, and writes `enhance_before_after.jpg`. Look at it with them before the review step; adjust or switch off parts per `references/look-and-layers.md`.
5. **Graphics + captions: fill the template, don't design.** You are the editor here, not the designer - the look is already built from the brand file.
   1. `python3 scripts/transcribe.py master.mp4 master_transcript.json`
   2. `python3 scripts/auto_edit.py <folder>` → drafts `edit.json` (captions in their caption mode, zoom points in `punch`). Zooms follow `brand.json` `"zoom"`; the default is a slow 1.04x push over 2.5 s that eases in and out, then eases back out at the next point, never a hard punch. Space them about every 6-7 s and start them on a sentence, not mid-word.
   3. Edit `edit.json` yourself, in one pass: set `"accent": true` on the one key word per sentence, and add cards at the density `brand.json` `"graphics"` asks for: `minimal` about one every 8-12 s, `balanced` (default) every 4-6 s, `busy` every 2-4 s. A line with nothing to show gets no card; don't chart every number or screenshot every tool just to fill the gap. Card types and fields are in the header of `scripts/build_reel.py`; any card can sit **behind** the speaker, in front, or both (`"layer"`, see `references/look-and-layers.md`), and an `orbit` card sends 1-6 photos round their head, behind it and in front (same file). The overall look is a **theme** (`editorial`, `bold`, `handwritten`, `whimsical`, `minimal`): `"theme"` in `brand.json` or `edit.json`, see `references/themes.md`, and extra sounds go in with `"sfx_events"` (40 effects, `references/sound-and-mix.md`); a list reel told in chapters (one item each, cutting between talking to camera, a split screen and a slide with a small face inset) is the Roundup layout, `references/roundup.md`; HyperFrames catalog motions (carousels, charts, counters, notifications, cursor, follow cards) are in `references/motions.md`. Every card must show what that exact line says.
      - **Hook title:** max ~10 characters per line, 2-3 lines (`"still / uploading / screenshots?"`), so it renders big. It's the only text with an outline.
      - **Carousel:** if `brand.json` has `"require_carousel": true`, every reel gets one (`motion` card, a `carousel-*` name, `images` from screenshots/their assets). If no line suits one, ask them; if they say no, set `"no_carousel_ok": true`.
      - **Screenshots:** for a tool or site they name that the line is about, run `bash scripts/screenshot.sh <url> shots/<name>.png`. Exit code 2 means the site blocked it: try the tool's marketing page, or ask them for a screenshot. Never use a blank one.
      - Mix the kinds: website shots, a color block, a list card (`"glass": true` for liquid glass), a sticker from their assets, a `follow` card for the big moment, a counter or chart when they say a number.
   4. `REEL_PREVIEW=1 bash scripts/render.sh <folder>` → draft `final.mp4` + stage timings (1080x1920, low priority). At 1080p (the default) the approved draft is the final: render again only if `edit.json` changed, or with `--capcut` on the CapCut route. If `brand.json` asks for 4K, run `bash scripts/render.sh <folder> --final` after they approve (it re-cuts the master at 4K first; `--final --capcut` on the CapCut route). render.sh ends with `scripts/mix_audio.py`: voice, music bed (dips while they speak, rises in the gaps) and effects at three levels, normalised to -16 LUFS with a true peak under -2 dBTP (the same level as the voice chain; `brand.json` `"mix"` can ask for -14 / -1.5 instead) (`references/sound-and-mix.md`). If a layered card's cutout edges failed the check, the build said which shot was drawn as a plain overlay instead: tell them. If a render started in the background fails with `uv_os_setpriority EACCES`, use `scripts/render-nonice.sh` instead (same render, without `nice`; set `REEL_NO_NICE=1` for `cut.py` too).
   Do **not** hand-write composition HTML or use other HyperFrames workflows here: they are slower and ignore the brand template. Only if they explicitly ask for an effect the template lacks (e.g. text behind their head), say it's slower, then use the `hyperframes` skill for that one effect.
6. **QA** - write the approved script (the kept lines) to `<folder>/expected.txt` so the missing-words check runs, then `python3 scripts/qa.py <folder>` (on a 4K brand: `REEL_PREVIEW=1` for the draft, plain again after `--final`) (loudness, size, length, missing words). Then grab a frame at every card and look: text inside the frame, readable over the background, on brand. Fix `edit.json` and re-run render.sh until it passes.
7. **Cover (every reel, no exceptions)** - `python3 scripts/cover.py <folder> candidates` makes a sheet of stills from the first and last 4 s. Look at it and pick one where they're smiling, eyes open, not mid-word. Then `python3 scripts/cover.py <folder> --at <seconds> --title "short / topic title"` → `cover.jpg`, 1080x1920, a 2-3 line title of a few words in the brand's head font, inside the area the profile grid shows. Look at the cover before delivering.
   - **Say what was done.** `node review/receipt.mjs <folder>` prints the receipt: how much was cut, the speed, captions, each kind of graphic, sounds. Paste its lines when you show the preview and again at delivery. They are counted from the reel's files, so don't reword the numbers.
   - **Caption (0.20.0, step 4 on the pages).** After the cover, write the Instagram caption: 3 drafts (short, medium, long) into `caption.json`, then give them the Caption page link (`/caption`) to pick and edit one. Read `references/caption.md` first: it has the steps, the limits (hook 125 characters, 5 hashtags, 2,200 in all) and the rule that a caption only says what the reel says or what they told you. The caption they choose is delivered beside the video.
8. **Deliver** - **ask where to save it first (0.21.0).** When the reel is finished, ask the person where they want it saved, every time, unless they have already said "always save there". Run `bash scripts/deliver.sh <final.mp4> "<clear name>"`: with no folder chosen it stops and prints the choices to offer (the same place as last time, the folder the clip came from, Movies, Desktop). Offer those and let them name any other folder. Then run it again with `--to "<their folder>"`; add `--remember` only when they say to always use that folder, and they won't be asked again. It makes `<name>.mp4` (full quality), `<name> (phone).mp4` (small copy for a phone), `<name> cover.jpg`, and `<name> caption.txt` when they chose a caption. Tell them where the files are; they post it themselves. Never pick the folder for them.
9. **CapCut (only if `brand.json` has `"capcut": true`)** - build the editable CapCut draft and give them the link. `references/capcut.md`.

Tell them what changed, and what to check by ear (cuts, names, brand words spelled right).

## Cover / thumbnail

Since 0.38.2 the step bar's **2 Cover** starts the thumbnail studio itself from the Unmess Reels link (`/cover`), so you rarely need to start it. The review page's **Cover** tab links to the thumbnail studio, a local page for picking the cover frame, adding a headline in their brand fonts and downloading 1080x1920, 1080x1440 and 1080x1080 PNGs. Start it with `python3 scripts/thumbnail_studio.py <reel>` in the background, check it answers, then send the link. When they say "open my thumbnail studio", start it the same way (safe if it's already running). Details: "Thumbnail studio" in `references/review.md`. No review page? Start it with `--open` and send the link in chat.

## Storyboard after every render (0.36.0)

After each render the Edit page opens on its **Storyboard** tab: the render split into scenes (cut at card starts and ends, then pauses, at most 5 s each), one still per scene, what is said, what is on screen, and flags. The page makes it on its own after a render from the page. After a render you run yourself, make it with `python3 scripts/scenes.py <reel>` (newest `renders/v*-phone.mp4`, else `final.mp4`).

- **Before you send any preview link:** run `scenes.py`, open `editor/storyboard/<version>/sheet.jpg` (every still in one picture) and read every flag it prints: dead air, words with no caption, card words they never say. Fix them first, or tell them which you left and why.
- **Their notes:** when they say their storyboard notes are ready, read `editor/storyboard/<version>/notes.json`. Each scene they wrote on has `note`, its `start` and `end`, what's said and what's on screen. Work through every note, then re-render; the new render gets a fresh storyboard. Scenes marked `ok` stay as they are.
- Make changes through the pages or the touch-ups operations, never by hand-editing `edit.json`.

## Editing a finished reel by tapping (the touch-ups page)

When the person wants to change a reel that is already built (fix a caption word, drop a piece, switch text or sounds on and off, add a GIF, graphic or photo, make pictures circle their head, change the theme), don't rewrite `edit.json` by hand: send them the Unmess Reels link (`node <skill>/review/studio-server.mjs <reel folder> --lan --port 4792`; if the review link is still running it is the same server). They tap, every change is saved with an Undo, and **Re-render** runs the usual cut/render/QA and keeps earlier renders. It never delivers. The page has a live preview: changes show within seconds, and Re-render is only needed once at the end. Read `references/editor-page.md` before starting it; GIPHY search is `references/giphy.md`: the pages take the person's GIPHY key in a box and save it, so never walk them through editing a file or Terminal for it. Pictures can be gif, png, jpg, webp, heic or svg. A picture popup with no `pos` sits in the middle of the screen and 2 at the same time sit side by side (0.16.0); leave `pos` out unless they chose a place. Colors for one reel are `edit.json` `"colors": {"main", "pop", "light"}`; they set them in the color box on either page.

## Word list (permanent vocabulary)

`~/reels/brand.json` can carry a `"vocabulary"` block: `terms` (correct spellings of names and brand words), `prompt` (fed to Whisper as spelling hints) and `corrections` (what Whisper mishears -> the correct word, lowercase keys, one or more words, e.g. `"akme": "Acme"`, `"acme corp": "Acme Corp"`). `scripts/auto_edit.py` applies `corrections` to every caption it drafts; pass `vocabulary.prompt` as `--prompt` to `whisper-cli` when you transcribe yourself. Add a name the moment the person corrects one, and check every caption for mishears of names and brand terms before rendering. The example is in `brand/brand.example.json`.

## Cuts

Cut only at the end of a sentence or in the quietest part of a natural pause, on a frame boundary (1/30 s), with at least 60 ms of quiet after the out-point and 80 ms before the next word. `edl.json` may carry `"xfade": 0.035`: `scripts/cut.py` then crossfades the audio at each join (each piece carries 35 ms of the quiet after its cut, and the picture cuts at the same instant, so reel time stays frame-exact). Without `"xfade"` the older short dip-fade at each join is used. Never keep a piece shorter than about 1 s. A short list of every join (source in/out, reel time, the words on both sides of it, decoded from the cut master) helps the person check the cuts.

## Call a look by ID (Style Menu)

**Recommended looks (0.34.0).** `python3 scripts/recommend.py <reel-folder | clip> [--style simple|full]` picks 3 to start from (a theme, a hook, a layout or ending) from the clip itself: how light their top and wall are, the room above their head, and what they say once there's a transcript. Each pick comes with its reason in plain words. The home page and Touch-ups show these as "Recommended for this clip". When someone new doesn't know where to start, offer these 3 with their reasons, by name; don't lead with IDs.

The person can pick looks by ID: H1-H20 hooks, C1-C18 captions, L1-L28 layouts ("H3, C2, L8"). Read `references/style-menu.md`: it says, per ID, which `edit.json` / `brand.json` setting or card produces it (`assets/style-menu.json` has the same table, with a ready `recipe` per look, for scripts) and which are only *partial* or *not built*. Built: H3, C1, C2, C3, L2, L4, L6, L7, L8, L9, H6, H7, H8, H10, H11, H12, H13, H14, H15, H16, H17, H19, H20, C6, C7, C8, C9, C10, C11, C12, C13, C15, L10, L12, L13, L14, L15, L16, L17, L19, L20, L21, L22, L23, L24, L1, L11, L25, C17, C18, L26, L27, L28; partial: H2, C5; not built: H1, H4, C4, L3, L5; cut or writing choices with no setting: H5, H9, C16; planned only (not recommended, never offer): H18, C14, L18. Say plainly when an ID is not built; never fake it. To use a built look, copy its recipe card(s) into `edit.json` with the person's own words and times, or its `brand` block into the reel's brand settings; a recipe with `needs_photos` waits for their pictures. The eye rules apply to all of them: graphics go in the top corners or the lower third, never on the eyes unless the person asked, and captions step aside under lower-third cards.

## Background music (0.28.0)

When the request says `Play my track "..." softly in the background`, set `edit.json` `"music"` to that file in `~/reels/music`. Read `references/music.md` for the levels, the every-reel track and first-time setup. Never download music for the person or add a track they didn't pick. If a track needs credit (CC BY), put its credit line in the caption.

## Arched title and hand trail (0.23.0)

Only when the person asks for it: an `arctitle` card (a headline arched over the head, with an optional line under it) and a `hand_trail` (gold stars that follow a moving hand). Read `references/hand-trail.md` first. The trail needs a Mac with the Swift compiler; without it the reel still builds and the trail is left out, so say so. Never add a trail the person did not ask for.

## A clip with no talking

A reel can be footage with music and no speech: someone walking, a screen clip in a window, a title and a closing button. The steps run with an empty transcript, with 3 changes: (1) clean the audio with `CLEAN=light bash scripts/clean_audio.sh ...`, because the full clean-up is built for a voice and damages music; (2) skip `tighten.py`, there are no pauses to find; (3) there are no captions and nothing to tap on the review page's Cuts tab, so agree the title, the clips and the length in chat, then build and use the touch-ups page. `qa.py` reports words as not checked. Say all of this once, plainly.

## Home page and framing check

`node review/home-server.mjs` serves the first link a person gets (http://127.0.0.1:4790/): drop in a clip to check how it was filmed, pick the kind of reel, copy the request. Read `references/home-and-framing.md`. Run `python3 scripts/framing_check.py <clip>` yourself on every new clip before transcribing; on a retake verdict say why in one line and ask whether to edit anyway. "Simple talking head" in a request means few graphics; "talking head with graphics" means lots, plus the looks page link.

## Material kits

`"kit": "<name>"` (brand.json, edit.json, a theme, or `--kit`) builds the list card, step label and the `note` card from real pictures of paper, tape, labels and stickers instead of drawn boxes. Read `references/material-kits.md`. The bundled `standin` kit is placeholder art: the build prints `NOTE (tell them)` when it is used, and you pass that on every time.

## Looks page, style card, labelled checks, standing notes

Read `references/style-flow.md`. In short: (1) `python3 scripts/notes.py list` before every edit, and follow its rules; a style note goes in with `notes.py add`, and the same note twice becomes a rule in `brand.md`. (2) They can pick looks by sight at the reel link plus `/styles` (picks land in `<reel>/style-picks.json`), or from the file `scripts/style_menu_page.py` writes. (3) Before the first render of a reel, run `python3 scripts/style_card.py <folder>`, show its 6 lines, and wait for a yes. (4) `qa.py` ends with Measured / Looked at / Not checked: pass `--looked` only for what you opened yourself, and give the person all 3 lines.

## Storyboard first (before building new looks)

When the person wants to compare looks or themes, or you are about to use a look they have not seen on this footage, show **stills, not videos**: `python3 scripts/storyboard.py <reel-folder> --out <NEW folder> --option "A=H3,C2,L8" --option "B=theme:bold"`. One image, about 25 s, no render, and the reel folder is never written to. Options, `--content` and what to check before sending it: `references/style-menu.md` ("Storyboard").

## Their brand rules win

If the brand file and your taste disagree, the brand file wins. If they correct something during an edit ("no, never outline captions"), add it to `brand.md` under "Rules" straight away so the next edit gets it right.

## Before you show a preview (0.34.6)

These come from a real reel where each one cost a round of renders.

- **Trust the audio over the transcript.** `transcribe.py` drops words heard where the voice is silent and prints `dropped N words heard where you're silent: ...`. Tell the person which, once. Never put a caption or a card on a stretch where they aren't speaking.
- **Look at the whole reel before you show it.** Take stills every 2 seconds across the whole cut, not a few, and look at every one: captions readable on their top, nothing covering the face, no empty card, no caption hidden under a card. Then check the cut for stretches of silence at the start, the end and between lines.
- **Card text is words they say and kept.** Never write a row or title from words that were cut or that they didn't say.
- **Change a built reel through the pages, never by editing `edit.json` by hand.** Hand edits put the page out of step: its preview looks out of date, Build preview overwrites them, and their own saved changes get missed. Use the Edit page, or ask them to.
- **Read their saved changes first.** Before you build or re-render, read what they saved on the review page (`review_db/review/current.json`) and on Touch-ups, and build on that.
- **One look at the whole thing beats many small fixes.** When a fix causes a new problem, stop, take the full set of stills again, and fix together what belongs together.

## Common mistakes

| Mistake | Instead |
|---|---|
| Editing before a brand file exists | Run the setup interview |
| Cutting on Whisper word times blindly | Check the joins; nudge cuts into the quiet gap between words |
| Captions or cards on words Whisper heard in silence | `transcribe.py` drops them; say which. Check the audio, not only the transcript |
| Hand-editing a built reel's `edit.json` | Change it on the Edit page, so the page, its preview and Build preview agree |
| Cards placed where captions sit, so captions keep moving | Read the build's `captions: steady ...` line; more than 2 stretches means move the cards out of the caption spot |
| Graphics that decorate instead of illustrate | Each card shows what this exact line says |
| Captions in a font the brand file bans | Re-read brand.md "Rules" before step 5 |
| Saying CapCut works everywhere | It doesn't (see capcut.md). The MP4 route always works |
| Fixing QA failures by lowering the bar | Fix the edit, re-run QA |
| Delivering without a cover, or with an eyes-closed / mid-word still | Make the cover from the candidates sheet and look at it |
| Fast snap zooms on a calm brand | Leave `"zoom"` at the gentle default unless the brand file asks for punch-ins |
| Uploading, posting or scheduling | Never: delivery is files in a folder |
| Layered graphics that never overlap the speaker | Behind-the-speaker cards must overlap them to read as depth; otherwise leave them in front |
| Silent fallback when a cutout fails | Tell them which shot was drawn as a plain overlay, and why |
| Piling on sound effects | Effects sit 10-15 dB under the voice and should be rare; one per beat at most |
| Music at one fixed level under the voice | Set `"music"` in `brand.json`; `mix_audio.py` ducks it by the voice |
