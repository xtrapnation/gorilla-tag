// What the newer lists are made from, next to the creators and their profiles (v/):
//
//   backups/most-viewed.json     the most watched videos of all time (scripts/most-viewed.mjs)
//
// Nothing that YouTube gave us longer than 29 days ago comes out of here, also when a file wasn't made for a while
// (YouTube's Developer Policies: read it again within 30 days, or delete it). This file only imports Node's own things, so lists.mjs can use it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const KEEP = 29 * 864e5;
export const SHOWN = 50;                              // videos of each kind on the page
export const isShort = (v) => v.dur <= 180;           // YouTube doesn't say which ones are Shorts: 3 minutes or less
export const BACKUPS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'backups');
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { return {}; } };

// { videos: [{ v, c, t, at, views, dur, read }], most watched first · ready: (nearly) all channels that could have one of them
//   were gone through · all: really all of them }
export function readKept(dir = BACKUPS, now = Date.now()) {
  const seen = readJson(path.join(dir, 'most-viewed.json'));
  const videos = (Array.isArray(seen.videos) ? seen.videos : []).map(([v, c, t, at, views, dur, read]) => ({ v, c, t, at, views, dur, read }))
    .filter((x) => /^[\w-]{11}$/.test(x.v) && x.views > 0 && now - x.read < KEEP).sort((a, b) => b.views - a.views);
  return { videos, ready: !!seen.ready, all: seen.need > 0 && seen.done >= seen.need };
}
