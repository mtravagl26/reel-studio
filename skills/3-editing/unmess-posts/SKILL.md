---
name: unmess-posts
description: "Use when someone wants an Instagram or LinkedIn carousel, a single post (one image), or Instagram stories made from a finished reel or from a script - 'make a carousel from this reel', 'make a carousel from this script', 'turn my reel into slides', 'one post from this', 'make stories for my new reel', 'open Unmess Posts'. Opens a local page that reads the reel's words, pulls still frames, has Claude draft the slides, single post and stories in the brand's voice, lets the person edit every line in place and exports PNGs, a PDF, an editable HTML file and optional short videos to a folder. Also runs without the page (app/cli.js). Also use when the reel editor's 'Make a carousel' button or the home page's carousel or stories request sends them here."
---

# Unmess Posts

> Added by By Mel Ross (0.59.0). Local only: it reads reels and writes files on this computer and never posts, schedules or uploads.

Carousels (4:5, 3:4 or 1:1 slides), a **single post** (one 1080x1350 or 1080x1080 image) and Instagram **stories** (1080x1920) in the person's brand. It starts from a **finished reel** (its words become the script, its frames the pictures) or from a **pasted script**. Claude drafts; the person edits each line on the preview, then exports.

## Before you make anything: read the brand and the library

1. **Brand.** Unmess Posts uses the Unmess Reels brand: `~/reels/brand.json` and `~/reels/brand.md` (`REELS_HOME` if set), written by the reel editor's setup interview. It takes the name, the main / pop / light colors (text and lines / accent / page), the head and body fonts (their files when they exist), the call to action (brand.md "Call to action"), the word list and the "never" rules. Posts-only choices sit in a `"posts"` section of that brand.json (logo, handle, look, voice and words to avoid, stickers per slide, color or font overrides, setup answers); the reel editor ignores that section. **No brand.json?** The page and the command line use the made-up sample brand Harbor & Co and say so: suggest the reel editor's setup interview, or the page's Brand tab.
2. **Library.** The brand's saved pictures are in `<UNMESS_POSTS_HOME>/brands/<brand>/library.json` (name, kind, tags, favorites, where each was used). Pictures are only kept there when the person saved them.
3. **Pictures: use only theirs or the built-ins.** Use a picture from the library, one they hand you, a frame of their reel, or one of the 24 built-in line icons (`app/public/icons.js`: calendar, clock, checklist, phone, laptop, chart, trend, money, idea, target, chat, mail, people, star, heart, camera, pencil, book, search, lock, gift, sparkle, folder, link). **Never invent a logo, a brand mark, a photo of the person or a screenshot.** When a slide would be stronger with a picture you don't have, list it ("Slide 3 would be stronger with a phone screenshot of the app") instead of guessing.

## Start the page

```bash
node app/server.js            # from this skill's folder; prints http://localhost:4310
```

Give the person the link and leave it running. Check first whether it is already up: `curl -s http://localhost:4310/api/health` answers `{"app":"unmess-posts","ok":true}`. If the port is taken by something else, start it with `PORT=4311 node app/server.js`.

To open one reel straight away (what the reel editor's "Make a carousel" button does): `http://localhost:4310/?reel=<URL-encoded absolute path>`. The path can be a reel folder (it must hold `final.mp4`), a file in one, or any `.mp4`, `.mov` or `.m4v`, and must be inside the home folder (links are resolved first); anything else gets a plain error. Add `&brand=<slug>` to pick a brand.

`GET /api/health` allows cross-origin reads only from `http://localhost:<port>` and `http://127.0.0.1:<port>`, so another local page can check it is running. Every other request must come from this computer's browser (other host names and other websites are refused).

Needs Node 22+ and Google Chrome (exports). ffmpeg and ffprobe pull frames and make videos. No npm packages.

## Without the page: "make a carousel from this script"

```bash
node app/cli.js --script script.txt [--brand <slug>] [--make carousel,single,stories] [--keyword WORD] \
                [--out <folder>] [--no-ai] [--html-only] [--save-assets]
```

- Writes `slide-NN.png`, `carousel (LinkedIn).pdf`, `single/single-01.png`, `stories/story-NN.png`, `slides.json` and `posts.html` (the editable file, below) to `--out`, else `<exports>/<date>-<headline>/`. `--script -` reads stdin. `--make` is any mix (default `carousel,stories`).
- Claude drafts by default (the person's own signed-in CLI). If Claude is missing or signed out it says so (`claude auth login`) and splits the script as written; `--no-ai` does that on purpose.
- `--keyword WORD` makes the ask "comment WORD"; otherwise the ask is to save the post.
- It prints what **would be stronger with a picture**. It uses a matching built-in icon on point and ask slides, and otherwise nothing; library matches are named, not used. Pass the list on to the person.
- `--html-only` skips PNGs and the PDF (no Chrome needed). `--save-assets` saves the built-in icons it used to the library; without it nothing is saved.
- Show the person the folder and the list of missing pictures. Don't post anything.

## What the person does on the page

1. **Brand kit (first run).** For their own brand, the page asks one question at a time, only for what's missing: logo, handle or website, a few photos of themselves, icons or stickers or graphics, the look (paper, clean, bold), words to avoid. Every step has Skip, and Close asks again later. The Brand tab keeps a checklist of what's still missing. The sample brand is never interrupted.
2. **Start.** "Start from a reel" lists finished reels, newest first; "Start fresh" takes a pasted script and dropped pictures.
3. **Words and frames.** A reel's words fill the script box with fillers taken out and the brand's word list applied; 8 stills are pulled and one is marked **Suggested cover**.
4. **Checks and questions.** Script checks, then the goal, the one ask or keyword, where each picture goes, look, size, length and **what to make: any mix of Carousel, Single post and Stories** (default carousel and stories). Leaving one out keeps what they already have for it.
5. **Who writes it.** **Claude** is the default: the page runs the person's own signed-in Claude Code CLI in print mode with no tools (`claude -p --tools ""`), the prompt on stdin, nothing saved, about 30 to 90 seconds. Claude is told to keep their words, one idea per slide, and for the single post one idea in about 40 words, plus a `"visual"` hint per slide. Only if Claude can't run does the page show 2 fallbacks, with one line saying why:
   - no `claude` command: "Claude Code isn't installed on this computer (no `claude` command found). Install it, or continue without AI."
   - signed out (`claude auth status`): "Claude isn't signed in: run `claude auth login`, or continue without AI."
   - busy, out of usage, or another failure: one line saying so.
   The fallbacks: **Without AI** (the script split as written) and **Copy a prompt for another AI**.
6. **Needs a graphic.** Slides (and the single post) whose `"visual"` hint has no picture get a card: use a matching library picture, upload one, use a built-in icon (in the brand's accent color), or skip.
7. **Edit.** Click any text on a preview to change it (`*word*` = accent italic, `**word**` = bold). Move, duplicate, delete, swap pictures, Undo (Cmd+Z). **Single post** tab: layout switcher (hook and 3 to 5 points, quote, stat), 4:5 or 1:1, in-place editing and checks (about 40 words, 3 to 5 points, never-use words, digits). Stories keep text between y 250 and 1580; dashed boxes mark where to add Instagram's link, poll or question sticker by hand.
8. **Export.** PNGs, a PDF for LinkedIn and `slides.json` (with where it came from), plus `single/` and `stories/`. **Export HTML** writes one `posts.html`: every slide, the single post and the stories, CSS inline, pictures inside the file, fonts linked; each line is editable there and each frame has a **Save PNG** button (drawn in the browser, needs internet for the fonts).

## The library: opt-in

- Nothing is saved silently. Each picture has a **Save to library** star. It starts **on** for icons, stickers, logos, brand graphics and cutouts, and **off** for screenshots, reel stills and one-off photos.
- Unsaved pictures never enter `library.json`; they are listed under **Recently used** (about 20, file names only, no copies), each with a Save button.
- Saved pictures: one entry per picture (same bytes = same picture), tags, favorites, search, "Used in", bulk delete, and a **Not used in 90 days** view for clearing out.
- The Unmess Reels assets folder named in brand.md ("Graphics") is listed on the Library tab, read only; Add copies one picture in.

## Where things live

| What | Default | Change with |
|---|---|---|
| Unmess Reels brand (read, plus its `"posts"` section) | `~/reels/brand.json`, `~/reels/brand.md` | `REELS_HOME`; `UNMESS_LINK_REELS=0` to not use it |
| Reel folders it lists (read only) | `~/reels`: each folder holding `final.mp4` | `UNMESS_REELS_DIRS=/a:/b` adds more |
| Loose finished MP4s with no reel folder | none | `UNMESS_VIDEO_DIRS=/a:/b` |
| Brands, library, working renders, compiled Mac helpers | `~/reels/posts/` (`brands/`, `renders/`, `bin/`) | `UNMESS_POSTS_HOME` |
| Exports | `~/reels/posts/exports/<date>-<cover headline>/` | `UNMESS_EXPORT_DIR` (any folder, a synced one included) |
| Claude CLI | `claude` on PATH, then its usual install places | `CLAUDE_BIN` |
| Chrome | the usual install places | `CHROME` |
| Settings for one computer | none | `app/local.json`: `{"env": {"NAME": "value"}}` (not committed) |

**Words from a reel folder**, first found wins: `master_transcript.json`, `qa_transcript/transcript.json`, `transcript.json` or `review_reel.json` trimmed to `edl.json` "keep" spans. Frames come from `master.mp4` when there is one (no burned-in captions), else `final.mp4`. A reel with no words is transcribed only if `whisper-cli` and a whisper.cpp model are already on the computer; otherwise the page asks for the words.

Fonts named in a brand load from Google Fonts when a slide renders (needs internet); font files from the Unmess Reels brand (`~/reels/fonts/...`) are copied into the brand folder and used instead.

## Mac-only parts

Compiled with `swiftc` the first time they are needed (into `~/reels/posts/bin/`; Xcode command line tools: `xcode-select --install`):

- `app/faces.swift`: finds faces in candidate frames so the suggested cover has a clear face. Elsewhere, frames are ranked on sharpness alone.
- `app/cutout.swift`: "Cut out from a photo" on the Library tab. Elsewhere the button says plainly that cutouts only run on a Mac.

## Rules

- Never post, schedule or upload. Delivery means files in the export folder.
- Reel folders and the assets folder are only read. Uploaded MP4s sit in the system temp folder while frames are pulled, then are deleted.
- Building again replaces the current slides; the previous set is kept in the brand's `history/`.
- Keep the person's words. The prompt tells Claude to use only ideas, facts and numbers from their script and to mark gaps as `[FILL IN: ...]`.
- Only the `"posts"` section of `~/reels/brand.json` is ever written (a copy of the file is kept once as `brand.json.before-posts`).

## Check it works

From the repository: `node --test tests/unmess-posts-*.test.mjs` (the browser tests need Chrome and ffmpeg and skip without them; Claude is replaced by a stand-in, so no sign-in is used). `UNMESS_TEST_SHOTS=<folder>` keeps screenshots of each step.
