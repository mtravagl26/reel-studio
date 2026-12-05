#!/usr/bin/env python3
"""Added by By Mel Ross: graphics and captions that land on the word that is spoken.

Four parts, all plain functions so build_reel.py, review_sync.py, touchups.py and qa.py share them:

1. find_anchor(words, anchor, after): the word a proposal card is tied to. `after` is only a hint (the time Claude read the
   word at), so it snaps to the nearest start of that word instead of demanding a start at or past `after`. A near
   spelling ("tables" for "table") is taken too. Only a word that is not there at all returns None, and the caller says so.
2. resolve_cards(edit): a card with "on_word" ("on_word": "table", optional "occurrence": 2, optional "lead": 0.08 seconds
   before the word) is put on that word's caption time, less "caption_lead", so it shows when the word is HEARD. The
   card keeps its length. Written as a word, not seconds, it survives a re-import and a different cut.
3. sweep(reel): checks every caption word and every card tied to a word against the sound in master.mp4 and writes a
   plain list of what is early or late, with the fix.
4. notes: lines for cards that could not be placed, kept in <reel>/editor/card-notes.json so the build prints them
   (the Edit page lists build lines starting "warning:" as build notes).

Usage: python3 card_timing.py check <reel> [--fix]    the sweep; --fix adds on_word and the caption lead it works out
       python3 card_timing.py resolve <reel>          writes the on_word times into edit.json
"""

import difflib, json, re, shutil, sys
from pathlib import Path

norm = lambda s: re.sub(r"[^a-z0-9']", "", str(s).lower()).replace("'", "")
MAX_LEAD = 0.8  # seconds: caption_lead used to stop at 0.5, which words that run 0.6 s late could not use
WORD_LEAD = 0.08  # a graphic arrives this long before its word by default
SNAP = 0.5  # an anchor time this far before a word's start still means that word
# how far a card may sit from its word before the sweep calls it early or late (seconds, as heard in the voice)
LATE_OK, EARLY_OK = 0.10, 0.20
CAP_LATE_OK, CAP_EARLY_OK = 0.10, 0.20


def numf(v, d=0.0):
    try:
        return float(v)
    except (TypeError, ValueError):
        return d


def caption_lead(edit, brand=None):
    """The caption lead in seconds as the build applies it: edit.json wins over brand.json, 0 to MAX_LEAD."""
    raw = edit["caption_lead"] if "caption_lead" in edit else (brand or {}).get("caption_lead")
    return min(MAX_LEAD, max(0.0, numf(raw, 0.0)))


def _stem(n):
    return re.sub(r"(ing|ed|es|s)$", "", n) if len(n) > 3 else n


def find_anchor(words, anchor, after=None):
    """Which of `words` ([{"text","s",..}]) a card's `anchor` word means. `after` (seconds, in the same clock) says which
    time the card was written for. Returns {"i", "how", "note"} or None when the word is not in the transcript.
    how: "exact" (the word, at or just before `after`), "snapped" (the word, but its start is not where `after` said),
    "similar" (a near spelling). The word at or after `after` (less SNAP) is preferred; the nearest one wins."""
    want = norm(anchor)
    if not want:
        return None
    t0 = None if after is None else numf(after, None)
    exact = [i for i, w in enumerate(words) if norm(w["text"]) == want]
    if exact:
        if t0 is None:
            return {"i": exact[0], "how": "exact", "note": None}
        later = [i for i in exact if words[i]["s"] >= t0 - SNAP]
        pool = later or exact
        i = min(pool, key=lambda k: abs(words[k]["s"] - t0))
        d = words[i]["s"] - t0
        if not later:
            return {
                "i": i,
                "how": "snapped",
                "note": f'no "{anchor}" at or after {t0:.2f} s, so the one at {words[i]["s"]:.2f} s',
            }
        if d < 0 and abs(d) > 0.02:
            return {"i": i, "how": "snapped", "note": f'"{anchor}" starts at {words[i]["s"]:.2f} s, not {t0:.2f} s'}
        return {"i": i, "how": "exact", "note": None}
    near = [
        i
        for i, w in enumerate(words)
        if norm(w["text"])
        and (
            _stem(norm(w["text"])) == _stem(want)
            or difflib.SequenceMatcher(None, norm(w["text"]), want).ratio() >= 0.8
        )
        and (t0 is None or abs(w["s"] - t0) <= 2.5)
    ]
    if near:
        i = min(near, key=lambda k: abs(words[k]["s"] - t0) if t0 is not None else k)
        return {"i": i, "how": "similar", "note": f'no exact "{anchor}"; used "{words[i]["text"]}" at {words[i]["s"]:.2f} s'}
    return None


def _name(c):
    what = c.get("text") or c.get("title") or c.get("name") or c.get("label") or ""
    if not what and isinstance(c.get("src"), (str, list)):
        what = c["src"][0] if isinstance(c["src"], list) and c["src"] else c["src"]
    what = str(what)[:30]
    return f'{c.get("type", "graphic")}' + (f' "{what}"' if what else "") + (f' ({c["id"]})' if c.get("id") else "")


def cap_words(edit):
    """[(t, text)] for every caption word in edit.json, in order (times are in the cut, before caption_lead)."""
    return sorted(
        (numf(w["t"]), str(w.get("text", "")))
        for c in edit.get("captions") or []
        if not c.get("off")
        for w in c.get("words") or []
        if w.get("t") is not None
    )


def resolve_cards(edit, brand=None):
    """Put every card with "on_word" on its word. Changes edit["cards"] in place. Returns (done, problems):
    done = [{"id","name","word","was","start"}], problems = plain sentences for the cards that could not be placed
    (they keep the time they have)."""
    words, lead = cap_words(edit), caption_lead(edit, brand)
    done, problems = [], []
    for c in edit.get("cards") or []:
        w = c.get("on_word")
        if not isinstance(w, str) or not w.strip() or c.get("off"):
            continue
        want = norm(w)
        hits = [t for t, tx in words if norm(tx) == want] or [
            t for t, tx in words if norm(tx) and (_stem(norm(tx)) == _stem(want))
        ]
        if not hits:
            problems.append(f'{_name(c)} says on_word "{w}", but that word is not in the captions, so it stays at {numf(c.get("start")):.1f} s')
            continue
        occ = int(numf(c.get("occurrence"), 0))
        if occ >= 1:
            t = hits[occ - 1] if occ <= len(hits) else hits[-1]
            if occ > len(hits):
                problems.append(f'{_name(c)} wants occurrence {occ} of "{w}", but it is said {len(hits)} time(s); used the last')
        elif c.get("start") is not None:
            # the nearest one to where the card is now (a re-import carries it as a moment in the clip)
            t = min(hits, key=lambda x: abs(x - lead - numf(c["start"])))
        else:
            t = hits[0]
        start = round(max(0.0, t - lead - max(0.0, min(2.0, numf(c.get("lead"), WORD_LEAD)))), 3)
        was = c.get("start")
        has_end = c.get("end") is not None and was is not None and numf(c["end"]) > numf(was)
        dur = numf(c["end"]) - numf(was) if has_end else None
        c["start"] = start
        if dur is not None:
            c["end"] = round(start + max(dur, 0.3), 3)
        done.append({"id": c.get("id"), "name": _name(c), "word": w, "was": was, "start": start})
    return done, problems


# ---- notes kept for the build (cards that could not be placed) -------------------------------------------------------------
def _notes_path(reel):
    return Path(reel) / "editor" / "card-notes.json"


def save_notes(reel, key, lines):
    p = _notes_path(reel)
    try:
        data = json.load(open(p))
    except (OSError, ValueError):
        data = {}
    if lines:
        data[key] = list(lines)
    else:
        data.pop(key, None)
    if data:
        p.parent.mkdir(parents=True, exist_ok=True)
        json.dump(data, open(p, "w"), indent=1)
    elif p.exists():
        p.unlink()


def load_notes(reel):
    try:
        data = json.load(open(_notes_path(reel)))
    except (OSError, ValueError):
        return []
    return [str(x) for k in sorted(data) for x in (data[k] if isinstance(data[k], list) else [])]


# ---- the sweep ---------------------------------------------------------------------------------------------------------------
def _shown(c):
    return numf(c.get("start"), 0.0)


def sweep(reel, brand=None):
    """Every caption word and every card tied to a word, against the voice in master.mp4. Returns a dict:
    lead (applied), n, raw_median (how late the transcript's word times run), residual_median (how late captions still
    show with the lead applied), suggest_lead, captions [late/early words], cards [..], unchecked [..], notes [..]."""
    reel = Path(reel)
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import word_timing as wt

    edit = json.load(open(reel / "edit.json"))
    edit["cards"] = [c for c in edit.get("cards") or [] if not c.get("off")]
    lead = caption_lead(edit, brand)
    _, problems = resolve_cards(edit, brand)
    words = cap_words(edit)
    out = {
        "lead": lead,
        "n": 0,
        "raw_median": None,
        "residual_median": None,
        "suggest_lead": None,
        "captions": [],
        "cards": [],
        "unchecked": [],
        "notes": load_notes(reel) + problems,
    }
    master = reel / "master.mp4"
    if not words or not master.exists():
        out["why"] = "no captions or no master.mp4 to listen to"
        return out
    lags = wt.lag_each(master, [t for t, _ in words])
    meas = [x for x in lags if x is not None]
    out["n"] = len(meas)
    if len(meas) >= 3:
        s = sorted(meas)
        out["raw_median"] = round(s[len(s) // 2] if len(s) % 2 else (s[len(s) // 2 - 1] + s[len(s) // 2]) / 2, 3)
        out["residual_median"] = round(out["raw_median"] - lead, 3)
        out["suggest_lead"] = round(min(MAX_LEAD, max(0.0, out["raw_median"])), 2)
    for (t, tx), lag in zip(words, lags):
        if lag is None:
            continue
        res = lag - lead
        if res > CAP_LATE_OK or res < -CAP_EARLY_OK:
            out["captions"].append({"text": tx, "t": round(t - lead, 2), "off": round(res, 2)})
    est = out["raw_median"]
    for c in edit["cards"]:
        word = c.get("on_word") or c.get("anchor_word")
        if not isinstance(word, str) or not word.strip():
            out["unchecked"].append(_name(c))
            continue
        cands = [(abs(t - lead - _shown(c)), k) for k, (t, tx) in enumerate(words) if norm(tx) == norm(word)]
        if not cands:
            cands = [(abs(t - lead - _shown(c)), k) for k, (t, tx) in enumerate(words) if _stem(norm(tx)) == _stem(norm(word))]
        if not cands:
            out["unchecked"].append(f'{_name(c)} (the word "{word}" is not in the captions)')
            continue
        k = min(cands)[1]
        t, lag = words[k][0], lags[k]
        how = "measured"
        if lag is None:
            if est is None:
                out["unchecked"].append(f'{_name(c)} (too few pauses in the voice to hear "{word}")')
                continue
            lag, how = est, "estimated"
        heard = t - lag
        err = round(_shown(c) - heard, 2)
        state = "late" if err > LATE_OK else "early" if err < -EARLY_OK else "ok"
        out["cards"].append(
            {"id": c.get("id"), "name": _name(c), "word": word, "shown": round(_shown(c), 2), "heard": round(heard, 2),
             "off": err, "state": state, "how": how, "on_word": bool(c.get("on_word"))}
        )
    return out


def say(r, reel="<reel>", summary=True):
    """The sweep as plain sentences. Returns a list of lines. summary=False leaves out the captions' own summary and fix
    (qa.py has printed them already, in the same words, so the report says one thing)."""
    L = ["TIMING SWEEP: captions and graphics against the words as they are heard (master.mp4)"]
    if r.get("why"):
        return L + ["  NOT CHECKED: " + r["why"]]
    if not summary:
        pass
    elif r["raw_median"] is None:
        L.append(f"  Captions: NOT CHECKED, only {r['n']} words start after a pause and 3 are needed")
    else:
        lead, raw, res = r["lead"], r["raw_median"], r["residual_median"]
        L.append(
            f"  Captions: the transcript's word times run {raw:+.2f} s against the voice ({r['n']} words after a pause); "
            f"caption_lead {lead:.2f} s is applied, so captions show {abs(res):.2f} s {'late' if res > 0 else 'early'}"
            if abs(res) >= 0.05
            else f"  Captions: with caption_lead {lead:.2f} s applied they show on the word (the transcript runs {raw:+.2f} s, {r['n']} words measured)"
        )
        if abs(res) >= 0.08 and r["suggest_lead"] is not None:
            L.append(f'    Fix: "caption_lead": {r["suggest_lead"]:.2f} in edit.json (or: python3 card_timing.py check {reel} --fix)')
            if raw > MAX_LEAD:
                L.append(f"    The lead stops at {MAX_LEAD} s; the rest ({raw - MAX_LEAD:.2f} s) needs a closer transcription")
    for c in r["captions"][:8]:
        L.append(f'    caption word "{c["text"]}" at {c["t"]:.1f} s is {abs(c["off"]):.2f} s {"late" if c["off"] > 0 else "early"}')
    if len(r["captions"]) > 8:
        L.append(f"    ... and {len(r['captions']) - 8} more")
    bad = [c for c in r["cards"] if c["state"] != "ok"]
    L.append(f"  Graphics: {len(r['cards'])} tied to a word, {len(r['cards']) - len(bad)} on it, {len(bad)} not")
    for c in bad:
        est = " (estimated: the word does not follow a pause)" if c["how"] == "estimated" else ""
        L.append(
            f'    {c["state"].upper()}: {c["name"]} shows at {c["shown"]:.2f} s, "{c["word"]}" is said at {c["heard"]:.2f} s: '
            f'{abs(c["off"]):.2f} s {c["state"]}{est}'
        )
        L.append(
            "      Fix: change caption_lead (this card follows it)"
            if c["on_word"]
            else f'      Fix: add "on_word": "{c["word"]}" to this card (the --fix option does it for every card)'
        )
    if r["unchecked"]:
        L.append(f"  Not tied to a word, so not checked ({len(r['unchecked'])}): " + "; ".join(r["unchecked"][:6]) + (" ..." if len(r["unchecked"]) > 6 else ""))
        L.append('    Add "on_word": "<the word>" to a card to say which word it belongs on.')
    for n in r["notes"]:
        L.append("  NOT PLACED / MOVED: " + n)
    if not bad and not r["captions"] and not r["notes"] and (r["raw_median"] is None or abs(r["residual_median"]) < 0.08):
        L.append("  Nothing early or late.")
    return L


def fix(reel, r, brand=None):
    """--fix: the caption lead the sweep worked out, and on_word on every card that is off and has a word. Backs up edit.json first."""
    reel = Path(reel)
    edit = json.load(open(reel / "edit.json"))
    (reel / "editor").mkdir(exist_ok=True)
    shutil.copyfile(reel / "edit.json", reel / "editor" / "pre-timing-fix-edit.json")
    did = []
    if r["raw_median"] is not None and abs(r["residual_median"]) >= 0.08 and r["suggest_lead"] is not None:
        edit["caption_lead"] = r["suggest_lead"]
        did.append(f'caption_lead {r["suggest_lead"]:.2f}')
    ids = {c["id"] for c in r["cards"] if c["state"] != "ok" and not c["on_word"] and c.get("id")}
    for c in edit.get("cards") or []:
        if c.get("id") in ids:
            word = next(x["word"] for x in r["cards"] if x["id"] == c["id"])
            c["on_word"] = word
            did.append(f'on_word "{word}" on {_name(c)}')
    resolve_cards(edit, brand)
    json.dump(edit, open(reel / "edit.json", "w"), indent=1)
    return did


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("check", "resolve"):
        sys.exit(__doc__)
    rd = Path(sys.argv[2]).expanduser()
    try:  # the brand's caption_lead, from the reels home (REELS_HOME, else ~/reels)
        import os

        _bp = Path(os.environ.get("REELS_HOME", "~/reels")).expanduser() / "brand.json"
        _brand = json.load(open(_bp)) if _bp.exists() else {}
    except (OSError, ValueError):
        _brand = {}
    if sys.argv[1] == "resolve":
        _e = json.load(open(rd / "edit.json"))
        _d, _p = resolve_cards(_e, _brand)
        json.dump(_e, open(rd / "edit.json", "w"), indent=1)
        for x in _d:
            print(f'on_word: {x["name"]} now starts at {x["start"]:.2f} s on "{x["word"]}"')
        for x in _p:
            print("warning:", x)
    else:
        _r = sweep(rd, _brand)
        print("\n".join(say(_r, str(rd))))
        if "--fix" in sys.argv:
            _did = fix(rd, _r, _brand)
            print("FIXED: " + ("; ".join(_did) if _did else "nothing to change") + ". Build again to see it (the old edit.json is in editor/pre-timing-fix-edit.json).")
