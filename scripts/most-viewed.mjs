// The most watched videos of all time, of the creators in the tracker: for the page most-viewed-gorilla-tag-videos/.
// The nightly update only reads new videos, so this goes through everything a channel ever uploaded, a part every night,
// and keeps the ones on top:
//
//   backups/most-viewed.json   { updatedAt, ready, need, done, cut, part, failed, spent, read: { channel id: day it was gone through },
//                                videos: [[video id, channel id, title, published, views, length, read at], …] }
//
// A video can't have more views than its whole channel. So only channels with at least as many views as the last video on
// the page (cut) have to be gone through, the biggest first. After AGAIN days a channel gets another turn, for older videos
// that became big only now. Every video that's kept is read again every night, and new ones that are already big come from
// v/. One that YouTube doesn't know any more leaves the list after MISSED days: a single night without it can be a mistake.
//
// Runs after scripts/update-stats.mjs (the night's numbers go first) and spends at most BUDGET units a day: it stops in the
// middle of a big channel and goes on there the next night. The page is made by the next night's update, and says which
// day its numbers are from.
//
//   YT_API_KEY=… BUDGET=600 node scripts/most-viewed.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIDEOS_LIST, NOT_LISTED, aboutTheGame, namesTheGame, aboutAnother, stillAboutIt } from './lists.mjs';
import { KEEP, BACKUPS, SHOWN, isShort } from './kept.mjs';
import { spend, refused, saveUnits } from './units.mjs';

const AGAIN = 30, MISSED = 3.5;
export const PER_KIND = 100;                          // kept of each kind. The page shows SHOWN, the others are there for when one of those is deleted
const YT = 'https://www.googleapis.com/youtube/v3', PAGE = 50, DAY = 864e5;
// Videos that don't belong on the list although their title says so (by hand, by video id)
const NOT_IT = new Set([]);

const durSec = (d) => { const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };
// The title names the game itself. Or the channel is about the game (home), and the title has something of it or the
// description names it. Hashtags alone say nothing: the game's name is a popular one under all kinds of videos.
export function isAboutIt(title, text = '', home = false) {
  const says = title.replace(/#\S+/g, ' ');
  // Gilla is a game of its own (the Gorilla Tag tracker has its channels too): a title that names both counts as Gilla, like in Top uploads
  if (/gilla/i.test(title) || (!namesTheGame(says) && /gilla/i.test(text))) return false;
  return namesTheGame(says) || (home && !aboutAnother(says) && !OTHER_VR.test(says) && (aboutTheGame(['', says]) || namesTheGame(`${title} ${text}`)));
}
// Games that the same channels play, next to the ones in lists.mjs
const OTHER_VR = /animal ?company|scary ?baboon|orion ?drift|\byeeps\b|vr ?chat|rec ?room|bonelab|blade ?(and|&|n) ?sorcery|beat ?saber|among ?us|pavlov/i;

// The ones that stay: the most watched of each kind
export function best(videos) {
  const list = [...new Map(videos.map((v) => [v.v, v])).values()].sort((a, b) => b.views - a.views || a.at - b.at);
  return [list.filter(isShort), list.filter((v) => !isShort(v))].flatMap((l) => l.slice(0, PER_KIND));
}
// Fewer views than this, and a video can't get on the page (0 as long as there's room)
export const cutOf = (videos) => Math.min(...[true, false].map((s) => best(videos).filter((v) => isShort(v) === s)[SHOWN - 1]?.views || 0));

// ask(path, again) → YouTube's answer (again: called for every time it has to ask once more, that costs as well) · creators: the nightly list · profiles: Map of channel id → v/<id>.json · budget: units a day ·
// until: when to stop (ms)
export async function update(old, { ask, creators, profiles = new Map(), now = Date.now(), budget = 600, until = Infinity, save = () => {} }) {
  const known = new Map(creators.filter((c) => c.channelId && c.totalViews > 0 && !(c.goneChecks >= 2) && !NOT_LISTED.has(c.channelId)).map((c) => [c.channelId, c]));
  const dayOf = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }), day = dayOf(now), before = (days) => dayOf(now - days * DAY);      // (YouTube's day of 10,000 units)
  const mine = (o) => Object.fromEntries(Object.entries(o || {}).filter(([id]) => known.has(id))), read = mine(old.read), failed = mine(old.failed);
  let part = old.part && known.has(old.part.c) && old.part.day > before(5) ? old.part : null, stopped = null, used = old.spent?.day === day ? old.spent.n : 0;
  let videos = (old.videos || []).map(([v, c, t, at, views, dur, at2]) => ({ v, c, t, at, views, dur, read: at2 })).filter((x) => known.has(x.c) && !NOT_IT.has(x.v));
  // too old to keep (this didn't run for a month): those channels have to be gone through again
  for (const x of videos) if (now - x.read >= KEEP) delete read[x.c];
  videos = videos.filter((x) => now - x.read < KEEP);
  const question = async (p) => { used++; return ask(p, () => { used++; }); };
  const home = new Map(), isHome = (id) => { if (!home.has(id)) { const v = profiles.get(id)?.videos || []; home.set(id, v.length > 2 && stillAboutIt(v)); } return home.get(id); };
  // Up to 50 videos: { found: the ones about the game, said: every id that YouTube said enough about }
  const details = async (ids) => {
    const found = [], said = new Set();
    for (const v of ids.length ? (await question(`videos?part=snippet,statistics,contentDetails&maxResults=${PAGE}&id=${ids.join(',')}`)).items || [] : []) {
      const views = parseInt(v.statistics?.viewCount), c = v.snippet?.channelId, dur = durSec(v.contentDetails?.duration), title = v.snippet?.title || '';
      if (!(views >= 0) || !c || !v.contentDetails?.duration) continue;
      said.add(v.id);
      if (views > 0 && dur > 0 && known.has(c) && !NOT_IT.has(v.id) && isAboutIt(title, v.snippet.description, isHome(c))) found.push({ v: v.id, c, t: title.slice(0, 120), at: Date.parse(v.snippet.publishedAt) || 0, views, dur, read: now });
    }
    // (a few can be gone, but not most of them: then something is wrong with the answer)
    if (ids.length >= 10 && said.size < ids.length / 5) throw new Error(`YouTube only gave ${said.size} of ${ids.length} videos`);
    return { found, said };
  };
  // (a channel that can't be read gets another try a few days later, after all the others)
  const triedLately = (id) => failed[id] > before(4);
  const state = () => {
    const cut = cutOf(videos), need = [...known.values()].filter((c) => c.totalViews >= cut), done = need.filter((c) => read[c.channelId]).length;
    // ready: nearly all of them were gone through. Once it is, it stays so when a few more are needed (a video was deleted, channels were added)
    const ready = cut > 0 && done >= need.length * (old.ready ? 0.6 : 0.95);
    return { updatedAt: new Date(now).toISOString(), ready, need: need.length, done, cut, part, failed, spent: { day, n: used }, read, videos: videos.map((x) => [x.v, x.c, x.t, x.at, x.views, x.dur, x.read]) };
  };
  const wait = () => used + 2 > budget || Date.now() > until;
  try {
    // 1. Everything on the list again, and new videos that could get on the page
    const cut = cutOf(videos), have = new Map(videos.map((x) => [x.v, x]));
    const fresh = [...profiles].flatMap(([id, p]) => (known.has(id) ? p?.videos || [] : [])).filter((v) => v?.[3] > cut && !have.has(v[0])).sort((a, b) => b[3] - a[3]).slice(0, 200).map((v) => v[0]);
    const again = [...have.keys(), ...fresh], now2 = new Map(have);
    for (let i = 0; i < again.length && !wait(); i += PAGE) {
      const ids = again.slice(i, i + PAGE), { found, said } = await details(ids);
      for (const id of ids) if (said.has(id) || now - (have.get(id)?.read || 0) > MISSED * DAY) now2.delete(id);
      for (const v of found) now2.set(v.v, v);
    }
    videos = best([...now2.values()]); save(state());
    // 2. The channels: the one it stopped in, then new ones (biggest first), then the ones read longest ago
    const turn = [...known.values()].sort((a, b) => (b.channelId === part?.c) - (a.channelId === part?.c) || (a.channelId in failed) - (b.channelId in failed) || (read[a.channelId] || '').localeCompare(read[b.channelId] || '') || b.totalViews - a.totalViews);
    let bad = 0;
    for (const c of turn) {
      const id = c.channelId; if (wait()) break;
      if (c.totalViews < cutOf(videos) || read[id] > before(AGAIN) || triedLately(id)) continue;
      let token = part?.c === id ? part.token : '';
      try {
        for (;;) {
          if (wait()) { part = { c: id, token, day }; break; }
          let j;
          try { j = await question(`playlistItems?part=contentDetails&maxResults=${PAGE}&playlistId=UU${id.slice(2)}${token && `&pageToken=${token}`}`); }
          catch (e) { if (!/cannot be found|not found/i.test(e.message)) throw e; j = {}; }       // (no list of uploads: no videos)
          const ids = (j.items || []).map((x) => x.contentDetails?.videoId).filter(Boolean);
          if (!ids.length && !token && c.videoCount > 0) throw new Error('no uploads in the answer');       // (YouTube does that now and then)
          videos = best([...videos, ...(await details(ids)).found]);
          token = j.nextPageToken || '';
          if (!token) { read[id] = day; delete failed[id]; part = null; bad = 0; break; }
        }
      } catch (e) {
        if (e.fatal) { part = { c: id, token, day }; throw e; }
        failed[id] = day; if (part?.c === id) part = null;
        console.log(`::warning::Most viewed videos: ${c.name} couldn't be read, another try in a few days (${e.message})`);
        if (++bad === 5) throw new Error('five channels after each other couldn\'t be read');
      }
      save(state());
    }
  } catch (e) { stopped = e; console.log(`::warning::Most viewed videos: stopped early, ${e.message}`); }      // (what was found before that stays)
  return { ...state(), stopped };
}

// ── By the clock ──────────────────────────────────────────
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!VIDEOS_LIST) { console.log('This game has no list of the most viewed videos'); process.exit(0); }
  const KEY = process.env.YT_API_KEY, FILE = path.join(BACKUPS, 'most-viewed.json'), readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  if (!KEY) { console.error('YT_API_KEY is not set (add it as a GitHub secret).'); process.exit(1); }
  const ask = async (p, again) => {
    for (let attempt = 1; ; attempt++) {
      try {
        spend('most viewed');
        const r = await fetch(`${YT}/${p}&key=${KEY}`, { signal: AbortSignal.timeout(15000) }), j = await r.json();
        if (!j.error) return j;
        if (j.error.errors?.[0]?.reason === 'quotaExceeded') { refused('most viewed'); throw Object.assign(new Error('YouTube quota exceeded'), { fatal: true }); }
        throw Object.assign(new Error(j.error.message), { code: j.error.code });
      } catch (e) {
        // (never the address in a message: the key is in it. And asking again only helps when it was YouTube's own mistake)
        if (e.fatal || (e.code >= 400 && e.code < 500) || attempt === 3) throw e;
        await new Promise((r) => setTimeout(r, 1000 * attempt)); again();
      }
    }
  };
  const list = readJson(path.join(BACKUPS, 'tracker-data.json'));
  if (!list?.creators?.length) { console.error('No creators in backups/tracker-data.json'); process.exit(1); }
  const profiles = new Map(list.creators.map((c) => [c.channelId, c.channelId && readJson(path.join(BACKUPS, '..', 'v', `${c.channelId}.json`))]));
  // (into another file first: when it's stopped while writing, the last one is still there)
  const save = (s) => { fs.writeFileSync(FILE + '.new', JSON.stringify(s) + '\n'); fs.renameSync(FILE + '.new', FILE); saveUnits(BACKUPS); };
  const { stopped, ...now } = await update(readJson(FILE) || {}, { ask, creators: list.creators, profiles, budget: Number(process.env.BUDGET) || 600, until: Date.now() + 9 * 6e4, save });
  save(now);
  console.log(`Most viewed videos: ${now.videos.length} kept, ${now.done} of ${now.need} channels gone through, ${now.spent.n} units today${now.ready ? '' : ', the page comes when nearly all of them are'}`);
  if (stopped && !stopped.fatal) process.exit(1);          // (used up units are normal now and then, anything else should be seen)
}
