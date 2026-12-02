#!/usr/bin/env bash
# Check everything the reel editor needs and say plainly whether you can edit.
# Ends with one of: READY · READY WITH LIMITS (works, something optional is missing) · MISSING (fix before editing).
ok()   { printf '  ✅ %s\n' "$1"; }
warn() { printf '  ⚠️  %s\n     %s\n' "$1" "$2"; LIMITS=1; }
no()   { printf '  ❌ %s\n     fix: %s\n' "$1" "$2"; MISSING=1; }
MISSING=0; LIMITS=0
echo "Reel editor check"

command -v ffmpeg >/dev/null && ok "ffmpeg" || no "ffmpeg" "macOS: brew install ffmpeg"
command -v node >/dev/null && ok "Node.js $(node -v)" || no "Node.js" "install the LTS version from https://nodejs.org"
command -v python3 >/dev/null && ok "Python 3" || no "Python 3" "macOS: xcode-select --install"
[ "$(uname)" = "Darwin" ] || warn "not macOS" "macOS is the tested platform; Windows and Linux are untested"

# Modified by By Mel Ross: also accepts HYPERFRAMES_SKILLS_DIR, for a copy kept outside the auto-loaded skills folder
# (so HyperFrames' own skills don't take over requests meant for the editing skills), and reports telemetry.
# It also looks in <workspace>/.favstash-studio/hyperframes-skills (where INSTALL_FOR_AGENTS.md puts it), found from
# this script's own location or the current folder, so a new terminal window passes without any shell variable.
SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd)"
HF=0; for d in ~/.claude/skills/hyperframes ~/.agents/skills/hyperframes "${HYPERFRAMES_SKILLS_DIR:-/nonexistent}/hyperframes" \
  "$SELF_DIR/../../../../.favstash-studio/hyperframes-skills/hyperframes" "$PWD/.favstash-studio/hyperframes-skills/hyperframes"; do [ -d "$d" ] && HF=1; done   # any of these is fine
# 0.54.1: a warning, not a stop. No script here reads these skills: cutting, building and rendering work without them (the
# renderer is fetched by scripts/render.sh). They are HyperFrames' own guides, which Claude reads when it writes a custom
# motion graphic. The hint also used to name `npx skills add heygen-com/hyperframes`, which installs the newest skills
# (ahead of the renderer) into the folder the agent auto-loads; INSTALL_FOR_AGENTS.md has the matching version.
[ "$HF" = 1 ] && ok "HyperFrames guides for Claude" || warn "HyperFrames guides for Claude are not installed" "you can edit, build and render without them. Claude reads them when it writes a custom motion graphic. To add the version that matches the renderer, ask Claude to follow \"HyperFrames guides\" in INSTALL_FOR_AGENTS.md"

ENG="$(cd "$(dirname "$0")/.." && pwd)/engine"
if [ -s "$ENG/gsap.min.js" ] && [ -s "$ENG/sfx/whoosh.wav" ] && [ -s "$ENG/sfx/ding.wav" ]; then ok "reel template engine and sound-effects library"
else bash "$(dirname "$0")/setup_engine.sh" >/dev/null 2>&1 && ok "reel template engine (just set up)" || no "reel template engine" "bash scripts/setup_engine.sh"; fi

# Added by By Mel Ross: what the mix, the studio look and the layered graphics need (all optional extras degrade gracefully).
FILT="$(ffmpeg -hide_banner -filters 2>/dev/null)"
for f in amultiply alimiter hqdn3d unsharp maskedmerge alphamerge; do
  printf '%s' "$FILT" | grep -q " $f " || no "ffmpeg filter $f" "update ffmpeg (macOS: brew upgrade ffmpeg): the mix and studio look need it"
done
ffmpeg -hide_banner -encoders 2>/dev/null | grep -q libvpx-vp9 && ok "VP9 with transparency (graphics behind the speaker)" \
  || warn "ffmpeg has no libvpx-vp9" "graphics can't sit behind the speaker; everything else works. macOS: brew install ffmpeg"
if [ "$(uname)" = "Darwin" ] && command -v swiftc >/dev/null; then ok "speaker cutout (Apple Vision via the Swift compiler)"
else warn "no speaker cutout on this computer" "needs macOS with the Swift compiler (xcode-select --install). Without it layered graphics are plain overlays and the background blur is skipped"; fi
command -v deepFilter >/dev/null && ok "noise removal (DeepFilterNet)" \
  || warn "DeepFilterNet not installed" "background noise removal falls back to ffmpeg's weaker filter. Optional install (needs uv: brew install uv): uv tool install --python 3.11 deepfilternet --with torch==2.1.2 --with torchaudio==2.1.2 --with soundfile"

HOME_DIR="${REELS_HOME:-$HOME/reels}"
if [ -f "$HOME_DIR/brand.json" ]; then
  ok "brand file ($HOME_DIR)"
  # every font the brand names must exist, or captions silently fall back to a system font
  python3 - "$HOME_DIR/brand.json" <<'PY' || LIMITS=1
import json, os, sys
b = json.load(open(sys.argv[1])); bad = 0
for role, f in (b.get("fonts") or {}).items():
    p = f.get("file")
    if p and not os.path.exists(os.path.expanduser(p)):
        print(f"  ⚠️  {role} font file missing: {p}\n     captions/titles will use a fallback font until it's in place"); bad = 1
    elif p: print(f"  ✅ {role} font ({f.get('family')})")
sys.exit(bad)
PY
  if python3 -c "import json,sys;sys.exit(0 if json.load(open(sys.argv[1])).get('capcut') else 1)" "$HOME_DIR/brand.json"; then
    [ -d "${CAPCUT_SKILLS_DIR:-/nonexistent}/capcut-stdraft-builder" ] && ok "CapCut helper scripts" \
      || warn "CapCut helper scripts not found" "the MP4 still works; for CapCut see references/capcut.md step 3"
    claude mcp list 2>/dev/null | grep -q capcut_creation && ok "CapCut connector added" \
      || warn "CapCut connector not added" "the MP4 still works; for CapCut see references/capcut.md step 2"
  fi
else
  echo "  ➖ no brand file yet - the setup interview will make one"
fi
echo "  ℹ️  the review page uses Claude Code's Artifact tools when they're there, else the local page (review/serve.mjs)"
command -v google-chrome >/dev/null || [ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ] || [ -x "/Applications/Chromium.app/Contents/MacOS/Chromium" ] || [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ] \
  && ok "Chrome (for the Reel cover and screenshots)" || no "Chrome" "install Google Chrome: the Reel cover is made with it"
[ "${HYPERFRAMES_NO_TELEMETRY:-1}" = 1 ] && ok "HyperFrames telemetry off (the scripts set it unless you opt in)" || warn "HyperFrames telemetry is on" "unset HYPERFRAMES_NO_TELEMETRY to turn it back off"

FREE_GB=$(df -Pk "$HOME" | awk 'NR==2{print int($4/1048576)}')
[ "$FREE_GB" -ge 10 ] && ok "${FREE_GB} GB free disk" || no "only ${FREE_GB} GB free disk" "free up 10+ GB (35+ GB for 4K exports)"

if [ "$MISSING" = 1 ]; then echo "MISSING: fix the ❌ items, then run this again."; exit 1
elif [ "$LIMITS" = 1 ]; then echo "READY WITH LIMITS: you can edit; the ⚠️ items reduce quality or skip an optional extra."
else echo "READY"; fi
