// The first list. Runs once, by hand: Actions → "Update YouTube stats" → Run workflow → tick "Make the list from backups/import-seed.json, …".
//
// backups/import-seed.json holds every channel that turned up in the searches of December 2026 ([channel id, 1 when a YouTube
// research tool files it under Gorilla Tag]). Each one is looked at with YouTube's own data, by the rules the
// weekly search uses (checkChannel in scripts/discover.mjs), and the ones that fit become the list in Firestore,
// with Shorts or longform, language and upload status filled in.
//
// It can be done in parts: with LIMIT=100 it stops at the 100 biggest that fit, and the next run goes on with the channels
// that weren't looked at yet (import-report.json says which were). Channels are only ever added: what's on the list by
// then, and what the owner changed, removed or dismissed in the meantime, stays the way it is.
//
// The last 50 videos say what a channel makes now. For the bigger ones that isn't enough: some only play Gilla this month
// and got big with something else, others got big with Gorilla Tag and moved on. There the last 200 videos decide.
//
//   backups/import-report.json   who's in, who isn't, and the numbers behind it
//   backups/candidates.json      the close calls among the bigger channels, for the owner's Review window
//
// Env: LIMIT (optional), FIREBASE_SERVICE_ACCOUNT, YT_API_KEY · DRY_RUN=1 writes the report, but nothing to Firestore. About 5,000 quota units.
import fs from 'node:fs';
import { checkChannel, looksGD, getAccessToken, yt, units, packAvatar } from './discover.mjs';
import { saveUnits } from './units.mjs';

const DRY_RUN = process.env.DRY_RUN === '1', MIN_SUBS = 1000, BIG = 10000, LEAST = 50, REPORT = 'backups/import-report.json', REVIEW = 'backups/candidates.json';
const DOC = `https://firestore.googleapis.com/v1/projects/${process.env.FS_PROJECT || 'gd-yt-tracker'}/databases/(default)/documents/${process.env.FS_DOC || 'games/gorilla-tag'}`;
const toFs = (x) => (x == null ? { nullValue: null } : Number.isInteger(x) ? { integerValue: String(x) } : { stringValue: String(x) });
const read = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data) + '\n');

// Is the game what it makes now? A channel that's filed under the game elsewhere doesn't have to say so in every title
const now50 = (r, filed) => looksGD(r) || (r.videos >= 3 && filed && (r.gdUploads >= 0.5 || r.gdViews >= 0.5));

// The list as it is now: raw entries, so nothing about them changes when they're written back
async function readList(auth) {
  const res = await fetch(DOC, { headers: auth });
  if (res.status === 404 || (DRY_RUN && !res.ok)) return null;
  if (!res.ok) throw new Error(`Firestore didn't answer as expected: HTTP ${res.status}`);
  const doc = await res.json(), list = doc.fields?.creators?.arrayValue?.values || [], of = (e, k) => { const v = e.mapValue?.fields?.[k]; return v?.stringValue ?? v?.integerValue ?? ''; };
  return { version: doc.updateTime, list, lastId: Math.max(0, ...list.map((e) => Number(of(e, 'id')) || 0)), ids: new Set(list.map((e) => of(e, 'channelId')).filter(Boolean)), urls: new Set(list.map((e) => of(e, 'url').toLowerCase()).filter(Boolean)),
    dismissed: new Set((doc.fields?.reviewDismissed?.arrayValue?.values || []).map((v) => v.stringValue)) };
}

async function main() {
  const LIMIT = process.env.LIMIT ? Number(process.env.LIMIT) : Infinity;
  if (!(LIMIT > 0)) throw new Error(`"${process.env.LIMIT}" isn't a number of channels`);
  const sa = process.env.FIREBASE_SERVICE_ACCOUNT ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT) : null;
  if (!sa && !DRY_RUN) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set');
  const auth = sa ? { Authorization: 'Bearer ' + (await getAccessToken(sa)) } : {};
  // before anything is spent on YouTube: is there a list already, and was it the first part of this one?
  const had = await readList(auth), before = read(REPORT);
  if (had && !before) throw new Error('there is a list in Firestore already, so nothing was changed');
  if (!had && before?.saved) throw new Error("the first part was saved, but Firestore has no list now. Nothing was changed, check the database");
  const judged = new Set((had && before?.rows || []).map((r) => r[0])), skip = (id) => judged.has(id) || !!had && (had.ids.has(id) || had.dismissed.has(id));

  const now = Date.now(), at = new Date(now).toISOString(), seed = new Map(read('backups/import-seed.json').map(([id, filed]) => [id, !!filed]).filter(([id]) => !skip(id)));
  // (the nightly update runs this for as long as the report says that channels are left)
  const nothingLeft = () => { if (before && !DRY_RUN) write(REPORT, { ...before, left: 0 }); console.log('Every channel that is big enough was looked at already, so nothing was changed'); };
  if (!seed.size) return nothingLeft();
  const ids = [...seed.keys()], found = [];
  for (let i = 0; i < ids.length; i += 50) found.push(...((await yt(`channels?part=snippet,statistics&id=${ids.slice(i, i + 50).join(',')}&maxResults=50`)).items || []));
  const big = found.filter((it) => !it.statistics?.hiddenSubscriberCount && Number(it.statistics?.subscriberCount) >= MIN_SUBS)
    .sort((a, b) => b.statistics.subscriberCount - a.statistics.subscriberCount || (a.id < b.id ? -1 : 1));
  console.log(`${ids.length} channels to look at, ${found.length} exist, ${big.length} have ${MIN_SUBS}+ subscribers`);
  if (!big.length && had) return nothingLeft();
  if (!big.length) throw new Error('no channel is big enough, so nothing was changed');

  // from the biggest down, until enough of them fit
  const results = new Array(big.length); let next = 0, failed = 0, end = big.length;
  const fitsNow = (r) => !!r && (r.longer ? r.gdViews >= 0.5 || (r.gdUploads >= 0.6 && r.gdViews >= 0.4) : r.fits);
  const enough = () => { let n = 0; for (let i = 0; i < next; i++) { if (results[i] === undefined) return; if (fitsNow(results[i]) && ++n === LIMIT) { end = i + 1; return; } } };
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < end) {
      const i = next++, it = big[i];
      const ch = { id: it.id, title: it.snippet?.title || '', handle: it.snippet?.customUrl || '', description: it.snippet?.description || '' };
      try {
        const r = await checkChannel(ch, now), fits = now50(r, seed.get(it.id));
        const unsure = Number(it.statistics.subscriberCount) >= BIG && r.videos >= 3 && (fits ? !seed.get(it.id) : seed.get(it.id) || r.nameGD || r.gdUploads >= 0.1);
        results[i] = unsure ? { ...(await checkChannel(ch, now, 4)), longer: true } : { ...r, fits };
      } catch (e) { if (e.fatal) throw e; results[i] = null; }
      enough();
    }
  }));

  // (a language that only has a three-letter code is a joke setting so far: Klingon, sign language)
  const creators = [], review = [], report = [];
  big.slice(0, end).forEach((it, i) => {
    const r = results[i], subs = Number(it.statistics.subscriberCount), name = it.snippet?.title || '';
    const views = Math.round((r?.gdViews || 0) * 100), uploads = Math.round((r?.gdUploads || 0) * 100);
    const fits = fitsNow(r); if (!r) failed++;
    const close = !fits && !!r?.longer && r.gdViews >= 0.35;
    const handle = it.snippet?.customUrl ? '@' + it.snippet.customUrl.replace(/^@/, '') : '', url = `https://www.youtube.com/${handle || 'channel/' + it.id}`;
    report.push([it.id, name, subs, fits ? 'in' : !r ? 'not checked' : close ? 'review' : 'out', r?.longer ? 200 : 50, views, uploads, r?.videos || 0, r?.uploading || '', r?.nonGd?.[0] || '']);
    if (fits && !had?.urls.has(url.toLowerCase())) {
      // stopped making the game but still uploading something: the nightly update would call that active again
      const moved = r.uploading === 'no' && r.last && now - r.last < 365 * 864e5;
      creators.push({ id: (had?.lastId || 0) + creators.length + 1, name, url, type: r.type, uploading: r.uploading, uploadingMode: moved ? 'manual' : 'auto', language: /^[a-z]{3}$/.test(r.language) ? 'English' : r.language, channelId: it.id });
    } else if (close && !fits) review.push({ channelId: it.id, name, url, subs, views: Number(it.statistics.viewCount) || 0, videoCount: Number(it.statistics.videoCount) || 0, avatar: packAvatar(it.snippet?.thumbnails?.medium?.url || it.snippet?.thumbnails?.default?.url || ''),
      type: r.type || 'regular', language: r.language || 'English', uploading: r.uploading || 'rare', gdViews: views, gdUploads: uploads, looksGD: false, sample: r.sample || [], nonGd: r.nonGd || [], source: 'search', note: '', foundAt: at, checkedAt: at });
  });
  console.log(`Looked at ${end}. In: ${creators.length} · for review: ${review.length} · out: ${end - creators.length - review.length - failed} · couldn't be checked: ${failed} · left for the next run: ${big.length - end} · ~${units} quota units`);
  if (failed > Math.max(2, end * 0.05)) throw new Error('too many channels could not be checked. Nothing was saved, try again later');
  if (!had && creators.length < LEAST) throw new Error(`only ${creators.length} channels fit, that can't be right. Nothing was saved`);

  if (!DRY_RUN && creators.length) {
    const values = creators.map((c) => ({ mapValue: { fields: Object.fromEntries(Object.entries(c).map(([k, v]) => [k, toFs(v)])) } }));
    const save = (list, only) => fetch(`${DOC}?${only}`, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { creators: { arrayValue: { values: list } }, updatedAt: { timestampValue: at } } }) });
    let saved = null, why = '';
    if (!had) saved = await save(values, 'currentDocument.exists=false');
    // on top of the list as it is at this moment. If somebody saves in between, that one is refused and it goes on top of theirs
    for (let go = 1; had && go <= 4 && !saved?.ok; go++) {
      const newest = await readList(auth); if (!newest || newest.list.length < LEAST) throw new Error("the list in Firestore can't be read any more. Nothing was saved");
      let id = newest.lastId; const add = values.filter((v) => !newest.ids.has(v.mapValue.fields.channelId.stringValue) && !newest.urls.has(v.mapValue.fields.url.stringValue.toLowerCase()));
      for (const v of add) v.mapValue.fields.id = toFs(++id);
      saved = await save([...newest.list, ...add], new URLSearchParams([['updateMask.fieldPaths', 'creators'], ['updateMask.fieldPaths', 'updatedAt'], ['currentDocument.updateTime', newest.version]]));
      if (!saved.ok) { why = (await saved.text()).slice(0, 200); if (saved.status !== 409 && saved.status !== 412 && !why.includes('FAILED_PRECONDITION')) break; }
    }
    if (!saved.ok) throw new Error(`Firestore save failed: HTTP ${saved.status} ${why || (await saved.text()).slice(0, 200)}`);
    console.log('Saved to Firestore');
  }

  // what was decided, also for the next run. (The ones YouTube didn't answer for aren't in it: they get another try.)
  const rows = report.filter((r) => r[3] !== 'not checked'), prev = had ? read(REVIEW) : null;
  write(REPORT, { at, saved: !DRY_RUN, left: big.length - rows.length, columns: ['id', 'name', 'subs', 'result', 'looked at', 'views%', 'uploads%', 'videos', 'uploading', 'biggest other'], rows: [...(had ? before.rows : []), ...rows] });
  const waiting = new Set((prev?.candidates || []).map((c) => c.channelId || c.key));
  write(REVIEW, { ...prev, updatedAt: at, lastSearchAt: prev?.lastSearchAt || at, candidates: [...(prev?.candidates || []), ...review.filter((c) => !waiting.has(c.channelId))] });     // (the first weekly search is in a week)
  // the graphs begin today
  const day = new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }), core = fs.readFileSync('js/core.js', 'utf8');
  if (!had) fs.writeFileSync('js/core.js', core.replace(/historyStart: '[\d-]+'/, `historyStart: '${day}'`));
}
main().then(() => saveUnits('backups'), (e) => { console.error('FAILED:', e.message); saveUnits('backups'); process.exit(1); });
