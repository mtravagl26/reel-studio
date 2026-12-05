#!/usr/bin/env python3
"""Answer the notes the person typed on the review page, and mark them done (Added by By Mel Ross).

The page keeps what they type in review_db/review/current.json under "notes" ({"preview": "take off half a second at the start", ...}:
one note per tab). `review_sync.py import` prints each one once as `NOTE (<tab>): ...` and nothing used to answer it. Now the answer is
written back beside the note, and the page shows it, with a Done mark, under the box they typed in.

Usage:
  python3 note_replies.py list <reel>                              every note with its state: open, answered, done
  python3 note_replies.py reply <reel> <tab> "<answer>" [--done]   say what you did, or why not; --done also marks it done
  python3 note_replies.py done <reel> <tab> ["<answer>"]           mark done (the answer is optional when one is already there)

<tab> is the word in `NOTE (<tab>)`: cuts, graphics, captions, sound, preview. Say plainly what changed ("took 0.5 s off the start: the reel
now begins on 'so', 12.3 s long") or what could not be done and why. A question ("did we speed this clip up?") gets an answer with the
fact in it ("yes: voice at 1.1x, set in brand.json"). Leave it open (no --done) when the answer needs the person's yes.

An answer belongs to the note text it was given for. If they edit the note afterwards the page says the answer is for the earlier
wording, and the note counts as open again.

The write goes the way the page's own saves go (review/review-shim.mjs putDoc): the file is read with its version tag (the same sha1 tag
the page sends as If-Match), changed, and written by renaming a temp file over it only if nobody saved in between; otherwise it reads
again and retries. The page, which polls the same file, takes the answer in with the other changes (ReelCore.merge3).
"""

import datetime, hashlib, json, os, shlex, sys
from pathlib import Path


def etag(text):  # same as etagOf() in review/review-shim.mjs
    return '"' + hashlib.sha1(text.encode()).hexdigest()[:16] + '"'


def decisions_file(reel):
    return Path(reel).expanduser() / "review_db" / "review" / "current.json"


def norm(t):
    return " ".join(str(t or "").split())


def state(d, tab):
    """("none"|"open"|"answered"|"done"|"stale", reply) for one tab. stale: the answer is for an older wording of the note."""
    note = norm((d.get("notes") or {}).get(tab))
    r = (d.get("noteReplies") or {}).get(tab)
    if not note:
        return "none", r
    if not isinstance(r, dict) or not (r.get("answer") or r.get("done")):
        return "open", r
    if norm(r.get("note")) != note:
        return "stale", r
    return ("done" if r.get("done") else "answered"), r


def update(reel, change, tries=8):
    """Read-change-write the decisions file without writing over a save made meanwhile. change(d) edits the dict, returns a message."""
    f = decisions_file(reel)
    for _ in range(tries):
        try:
            raw = f.read_text()
        except OSError:
            raise SystemExit(f"no review decisions yet ({f}): the person has not opened the review page for this reel")
        try:
            d = json.loads(raw)
        except ValueError:
            raise SystemExit(f"{f} could not be read as JSON; nothing was changed")
        if not isinstance(d, dict):
            raise SystemExit(f"{f} is not a decisions file; nothing was changed")
        msg = change(d)
        d["updatedAt"] = "note-reply-" + datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
        tmp = f.with_name(f.name + ".tmp")
        tmp.write_text(json.dumps(d))
        if etag(f.read_text()) == etag(raw):  # nobody saved while we worked
            os.replace(tmp, f)
            return msg
        tmp.unlink(missing_ok=True)
    raise SystemExit("the review decisions kept changing while writing; nothing was changed. Run it again.")


def reply(reel, tab, answer=None, done=False):
    def change(d):
        note = norm((d.get("notes") or {}).get(tab))
        if not note:
            raise SystemExit(f'there is no note under "{tab}" (notes: {", ".join(k for k, v in (d.get("notes") or {}).items() if norm(v)) or "none"})')
        r = d.setdefault("noteReplies", {})
        old = r.get(tab) if isinstance(r.get(tab), dict) and norm(r[tab].get("note")) == note else {}
        ans = norm(answer) or old.get("answer") or ""
        if done and not ans:
            ans = "Done."
        r[tab] = {"note": note, "answer": ans, "done": bool(done), "at": datetime.datetime.now().astimezone().isoformat(timespec="seconds")}
        return f'Note "{tab}": {note}\n  answer: {ans}\n  {"marked done" if done else "left open"}. The review page shows it under the note.'

    return update(reel, change)


def listing(reel):
    f = decisions_file(reel)
    try:
        d = json.loads(f.read_text())
    except (OSError, ValueError):
        return "no review decisions yet"
    out = []
    for tab, text in (d.get("notes") or {}).items():
        s, r = state(d, tab)
        if s == "none":
            continue
        tag = {"open": "OPEN", "answered": "ANSWERED, not done", "done": "DONE", "stale": "OPEN (they changed the note after the answer)"}[s]
        out.append(f"{tag}  {tab}: {norm(text)}" + (f"\n        answer: {r['answer']}" if s in ("answered", "done") else ""))
    return "\n".join(out) or "no notes"


def lines_for_import(d, reel="<reel>"):
    """What `review_sync.py import` prints about the typed notes: open ones as NOTE lines (with how to answer), finished ones as one short line."""
    out, hint = [], False
    for tab, text in (d.get("notes") or {}).items():
        s, r = state(d, tab)
        if s == "none":
            continue
        if s == "done":
            out.append(f"NOTE ({tab}) already done: {str(text).strip()}  (answer: {r.get('answer')})")
        else:
            out.append(f"NOTE ({tab}): {str(text).strip()}" + ("  [answered, not done: " + r["answer"] + "]" if s == "answered" else ""))
            hint = True
    if hint:
        out.append(
            "Answer each open NOTE on the page, so the person sees what happened to it: "
            f'python3 {shlex.quote(str(Path(__file__).resolve()))} reply {shlex.quote(str(reel))} <tab> "<what you did, or why not>" --done'
        )
    return out


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) < 2 or a[0] not in ("list", "reply", "done"):
        sys.exit(__doc__)
    cmd, reel, rest = a[0], a[1], a[2:]
    flags = {x for x in rest if x in ("--done",)}
    rest = [x for x in rest if x not in flags]
    if cmd == "list":
        print(listing(reel))
    elif cmd == "reply":
        if len(rest) < 2:
            sys.exit(__doc__)
        print(reply(reel, rest[0], rest[1], done="--done" in flags))
    else:
        if not rest:
            sys.exit(__doc__)
        print(reply(reel, rest[0], rest[1] if len(rest) > 1 else None, done=True))
