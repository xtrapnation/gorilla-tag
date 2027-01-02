// Tests of the newer lists. No internet, no keys, nothing is written outside a temporary folder:
//
//   node --test scripts/tests/new-lists.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { update, best, cutOf, isAboutIt, PER_KIND } from '../most-viewed.mjs';
import { readKept, SHOWN } from '../kept.mjs';
import * as L from '../lists.mjs';
import { creatorPage, pageNames, rankCreators } from '../creator-page.mjs';
import { newPages, portuguesePage } from '../new-lists.mjs';

const DAY = 864e5, NOW = Date.parse('2027-01-02T08:00:00Z'), GAME = 'Gorilla Tag';
const id = (n) => 'UC' + String(n).padStart(22, '0'), vid = (c, n) => `v${String(c).padStart(4, '0')}${String(n).padStart(6, '0')}`;
const creator = (n, more = {}) => ({ id: n, channelId: id(n), name: `Creator ${n}`, url: `https://www.youtube.com/@creator${n}`, subscribers: 1e6 - n * 1000, totalViews: 1e8, videoCount: 10, type: n % 2 ? 'shorts' : 'regular', language: 'English', uploading: 'yes', lastUploadAt: NOW - DAY, fetchedAt: NOW, ...more });

// A small YouTube: channels with videos. It counts the questions, and can stop answering
function youtube(channels, { stopAfter = Infinity } = {}) {
  let n = 0; const all = new Map(channels.flatMap(([c, videos]) => videos.map((v) => [v.id, { ...v, c }])));
  const ask = async (p) => {
    if (++n > stopAfter) throw Object.assign(new Error('YouTube quota exceeded'), { fatal: true });
    const q = new URL('https://x/' + p).searchParams;
    if (p.startsWith('playlistItems')) {
      const list = channels.find(([c]) => c.slice(2) === q.get('playlistId').slice(2))?.[1]; if (!list) throw new Error('The playlist cannot be found.');
      const at = Number(q.get('pageToken') || 0);
      return { items: list.slice(at, at + 50).map((v) => ({ contentDetails: { videoId: v.id } })), ...(at + 50 < list.length && { nextPageToken: String(at + 50) }) };
    }
    return { items: q.get('id').split(',').filter((x) => all.has(x)).map((x) => { const v = all.get(x); return { id: x, snippet: { channelId: v.c, title: v.title, description: v.text || '', publishedAt: '2020-01-01T00:00:00Z' }, statistics: { viewCount: String(v.views) }, contentDetails: { duration: v.short ? 'PT30S' : 'PT10M5S' } }; }) };
  };
  return { ask, used: () => n, all };
}
const world = (channels, each) => Array.from({ length: channels }, (_, c) => [id(c), Array.from({ length: each }, (_, k) => ({ id: vid(c, k), title: `${GAME} video ${k}`, views: 1 + ((c * 7919 + k * 104729) % 1000003), short: k % 2 === 1 }))]);

const sized = (w) => w.map(([, v], c) => creator(c, { totalViews: v.reduce((a, x) => a + x.views, 0), videoCount: v.length }));
const top = (w, short, gone = new Set()) => w.flatMap(([, v]) => v).filter((v) => v.short === short && !gone.has(v.id)).sort((a, b) => b.views - a.views).slice(0, SHOWN).map((v) => v.views);
const got = (state, short) => state.videos.filter((v) => (v[5] <= 180) === short).map((v) => v[4]).sort((a, b) => b - a).slice(0, SHOWN);
async function untilReady(w, yt, budget, state = {}, from = 0) {
  const creators = sized(w); let night = from;
  do { const before = yt.used(); state = await update(state, { ask: yt.ask, creators, now: NOW + night * DAY, budget }); assert.ok(yt.used() - before <= budget, `night ${night}: ${yt.used() - before} units`); } while (++night < from + 60 && state.done < state.need);
  return { state, night };
}
test('most viewed: a part every night, never over the budget, and it ends with exactly the most watched videos', async () => {
  const w = world(30, 260), yt = youtube(w), { state, night } = await untilReady(w, yt, 11);      // (one channel costs 12: it has to go on the next night)
  assert.ok(night > 2); assert.equal(state.ready, true); assert.deepEqual(got(state, true), top(w, true)); assert.deepEqual(got(state, false), top(w, false));
});
test('most viewed: one deleted video leaves after a few days, and the page stays right and online', async () => {
  const w = world(30, 260), yt = youtube(w), creators = sized(w); let { state, night } = await untilReady(w, yt, 100);
  const first = state.videos.find((v) => v[5] > 180)[0]; yt.all.delete(first);
  for (let k = 0; k < 6; k++) { state = await update(state, { ask: yt.ask, creators, now: NOW + (night + k) * DAY, budget: 100 }); assert.equal(state.ready, true); assert.equal(state.videos.some((v) => v[0] === first), k < 3, `night ${k}`); }
  assert.deepEqual(got(state, false), top(w, false, new Set([first])));
});
test('most viewed: new views are taken over, and nothing older than 29 days stays', async () => {
  const w = world(2, 6), yt = youtube(w), creators = sized(w), down = async () => { throw Object.assign(new Error('down'), { fatal: true }); };
  const one = await update({}, { ask: yt.ask, creators, now: NOW }); assert.equal(one.videos.length, 12); assert.equal(one.ready, false);      // (12 videos aren't a top 50)
  yt.all.get(w[1][1][1].id).views = 5e6; const two = await update(one, { ask: yt.ask, creators, now: NOW + DAY }); assert.equal(two.videos.find((v) => v[0] === w[1][1][1].id)[4], 5e6);
  assert.equal((await update(two, { ask: down, creators, now: NOW + 20 * DAY })).videos.length, 12); assert.equal((await update(two, { ask: down, creators, now: NOW + 31 * DAY })).videos.length, 0);
});
test('most viewed: an empty answer from YouTube changes nothing', async () => {
  const w = world(30, 120), yt = youtube(w), { state, night } = await untilReady(w, yt, 200);
  const after = await update(state, { ask: async () => ({ items: [] }), creators: sized(w), now: NOW + night * DAY }); assert.deepEqual(after.videos, state.videos); assert.equal(after.ready, true); assert.ok(after.stopped);
});
test('most viewed: after five weeks without a run it starts again instead of showing a wrong list', async () => {
  const w = world(30, 260), yt = youtube(w), { state, night } = await untilReady(w, yt, 400); assert.equal(state.ready, true);
  const late = await update(state, { ask: yt.ask, creators: sized(w), now: NOW + (night + 36) * DAY, budget: 40 }); assert.equal(late.ready, false);
  const again = await untilReady(w, yt, 400, late, night + 37); assert.equal(again.state.ready, true); assert.deepEqual(got(again.state, true), top(w, true));
});
test('most viewed: an empty list of uploads is not "gone through", and asking twice costs twice', async () => {
  const w = world(3, 60), yt = youtube(w), creators = sized(w), state = await update({}, { ask: (p) => (p.startsWith('playlistItems') && p.includes(`UU${id(1).slice(2)}`) ? { items: [] } : yt.ask(p)), creators, now: NOW });
  assert.ok(!(id(1) in state.read)); assert.ok(id(1) in state.failed); assert.equal(state.done, 2);
  let n = 0; const twice = await update({}, { ask: (p, again) => { n += 2; again(); return yt.ask(p); }, creators, now: NOW, budget: 9 }); assert.equal(twice.spent.n, n); assert.ok(n <= 10);
});
test('most viewed: a channel that always fails holds nothing up', async () => {
  const w = world(20, 120), yt = youtube(w), creators = sized(w), bad = [...creators].sort((a, b) => b.totalViews - a.totalViews)[3].channelId;
  const ask = (p) => (p.includes(`UU${bad.slice(2)}`) ? Promise.reject(new Error('not accessible')) : yt.ask(p));
  const state = await update({}, { ask, creators, now: NOW, budget: 5000 }); assert.equal(state.done, 19); assert.equal(state.need, 20); assert.equal(state.ready, true); assert.equal(state.stopped, null);
  const all = await update({}, { ask: () => Promise.reject(new Error('broken')), creators, now: NOW }); assert.ok(all.stopped); assert.equal(Object.keys(all.failed).length, 5);      // but when everything fails it stops
});
test('most viewed: when the units run out it goes on in the same place, and a second run that day has nothing left', async () => {
  const w = world(5, 260), creators = sized(w), yt = youtube(w, { stopAfter: 9 }), one = await update({}, { ask: yt.ask, creators, now: NOW });
  assert.ok(one.stopped.fatal); assert.ok(one.part.token); const yt2 = youtube(w), two = await update(one, { ask: yt2.ask, creators, now: NOW + DAY, budget: 5000 }); assert.equal(two.done, two.need); assert.deepEqual(got(two, true), top(w, true));
  const yt3 = youtube(w), half = await update({}, { ask: yt3.ask, creators, now: NOW, budget: 20 }); await update(half, { ask: yt3.ask, creators, now: NOW, budget: 20 }); assert.ok(yt3.used() <= 20);
});
test('most viewed: a channel with too few views is never asked about, one that left the tracker is forgotten', async () => {
  const w = world(3, 250), yt = youtube(w), creators = [creator(0), creator(1), creator(2, { totalViews: 3 })], state = await update({}, { ask: yt.ask, creators, now: NOW, budget: 5000 });
  assert.ok(!(id(2) in state.read)); assert.equal(state.done, 2); assert.equal(state.need, 2);
  const after = await update(state, { ask: yt.ask, creators: creators.slice(1), now: NOW + DAY }); assert.ok(!after.videos.some((v) => v[1] === id(0))); assert.ok(!(id(0) in after.read));
});
test('most viewed: when every channel had its turn, a night only reads the list again', async () => {
  const w = world(10, 120), yt = youtube(w), creators = sized(w), one = await update({}, { ask: yt.ask, creators, now: NOW, budget: 5000 }), before = yt.used();
  const two = await update(one, { ask: yt.ask, creators, now: NOW + DAY, budget: 5000 }); assert.equal(two.done, two.need); assert.ok(yt.used() - before <= Math.ceil(2 * PER_KIND / 50));
  const later = yt.used(); await update(two, { ask: yt.ask, creators, now: NOW + 31 * DAY, budget: 5000 }); assert.ok(yt.used() - later > 8);
});
test('most viewed: only videos about the game', () => {
  const tag = `#${GAME.replace(/\s/g, '').toLowerCase()}`;
  assert.ok(isAboutIt(`I beat ${GAME}`)); assert.ok(isAboutIt('He did it', `I play ${GAME} every day`, true)); assert.ok(isAboutIt(`He did it ${tag}`, '', true));
  for (const [title, text, home] of [['He did it', `I play ${GAME} every day`], ['Elden Ring FINAL BOSS level 100'], [`Gilla or ${GAME}`], [`${GAME} #gilla`], [`He did it ${tag}`, 'I play Gilla', true], ['He did it', 'Subscribe!', true], ['Minecraft house', `${tag} ${GAME}`, true], [`House tour ${tag}`]]) assert.ok(!isAboutIt(title, text, home), title);
  assert.ok(isAboutIt(`I added Minecraft to ${GAME} #roblox`)); assert.ok(isAboutIt(`My base ${tag} #roblox`, '', true)); assert.ok(!isAboutIt(`Animal Company is great ${tag}`, '', true));
  assert.equal(cutOf(best([])), 0);
});
test('kept: what is too old, or not a video, never gets on a page', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kept-')), row = (v, read) => [v, id(1), 'x', NOW, 10, 20, read];
  fs.writeFileSync(path.join(dir, 'most-viewed.json'), JSON.stringify({ ready: true, need: 2, done: 1, videos: [row('aaaaaaaaaaa', NOW), row('bbbbbbbbbbb', NOW - 30 * DAY), row('"><script>', NOW)] }));
  const kept = readKept(dir, NOW); assert.deepEqual(kept.videos.map((v) => v.v), ['aaaaaaaaaaa']); assert.equal(kept.ready, true); assert.equal(kept.all, false);
  assert.deepEqual(readKept(path.join(dir, 'nothing'), NOW), { videos: [], ready: false, all: false });
});

test('came back: a gap of a year among the newest videos, and uploading again', () => {
  const v = (...days) => days.map((d) => ['x', 't', NOW - d * DAY]);
  assert.deepEqual(L.cameBack(v(5, 10, 400, 410), NOW), [NOW - 400 * DAY, NOW - 10 * DAY]);
  assert.equal(L.cameBack(v(5, 300, 600), NOW), null); assert.equal(L.cameBack(v(400, 900), NOW), null); assert.equal(L.cameBack([], NOW), null); assert.equal(L.cameBack(undefined, NOW), null);
});
test('the list of who came back: with the game, and not to say goodbye. Who moved on: only without any sign of the game', () => {
  const v = (...rows) => rows.map(([t, d]) => ['x', t, NOW - d * DAY]), old = [`Old ${GAME}`, 500];
  assert.ok(L.returned(v([`New ${GAME}`, 5], old), NOW)); assert.equal(L.returned(v(['My guitar', 5], old), NOW), null); assert.equal(L.returned(v([`My FINAL ${GAME} video`, 5], [`New ${GAME}`, 9], old), NOW), null);
  const six = [1, 2, 3, 4, 5].map((d) => ['Guitar', d]); assert.ok(L.movedAway({ movedOn: true }, v(...six))); assert.ok(!L.movedAway({ movedOn: true }, v(...six, [`hi #${GAME.replace(' ', '').toLowerCase()}`, 6]))); assert.ok(!L.movedAway({}, v(...six))); assert.ok(!L.movedAway({ movedOn: true }, v(['Guitar', 1])));
});
test('a creator page says it came back, and says nothing extra when there is nothing to say', () => {
  const c = creator(1), page = (profile, more) => creatorPage({ c, name: 'creator1', rank: 5, total: 50, profile, ...more });
  const html = page({ videos: [['aaaaaaaaaaa', 'New', NOW - 5 * DAY, 10, 20], ['bbbbbbbbbbb', 'Old', NOW - 500 * DAY, 10, 20]], history: { from: '2026-12-10', rank: Array(20).fill(9).concat(5), views: [] } }, { milestones: [[1e6, '2026-12-20']] });
  assert.match(html, /It uploaded again in December 2026, after more than a year without a new public video \(the one before that is still online/); assert.match(html, /20 days ago it was #9, now it's #5\./);
  assert.doesNotMatch(page({ videos: [] }), /uploaded again|days ago|undefined|null\b/);
  assert.match(page({ videos: [] }, { milestones: [[9e5, '2026-12-20']] }), /It reached 900K subscribers on December 20\./);
});

// Every new page that this game can have, made from invented creators
const people = Array.from({ length: 60 }, (_, n) => creator(n, { language: n % 2 ? 'Portuguese' : 'English', name: n === 3 ? '<script>alert(1)</script>' : `Creator ${n}` }));
const words = L.TOPICS?.list.map((t) => t.name) || [], profiles = new Map(people.map((c, n) => [c.channelId, { videos: [['aaaaaaaaaaa', `${words.length ? words[n % words.length] + (n % 5 ? '' : ` ${words.join(' ')}`) : 'x'} <b>&`, NOW - DAY, 5, 20]] }]));
const videos = Array.from({ length: 120 }, (_, n) => ({ v: 'a'.repeat(8) + String(n).padStart(3, '0'), c: id(n % 20), t: `Video <${n}>`, at: NOW - n * 30 * DAY, views: 1e8 - n, dur: n % 2 ? 30 : 600, read: NOW }));
function context(kept) { const ranked = rankCreators(people), names = pageNames(ranked); return { ranked, names, profiles, kept, lists: L.available(ranked, profiles, kept) }; }
test('the pages: complete, safe and only with real links', () => {
  const ctx = context({ videos, ready: true, all: true }), made = new Map(newPages(ctx)); assert.ok(made.has(L.VIDEOS_LIST));
  for (const where of [L.VIDEOS_LIST, L.NOW_LIST, L.PORTUGUESE_LIST].filter(Boolean)) assert.ok(made.has(where), where);
  if (!made.has(L.PORTUGUESE_LIST)) made.set('pt/x/', portuguesePage(ctx, people.filter(L.isPortuguese)));
  for (const [where, html] of made) {
    assert.doesNotMatch(html, /undefined|NaN|\[object|Invalid Date|<script>alert|Video <\d/, where);
    assert.equal((html.match(/<h1/g) || []).length, 1); assert.match(html, /<title>.{20,75}<\/title>/); JSON.parse(/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
    const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])); for (const [, a] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(a), `${where}: #${a}`);
    for (const [, a] of html.matchAll(/href="(?:\.\.\/)+c\/([^"]+)"/g)) assert.ok([...ctx.names.values()].includes(a), `${where}: ${a}`);
  }
});
test('the pages: no list of videos before nearly all channels were gone through', () => {
  const few = { videos, ready: false, all: false }, made = new Map(newPages(context(few)));
  assert.ok(!made.has(L.VIDEOS_LIST));
  assert.ok(!L.available(rankCreators(people), profiles, { videos: [], ready: false, all: false }).has(L.VIDEOS_LIST));
});
test('most viewed: when every channel had its turn, a night only reads the list again', async () => {
  const w = world(4, 60), yt = youtube(w), creators = w.map((_, c) => creator(c, { videoCount: 60 }));
  const one = await update({}, { ask: yt.ask, creators, now: NOW }), before = yt.used();
  const two = await update(one, { ask: yt.ask, creators, now: NOW + DAY }); assert.equal(two.done, two.need); assert.ok(yt.used() - before <= Math.ceil(2 * PER_KIND / 50));
  const later = yt.used(); await update(two, { ask: yt.ask, creators, now: NOW + 31 * DAY }); assert.ok(yt.used() - later > 8);      // a month later they're gone through again
});
