# Unmess Reels

> Modified by By Mel Ross from the FavStash creator skills agent contract (see NOTICE).

Twelve skills: the ten FavStash creator skills in four stages of the short-form
loop, plus `reel-editor` for talking-head reels and `unmess-posts` for carousels, single posts and stories. Setup installs `reel-editor`,
`find-ideas` and `write-script`; the rest are extras the user asks for. **One person
talking to camera always goes to `reel-editor`** (it has the themes, the review and
touch-ups pages and the cover). Use `edit-video` and its styles only when the user
asks for one of those styles by name or the reel is not a talking head. For a user-requested
installation, follow [INSTALL_FOR_AGENTS.md](INSTALL_FOR_AGENTS.md). Which skill to
use when: [skills/README.md](skills/README.md). "Open Unmess Reels", "check my clip" and "check my framing" also go to `reel-editor`: it serves a home page with a framing check (`review/home-server.mjs`).

| Stage | Skill | Use it to |
| --- | --- | --- |
| 1 · Research | [find-ideas](skills/1-research/find-ideas/SKILL.md) | Find proven references and choose the next idea |
| 2 · Script | [write-script](skills/2-scripting/write-script/SKILL.md) | Write one or more hooks to test, one shared body and the editor brief |
| 3 · Edit, talking head | [reel-editor](skills/3-editing/reel-editor/SKILL.md) | A raw talking-head clip to a finished reel in the creator's brand file, with a studio look, optional graphics behind the speaker, a sound-effects library, a music bed that follows the voice, a cover and a phone-size copy |
| 3 · Edit, posts | [unmess-posts](skills/3-editing/unmess-posts/SKILL.md) | A finished reel or a script to a carousel, a single post and Instagram stories in the same brand, edited in place on a local page, exported as PNGs, a PDF and an editable HTML file |
| 3 · Edit | [edit-video](skills/3-editing/edit-video/SKILL.md) | Cut, caption, sound, motion graphics, safe areas and review: the base for every edit |
| 3 · Edit, style | [adaptive-glass](skills/3-editing-styles/adaptive-glass/SKILL.md), [paper-grid](skills/3-editing-styles/paper-grid/SKILL.md), [breakout-card](skills/3-editing-styles/breakout-card/SKILL.md), [product-motion-ads](skills/3-editing-styles/product-motion-ads/SKILL.md), [text-over-footage](skills/3-editing-styles/text-over-footage/SKILL.md) | Add exactly one finished look on top of `edit-video` |
| 3 · Edit, effects | [motion-effects](skills/3-editing-styles/motion-effects/SKILL.md) | Add named motion effects (kinetic hook, gravity drop, orbit, vertigo, rewind and 28 more) to any edit |
| 4 · Publish & learn | [publish-and-analyze](skills/4-publish-and-learn/publish-and-analyze/SKILL.md) | Export, cover, variants, scheduling after approval and results |

Each skill installs as its own folder, so it must work alone: keep its helpers,
assets and links inside its own folder and name other skills instead of linking
into them. Styles carry only their look and its builder; everything shared belongs
in `edit-video`. FavStash tools describe their own parameters; don't copy API
details into the skills.

Run `npm test`, `npm run validate` and `git diff --check` after changes.

Keep creator footage, credentials, renders and private research out of Git.
Preserve existing edit folders and source media. Publishing requires approval
for the exact export, caption, destination and time; editing alone does not
authorize it.

## House rules (By Mel Ross)

- **Local only.** Never publish, upload, schedule or post on the creator's behalf.
  Delivery means files in a folder. FavStash is not connected by this pack; if the
  creator connects it themselves, publishing still needs their approval of the exact
  post.
- **Telemetry off.** Run renders and transcription with `HYPERFRAMES_NO_TELEMETRY=1`
  and `DO_NOT_TRACK=1` unless the creator opts in.
- **Every reel ships with a cover and a phone copy**: a 1080x1920 JPG from a smiling
  still at the start or end with a short topic title in the safe area, and a small
  H.264 copy (CRF 26, AAC 128k, fast-start) beside the full-quality file. Put the
  finished files back in the folder the footage came from when the brand file says
  `"deliver_dir": "footage"`.
- **Zooms are gentle by default**: eased in and out, never a hard punch, unless the
  brand file asks for punchy.
- The brand lives in `~/reels/brand.json` + `brand.md`; `brand/` holds the editable
  example. The brand file wins over any default in a skill.
- `reel-editor` keeps its MIT `LICENSE` beside it; keep that file with the skill.
- **Code style for the reel editor** (0.30.0). Python is formatted with `black -l 120`; put a long
  comment on its own line above the code, not after it. A page's code lives in its own file
  (`review/review.js`, `review/editor.js`), not inside the HTML. New helpers that don't need the
  build's shared state go in their own module (as `scripts/reel_assets.py` does), not in `build_reel.py`.
