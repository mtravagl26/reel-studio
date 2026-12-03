---
name: unmess-posts
description: "Use when someone wants an Instagram or LinkedIn carousel, or Instagram stories, made from a finished reel or from a script - 'make a carousel from this reel', 'turn my reel into slides', 'make stories for my new reel', 'open Unmess Posts', 'carousel and stories'. Opens a local page that reads the reel's words, pulls still frames, has Claude draft the slides and stories in the brand's voice, lets the person edit every line in place and exports PNGs, a PDF and optional short videos to a folder. Also use when the reel editor's 'Make a carousel' button or the home page's 'Carousel and stories' request sends them here."
---

# Unmess Posts

> Added by By Mel Ross (0.59.0). Local only: it reads reels and writes files on this computer and never posts, schedules or uploads.

A local page for carousels (4:5, 3:4 or 1:1 slides) and Instagram stories (1080x1920) in the person's brand. It starts from a **finished reel** (its words become the script and its frames become the pictures) or from a **pasted script** with their own pictures. Claude drafts the slides and stories; the person edits each line on the preview, then exports.

## Start it

```bash
node app/server.js            # from this skill's folder; prints http://localhost:4310
```

Give the person the link. Leave it running. Before starting it, check whether it is already up: `curl -s http://localhost:4310/api/health` answers `{"app":"unmess-posts","ok":true}`. If the port is taken by something else, start it with `PORT=4311 node app/server.js` and give that link.

To open one reel straight away (what the reel editor's "Make a carousel" button does):

```text
http://localhost:4310/?reel=<URL-encoded absolute path>
```

The path can be a reel folder (it must hold `final.mp4`), a file in one, or any `.mp4`, `.mov` or `.m4v`. Only paths inside the home folder are accepted, after resolving links; anything else gets a plain error. Add `&brand=<slug>` to pick a brand.

`GET /api/health` returns `{"app":"unmess-posts","ok":true}` and allows cross-origin reads only from `http://localhost:<port>` and `http://127.0.0.1:<port>`, so another local page can check that it is running. Every other request must come from this computer's browser.

Needs Node 22+ and Google Chrome (exports). ffmpeg and ffprobe pull frames and make videos. No npm packages.

## What the person does on the page

1. **Start.** "Start from a reel" lists finished reels, newest first, with a thumbnail and word count; tests, samples and older `-v2` versions are behind "Show tests and older versions". "Start fresh" takes a pasted script and dropped pictures.
2. **Words and frames.** A reel's words fill the script box with fillers (um, uh, "you know", doubled words) taken out and the brand's word list applied. 8 stills are pulled across the reel, the sharpest of every 3 (and, on a Mac, the clearest face); one is marked **Suggested cover**.
3. **Checks and questions.** Script checks (hook, one ask, never-use words, numbers as digits, length), then the goal, the one ask or comment keyword, where each picture goes, look, size, length and what to make: carousel and stories, carousel only, or stories only.
4. **Who writes it.** **Claude** is the default: the page runs the person's own signed-in Claude Code CLI in print mode with no tools (`claude -p --tools ""`), with the prompt on stdin and nothing saved, about 30 to 90 seconds. If Claude can't run, the page says why in one line and offers the 2 fallbacks: **Continue without AI** (the script split as written) or **Copy a prompt for another AI**. The messages:
   - no `claude` command: "Claude Code isn't installed on this computer (no `claude` command found). Install it, or continue without AI."
   - not signed in: "Claude isn't signed in: run `claude auth login`, or continue without AI."
   - busy, out of usage, or another failure: one line saying so, with the same 2 buttons.
5. **Edit.** Click any text on the preview to change it (`*word*` = accent italic, `**word**` = bold). Move, duplicate, delete, swap pictures, Undo (Cmd+Z). Stories keep text between y 250 and 1580, clear of Instagram's top and bottom bars; "Show what Instagram covers" draws those bands on the preview only. Dashed boxes mark where to add Instagram's link, poll or question sticker by hand (a PNG can't carry a real sticker).
6. **Export.** PNGs, a PDF for LinkedIn and `slides.json` (with where it came from), plus `stories/` with the story PNGs and `stories.json`. "Animate my slides" also makes a short MP4 per slide. Re-exporting the same carousel on the same day replaces it.

## Where things live

| What | Default | Change with |
|---|---|---|
| Reel folders it lists (read only) | `~/reels` (`REELS_HOME`): each folder holding `final.mp4` | `UNMESS_REELS_DIRS=/a:/b` adds more |
| Loose finished MP4s with no reel folder | none | `UNMESS_VIDEO_DIRS=/a:/b` |
| Brands, working renders, compiled Mac helpers | `~/reels/posts/` (`brands/`, `renders/`, `bin/`) | `UNMESS_POSTS_HOME` |
| Exports | `~/reels/posts/exports/<date>-<cover headline>/` | `UNMESS_EXPORT_DIR` (any folder, a synced one included) |
| Claude CLI | `claude` on PATH, then its usual install places | `CLAUDE_BIN` |
| Chrome | the usual install places | `CHROME` |

**Words from a reel folder**, first found wins: `master_transcript.json`, `qa_transcript/transcript.json`, `transcript.json` or `review_reel.json` trimmed to `edl.json` "keep" spans. The title comes from `review_reel.json` or `reel.json`, else the folder name. Frames come from `master.mp4` when there is one (no burned-in captions), else `final.mp4`. A reel with no words is transcribed only if `whisper-cli` and a whisper.cpp model are already on the computer (`WHISPER_MODEL`, or the models the reel editor's transcription downloaded); otherwise the page asks for the words.

**Brands.** Each brand is a folder in `brands/` (`brand.json`, `library.json`, `slides.json`, `assets/`, `history/`). The first run copies in **Harbor & Co (sample)**, a made-up brand, so the page has something to show. "New brand" makes the person's own; the Brand tab sets name, handle, logo, 6 colors, fonts (a Google Font name or an uploaded font file), voice and look (paper, clean, bold). Brand fonts given by name load from Google Fonts when a slide renders, so that needs internet; uploaded font files don't.

## Mac-only parts

Two helpers use Apple's Vision framework and are compiled with `swiftc` the first time they are needed (into `~/reels/posts/bin/`; Xcode command line tools: `xcode-select --install`):

- `app/faces.swift`: finds faces in candidate frames so the suggested cover has a clear face. Without it (not a Mac, or no compiler), frames are ranked on sharpness alone; nothing else changes.
- `app/cutout.swift`: "Cut out from a photo" on the Library tab removes a photo's background. Elsewhere the button says plainly that cutouts only run on a Mac.

## Rules

- Never post, schedule or upload. Delivery means files in the export folder.
- Reel folders are only read. Uploaded MP4s are kept in the system temp folder only while frames are pulled, then deleted.
- Building again replaces the current slides; the previous set is kept in the brand's `history/`.
- Keep the person's words. The prompt tells Claude to use only ideas, facts and numbers from their script and to mark gaps as `[FILL IN: ...]`.

## Check it works

From the repository: `node --test tests/unmess-posts-*.test.mjs` (the browser test needs Chrome and ffmpeg and skips without them; Claude is replaced by a stand-in, so no sign-in is used).
