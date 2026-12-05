# Rough cut review

Show the transcript grouped into spoken lines (break at pauses over ~0.4 s or sentence ends), numbered, with times:

```
 1  0.0-2.1   okay so
 2  2.1-5.8   I taught Claude to edit my reels this week        ✂ cut "okay so" (warm-up)
 3  5.8-9.4   and honestly it's kind of wild                     ✂ drop filler "kind of"
 4  9.4-13.0  comment EDIT and I'll send you the setup           ↓ move to end (CTA)
 ...
Projected length: 41 s at 1.1x
```

Then ask: "Happy with these cuts? Tell me any line numbers to keep or cut."

Propose cuts for:
- warm-ups and false starts ("okay so", a sentence they restart)
- a line that repeats an earlier point
- fillers: um, uh, like (as filler), kind of, sort of, basically, essentially, you know
- long pauses (only if measured; most people pause less than you'd think)

False starts (0.26.0): `review_sync.py export` runs `scripts/false_starts.py` on every reel and adds what it finds to the proposed cut: a word said twice within 1 s, a phrase started and restarted with the same 2-4 words (the first try goes), a word broken off before a pause and said again, and a sentence said twice in a row (the earlier take goes). They are listed in `<reel>/false_starts.json` and labelled on the review page, each with a Cut / Kept toggle. Words people repeat on purpose ("knock knock", "never never") are left alone, and so is a deliberate parallel ("the waiter knows the table, the waiter knows the kitchen": a phrase that comes back three times, whose first pass carried on with other words, or two sentences that only share their start). Modified by By Mel Ross: **Kept is remembered.** The toggle writes `keepRepeats` (`[{text, at}]`) with the review decisions, `review_sync.py export` reads it and leaves those out of the proposed cut (still listed, `keep: true`), and `import` does not cut them even if an older cut list still has the words. Never edit `proposedCut` or delete `false_starts.json` by hand to keep a repeat. When `fillers.json` exists, a word the filler pass heard twice is added as a removable word too. Still read the transcript yourself: the finder only sees what Whisper wrote down.

Never cut without their yes. Never cut a word you can't cut cleanly; leave it in and say so.

## edl.json

The kept spans of the source, in play order (reordering is fine, e.g. CTA last):

```json
{ "source": "raw.mov", "audio": "voice.wav", "keep": [[0.55, 9.40], [13.0, 38.2], [9.40, 13.0]] }
```

Snap every edge into the quiet gap between words: check the 20 ms loudness dips in `voice.wav` near each Whisper time rather than trusting the word time.
