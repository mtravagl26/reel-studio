#!/usr/bin/env bash
# Build the reel from edit.json and render it. Logs how long each part took to <reel>/timings.log.
# Usage: render.sh <reel-folder> [--capcut] [--final] [--force]
# Gentle by default: 2 Chrome workers at low priority, 1080p preview. --final renders at the brand resolution (1080p by default).
set -euo pipefail
REEL="$(cd "$1" && pwd)"; shift
FINAL=0; FORCE=0; ARGS=(); for a in "$@"; do case "$a" in --final) FINAL=1;; --force) FORCE=1;; *) ARGS+=("$a");; esac; done
WORKERS="${REEL_WORKERS:-2}"                     # each worker is a Chrome; 2 keeps a 16 GB Mac usable
S="$(cd "$(dirname "$0")" && pwd)"
# Modified by By Mel Ross: the final mix is mix_audio.py (three levels, music ducking, -16 LUFS, true-peak check); telemetry off unless you opt in, and REEL_NO_NICE=1 (render-nonice.sh) skips "nice",
# because HyperFrames fails with "uv_os_setpriority EACCES" under nice when started from a background runner.
export HYPERFRAMES_NO_TELEMETRY="${HYPERFRAMES_NO_TELEMETRY:-1}" DO_NOT_TRACK="${DO_NOT_TRACK:-1}"
NICE=(nice -n 15); [ -n "${REEL_NO_NICE:-}" ] && NICE=()
BRAND="${REELS_HOME:-$HOME/reels}/brand.json"
RES="$(python3 -c "import json;r=json.load(open('$BRAND')).get('resolution',[1080,1920]);print('portrait-4k' if r[0]>=2160 else 'portrait')")"
[ "$FINAL" = 1 ] || RES=portrait                 # previews at 1080p: a quarter of the pixels of 4K
stamp() { echo "$(date +%s) $1" >> "$REEL/timings.log"; }

# Modified by By Mel Ross: render once. (1) timings.log was never cleared, so timings.py listed every earlier run's build and render as if
# they belonged to this one ("render 2m25s" three times, and a total of all of them); it now starts empty on each render, and the
# lines of earlier renders go to timings.history.log. (2) --final at the resolution the approved draft already has used to render the
# same video again; if final.mp4 was rendered here at this resolution and nothing it is built from changed since (edit.json, edl.json,
# master.mp4, brand.json, the music file, popups/), --final says so and stops. --force renders anyway.
DONE="$REEL/.rendered"                           # what the last finished render was: "<resolution>|<options>"
MUSIC="$(python3 -c "import json,os;m=json.load(open('$BRAND')).get('music') or '';print(os.path.expanduser(m) if m and m!='none' else '')" 2>/dev/null || true)"
if [ "$FINAL" = 1 ] && [ "$FORCE" = 0 ] && [ -s "$REEL/final.mp4" ] && [ "$(cat "$DONE" 2>/dev/null)" = "$RES|${ARGS[*]-}" ] \
   && [ -z "$(find "$REEL/edit.json" "$REEL/edl.json" "$REEL/master.mp4" "$BRAND" ${MUSIC:+"$MUSIC"} "$REEL/popups" -newer "$REEL/final.mp4" -print -quit 2>/dev/null)" ]; then
  echo "final.mp4 was already rendered from this edit at $RES ($(date -r "$REEL/final.mp4" '+%H:%M on %d %b')) and nothing it is built from has changed, so it was not rendered again. Add --force to render anyway."
  exit 0
fi
[ -s "$REEL/timings.log" ] && cat "$REEL/timings.log" >> "$REEL/timings.history.log"
: > "$REEL/timings.log"; rm -f "$DONE"

# a preview cut leaves a 1080p master.mp4; re-cut it at the brand resolution so the final isn't an upscale
if [ "$FINAL" = 1 ]; then
  WANT="$(python3 -c "import json;print(json.load(open('$BRAND')).get('resolution',[1080,1920])[1])")"
  HAVE="$(ffprobe -v error -select_streams v:0 -show_entries stream=height -of csv=p=0 "$REEL/master.mp4" | head -n1 | tr -d ",")"
  if [ "$HAVE" -lt "$WANT" ]; then echo "master.mp4 is ${HAVE}p, re-cutting at ${WANT}p for the final"; env -u REEL_PREVIEW python3 "$S/cut.py" "$REEL"; fi
fi

[ -s "$S/../engine/gsap.min.js" ] || bash "$S/setup_engine.sh"
stamp "build:start"; python3 "$S/build_reel.py" "$REEL" ${ARGS[@]+"${ARGS[@]}"}; stamp "build:end"
stamp "render:start"
${NICE[@]+"${NICE[@]}"} npx -y hyperframes@0.8.145 render "$REEL/proj" --workers "$WORKERS" -o "$REEL/final.mp4" --resolution "$RES" --quality delivery --quiet
stamp "render:end"
# Final mix (Modified by By Mel Ross): mix_audio.py puts the voice, the music bed (brand.json "music", it dips while they speak and
# rises in the gaps) and the sound effects (sfx_events.json) at three levels, then brings the result to -16 LUFS with a true
# peak under -2 dBTP and checks it (mix_report.json). The video is copied, not re-encoded.
python3 "$S/mix_audio.py" "$REEL" --video final.mp4 --out final_ln.mp4
mv "$REEL/final_ln.mp4" "$REEL/final.mp4"
echo "$RES|${ARGS[*]-}" > "$DONE"
python3 "$S/timings.py" "$REEL"
