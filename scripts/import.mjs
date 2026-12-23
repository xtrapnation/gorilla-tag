// The first list. Runs once, by hand: Actions → "Update YouTube stats" → Run workflow → tick "First time only".
//
// backups/import-seed.json holds every channel that turned up in the searches of December 2026 ([channel id, 1 when a YouTube
// research tool files it under Gorilla Tag]). Each one is looked at with YouTube's own data, by the rules the
// weekly search uses (checkChannel in scripts/discover.mjs), and the ones that fit become the list in Firestore,
// with Shorts or longform, language and upload status filled in. It never replaces a list that's there already.
// The last 50 videos say what a channel makes now. For the bigger ones that isn't enough: some only play Gilla this month
// and got big with something else, others got big with Gorilla Tag and moved on. There the last 200 videos decide.
//
//   backups/import-report.json   who's in, who isn't, and the numbers behind it
//   backups/candidates.json      the close calls among the bigger channels, for the owner's Review window
//
// Env: FIREBASE_SERVICE_ACCOUNT, YT_API_KEY · DRY_RUN=1 writes the report, but nothing to Firestore. About 5,000 quota units.
import fs from 'node:fs';
import { checkChannel, looksGD, getAccessToken, yt, packAvatar } from './discover.mjs';

const DRY_RUN = process.env.DRY_RUN === '1', MIN_SUBS = 1000, BIG = 10000, LEAST = 50;
const DOC = `https://firestore.googleapis.com/v1/projects/${process.env.FS_PROJECT || 'gd-yt-tracker'}/databases/(default)/documents/${process.env.FS_DOC || 'games/gorilla-tag'}`;
const toFs = (x) => (x == null ? { nullValue: null } : Number.isInteger(x) ? { integerValue: String(x) } : { stringValue: String(x) });
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data) + '\n');

// Is the game what it makes now? A channel that's filed under the game elsewhere doesn't have to say so in every title
const now50 = (r, filed) => looksGD(r) || (r.videos >= 3 && filed && (r.gdUploads >= 0.3 || r.gdViews >= 0.4));

async function main() {
  const sa = process.env.FIREBASE_SERVICE_ACCOUNT ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT) : null;
  if (!sa && !DRY_RUN) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set');
  const auth = sa ? { Authorization: 'Bearer ' + (await getAccessToken(sa)) } : {};
  // before anything is spent on YouTube: is there a list already?
  const had = await fetch(DOC, { headers: auth });
  if (had.ok) throw new Error('there is a list in Firestore already, so nothing was changed');
  if (had.status !== 404 && !DRY_RUN) throw new Error(`Firestore didn't answer as expected: HTTP ${had.status}`);

  const now = Date.now(), at = new Date(now).toISOString(), seed = new Map(JSON.parse(fs.readFileSync('backups/import-seed.json', 'utf8')).map(([id, filed]) => [id, !!filed]));
  const ids = [...seed.keys()], found = [];
  for (let i = 0; i < ids.length; i += 50) found.push(...((await yt(`channels?part=snippet,statistics&id=${ids.slice(i, i + 50).join(',')}&maxResults=50`)).items || []));
  const big = found.filter((it) => !it.statistics?.hiddenSubscriberCount && Number(it.statistics?.subscriberCount) >= MIN_SUBS)
    .sort((a, b) => b.statistics.subscriberCount - a.statistics.subscriberCount || (a.id < b.id ? -1 : 1));
  console.log(`${ids.length} channels to look at, ${found.length} exist, ${big.length} have ${MIN_SUBS}+ subscribers`);

  const results = new Array(big.length); let next = 0, failed = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < big.length) {
      const i = next++, it = big[i];
      const ch = { id: it.id, title: it.snippet?.title || '', handle: it.snippet?.customUrl || '', description: it.snippet?.description || '' };
      try {
        const r = await checkChannel(ch, now), fits = now50(r, seed.get(it.id));
        const unsure = Number(it.statistics.subscriberCount) >= BIG && r.videos >= 3 && (fits ? !seed.get(it.id) : seed.get(it.id) || r.nameGD || r.gdUploads >= 0.1);
        results[i] = unsure ? { ...(await checkChannel(ch, now, 4)), longer: true } : { ...r, fits };
      } catch (e) { if (e.fatal) throw e; failed++; }
    }
  }));

  const creators = [], review = [], report = [];
  big.forEach((it, i) => {
    const r = results[i], subs = Number(it.statistics.subscriberCount), name = it.snippet?.title || '';
    const views = Math.round((r?.gdViews || 0) * 100), uploads = Math.round((r?.gdUploads || 0) * 100);
    const fits = !!r && (r.longer ? r.gdViews >= 0.5 || (r.gdUploads >= 0.6 && r.gdViews >= 0.4) : r.fits);
    const close = !fits && !!r?.longer && r.gdViews >= 0.35;
    const handle = it.snippet?.customUrl ? '@' + it.snippet.customUrl.replace(/^@/, '') : '', url = `https://www.youtube.com/${handle || 'channel/' + it.id}`;
    report.push([it.id, name, subs, fits ? 'in' : !r ? 'not checked' : close ? 'review' : 'out', r?.longer ? 200 : 50, views, uploads, r?.videos || 0, r?.uploading || '', r?.nonGd?.[0] || '']);
    if (fits) {
      // stopped making the game but still uploading something: the nightly update would call that active again
      const moved = r.uploading === 'no' && r.last && now - r.last < 365 * 864e5;
      creators.push({ id: creators.length + 1, name, url, type: r.type, uploading: r.uploading, uploadingMode: moved ? 'manual' : 'auto', language: r.language, channelId: it.id });
    } else if (close) review.push({ channelId: it.id, name, url, subs, views: Number(it.statistics.viewCount) || 0, videoCount: Number(it.statistics.videoCount) || 0, avatar: packAvatar(it.snippet?.thumbnails?.medium?.url || it.snippet?.thumbnails?.default?.url || ''),
      type: r.type || 'regular', language: r.language || 'English', uploading: r.uploading || 'rare', gdViews: views, gdUploads: uploads, looksGD: false, sample: r.sample || [], nonGd: r.nonGd || [], source: 'search', note: '', foundAt: at, checkedAt: at });
  });
  write('backups/import-report.json', { at, columns: ['id', 'name', 'subs', 'result', 'looked at', 'views%', 'uploads%', 'videos', 'uploading', 'biggest other'], rows: report });
  console.log(`In: ${creators.length} · for review: ${review.length} · out: ${big.length - creators.length - review.length - failed} · couldn't be checked: ${failed}`);
  if (failed > big.length * 0.05) throw new Error('too many channels could not be checked. Nothing was saved, try again later');
  if (creators.length < LEAST) throw new Error(`only ${creators.length} channels fit, that can't be right. Nothing was saved`);
  write('backups/candidates.json', { updatedAt: at, lastSearchAt: at, candidates: review });     // (the first weekly search is in a week)
  // the graphs begin today
  const day = new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }), core = fs.readFileSync('js/core.js', 'utf8');
  fs.writeFileSync('js/core.js', core.replace(/historyStart: '[\d-]+'/, `historyStart: '${day}'`));
  if (DRY_RUN) return;
  const fields = { creators: { arrayValue: { values: creators.map((c) => ({ mapValue: { fields: Object.fromEntries(Object.entries(c).map(([k, v]) => [k, toFs(v)])) } })) } }, updatedAt: { timestampValue: at } };
  const saved = await fetch(`${DOC}?currentDocument.exists=false`, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
  if (!saved.ok) throw new Error(`Firestore save failed: HTTP ${saved.status} ${(await saved.text()).slice(0, 200)}`);
  console.log('Saved to Firestore');
}
main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
