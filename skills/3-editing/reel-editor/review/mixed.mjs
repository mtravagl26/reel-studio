// Added by By Mel Ross. What the last build actually mixed in, read from the reel's own files: mix_report.json ("effects": how many sound
// effects mix_audio.py put in) and sfx_events.json (the list build_reel.py wrote for it, the automatic sounds and the ones picked on the
// pages together). The receipt says this instead of counting edit.json, which leaves out sounds that live on a graphic (a swapped
// sound) and the automatic ones. stale: edit.json was saved after that mix, so a later edit may have changed the count.
import fs from "node:fs";
import path from "node:path";

const stat = (f) => { try { return fs.statSync(f); } catch { return null; } };
const readJSON = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

/** @returns {{effects:number, stale:boolean, source:string} | null}  null when the reel has not been mixed yet */
export function readMixed(reel) {
  const rep = path.join(reel, "mix_report.json"), ev = path.join(reel, "sfx_events.json");
  const r = readJSON(rep), e = readJSON(ev);
  let effects = null, source = "";
  if (r && Number.isFinite(r.effects)) { effects = r.effects; source = "mix_report.json"; }
  else if (Array.isArray(e)) { effects = e.length; source = "sfx_events.json"; }
  if (effects == null) return null;
  const at = (stat(r ? rep : ev) || {}).mtimeMs || 0, edited = (stat(path.join(reel, "edit.json")) || {}).mtimeMs || 0;
  return { effects, stale: edited > at + 1000, source };
}
