// Finds Gorilla Tag channels that aren't on the tracker yet, for the owner to review on the site.
// Runs after the nightly stats update (GitHub Actions). Never changes the creator list itself.
//
//   • every night: checks channels visitors suggested with the site's "Suggest a channel" form
//     (Firestore collection `games/gorilla-tag/suggestions`), then deletes the ones that were dealt with; the others stay for the next night
//   • once a week: searches YouTube for this week's GTag videos and checks the channels behind them
//
// Each channel is checked the same way the first import was (scripts/import.mjs): it counts only if most of its
// views AND a good share of its uploads are Gorilla Tag (so variety channels with one GTag hit don't).
// Results go to backups/candidates.json; the owner ticks the ones to add in the site's Review panel.
// Channels the owner dismissed are stored in games/gorilla-tag → reviewDismissed and never come back.
//
// Env: FIREBASE_SERVICE_ACCOUNT, YT_API_KEY, CANDIDATES_PATH (default backups/candidates.json),
//      SEARCH=1 to force the weekly search, DRY_RUN=1 to change nothing in Firestore.
//      HANDLED_PATH: a file for the suggestions that were dealt with. They're then only deleted by a second run,
//      `node scripts/discover.mjs --clear`, after the review list they went into is safely in the repository.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spend, refused, saveUnits } from './units.mjs';
import { isStream } from './lists.mjs';

const PROJECT = process.env.FS_PROJECT || 'gd-yt-tracker';
const ROOT = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const SUGGESTIONS = `${ROOT}/games/gorilla-tag/suggestions`;
const YT_KEY = process.env.YT_API_KEY, CLEAR = process.argv.includes('--clear');
if (!YT_KEY && !CLEAR) { console.error('YT_API_KEY is not set (add it as a GitHub secret).'); process.exit(1); }
const YT = 'https://www.googleapis.com/youtube/v3';
const OUT = process.env.CANDIDATES_PATH || 'backups/candidates.json';
const HANDLED = process.env.HANDLED_PATH || '';
const DRY_RUN = process.env.DRY_RUN === '1';
const MIN_SUBS = 1000;
const MAX_CHECKS = 220;          // channels checked per run (2 quota units each)
// Anyone can send suggestions, as many as they like and with any name. Oldest first, and a night takes no more than this; the rest waits.
const MAX_READ = 1500;           // suggestions read from the database
const MAX_LOOKUPS = 60;          // addresses looked up on YouTube (1 or 2 units each)
const MAX_SUGGESTED = 40;        // suggested channels checked (8 units each)
const MAX_UNKNOWN = 100;         // entries without a channel in the review list, which is public. They leave it after 30 days
const MAX_LABELS = 60;           // channels whose Shorts / Longform label is compared with all their videos per run (6 units each)
const DAY = 864e5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── auth + Firestore ──────────────────────────────────────
export async function getAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: sa.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url');
  const res = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
  });
  const j = await res.json();
  if (!j.access_token) throw new Error('Could not get access token');
  return j.access_token;
}
function fromFs(v) {
  if (!v || 'nullValue' in v) return null;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFs);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromFs(x)]));
  return null;
}

// ── YouTube ───────────────────────────────────────────────
// what the units go to now, for the owner (scripts/units.mjs): 'suggested', 'found' (by the weekly search) or 'recheck'
export let units = 0, use = /import\.mjs$/.test(process.argv[1]) ? 'import' : 'suggested';
export async function yt(pathAndQuery) {
  const kind = pathAndQuery.startsWith('search?') ? 'search' : use;
  for (let a = 1; a <= 3; a++) {
    spend(kind); if (kind !== 'search') units++;
    try {
      const r = await fetch(`${YT}/${pathAndQuery}&key=${YT_KEY}`, { signal: AbortSignal.timeout(15000) });
      const j = await r.json();
      if (j.error) {
        const reason = j.error.errors?.[0]?.reason || '';
        if (/quota/i.test(reason)) { refused(kind); throw Object.assign(new Error('YouTube quota exceeded'), { fatal: true }); }
        if (r.status === 404 || /notFound/i.test(reason)) return { items: [] };
        throw new Error(j.error.message);
      }
      return j;
    } catch (e) {
      if (e.fatal || a === 3) throw e;
      await sleep(800 * a);
    }
  }
}
const durSec = (d) => { const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d || ''); return m ? ((+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0)) : 0; };
export const packAvatar = (u) => { const m = /^https:\/\/yt3\.(?:ggpht|googleusercontent)\.com\/([^=?#]+)=s\d+-c-k-c0x00ffffff-no-rj$/.exec(u || ''); return m ? m[1] : u; };

// URL someone typed → channel id (handles, /channel/ links, video and Shorts links, old /user/ and /c/ links)
async function channelFromUrl(url) {
  const u = String(url || '').trim();
  const plain = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const lookUp = async (by, name) => (await yt(`channels?part=id&${by}=${encodeURIComponent(name)}`)).items?.[0]?.id || null;
  let m = /youtube\.com\/channel\/(UC[\w-]{22})/i.exec(u);
  if (m) return m[1];
  m = /youtube\.com\/(@[^/?#\s]+)/i.exec(u);
  if (m) return lookUp('forHandle', plain(m[1]));
  m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/))([\w-]{11})/i.exec(u);
  if (m) return (await yt(`videos?part=snippet&id=${m[1]}`)).items?.[0]?.snippet?.channelId || null;
  m = /youtube\.com\/user\/([^/?#\s]+)/i.exec(u);
  if (m) return lookUp('forUsername', plain(m[1]));
  // YouTube's API can't look up /c/Name links. Most of those channels got the same name as their @handle, so try that (then the
  // old username). It could be another channel in rare cases: the link goes into the note, so it can be compared in Review.
  m = OLD_LINK.exec(u);
  if (m) return (await lookUp('forHandle', '@' + plain(m[1]))) || lookUp('forUsername', plain(m[1]));
  return null;
}
const OLD_LINK = /youtube\.com\/c\/([^/?#\s]+)/i;

// ── Is it a GTag channel? (scripts/import.mjs goes by the same rules) ──
const STRONG_WORDS = new RegExp([
  'gor+il+a+s?[\\s._-]*t+a+g', 'goril+at+a?g', '\\bg[\\s._-]?tag\\b', 'gtag', '#gt\\b', '\\bgilla', 'gillavr', '#?another ?axiom', 'shiny ?rocks?\\b', 'finger ?painter', 'ghost ?codes?\\b',
  '\\bdaisy ?09\\b', '\\bj3vu\\b', '\\bpbbv\\b', '\\becho ?ghost', 'гор+ил+а\\s*т[аэ]г', 'ゴリラ\\s?タグ', '고릴라\\s?태그',
].join('|'), 'i');
// Words that only count on a channel that's about the game anyway…
const GTag = new RegExp([
  '\\bmonk(e|es|ey|eys)\\b', '\\bgorillas?\\b', '\\bapes?\\b', '\\bgt\\b', 'ghosts?\\b', '\\bvr\\b', 'quest ?[23]', '\\bcomp\\b', 'juk(e|es|ing|ed)\\b', 'branch', 'wall ?(run|walk|climb)', 'pinch ?climb', 'cosmetics?\\b', '\\bmod(s|ded|der|ders|ding| menu)?\\b',
  'long ?arms', 'lob+(y|ies)', 'infection', 'lava ?monke', 'monkeyes?', 'fan ?games?', '\\bcodes?\\b', 'private ?server', '\\bhackers?\\b', '\\btag(ged|ging|ger)?\\b', 'forest map', 'city map', 'canyons?', 'basement', '\\bcasuals?\\b', '\\bfans?\\b',
].join('|'), 'i');
// …and not in a video about one of the other VR games these channels play
const OTHER_GAMES = /animal ?company|scary ?baboon|orion ?drift|blade ?(and|&|n) ?sorcery|bonelab|boneworks|beat ?saber|i am (a )?(cat|monkey|security)|big ?scary|\byeeps\b|vr ?chat|rec ?room|pavlov|contractors|job ?sim|capuchin|\bpenguin ?paradise|ug ?vr|\bfortnite\b|minecraft|roblox|among ?us|geometry ?dash|steal a brainrot/i;
// A title that names one of those games and not this one, whatever tags and hashtags come with it
const aboutAnother = (title) => { const says = title.replace(/#[^\s#]+/g, ' '); return OTHER_GAMES.test(says) && !STRONG_WORDS.test(says); };
// "gtag" is also what Google calls its own tag for websites
const GOOGLES_TAG = /tag ?manager|google ?(analytics|ads|tag)|gtag\.js/i;
const LANG_NAMES = { en: 'English', es: 'Spanish', pt: 'Portuguese', fr: 'French', de: 'German', it: 'Italian', pl: 'Polish', ru: 'Russian', uk: 'Ukrainian', ko: 'Korean', ja: 'Japanese', vi: 'Vietnamese', id: 'Indonesian', tr: 'Turkish', nl: 'Dutch', cs: 'Czech', th: 'Thai', ar: 'Arabic', zh: 'Chinese', fil: 'Filipino', tl: 'Filipino', hi: 'Hindi', ro: 'Romanian', hu: 'Hungarian', fi: 'Finnish', iw: 'Hebrew', he: 'Hebrew', no: 'Norwegian', nb: 'Norwegian', nn: 'Norwegian' };
// any other two-letter code by its English name ('sv' = Swedish). The rest is '', no answer: 'zxx' (no language), and rare ones like
// 'vro' (Võro), which so far was a wrong setting on an Arabic channel. Then the titles decide.
const langName = (code) => LANG_NAMES[code] || (/^[a-z]{2}$/.test(code) && new Intl.DisplayNames('en', { type: 'language', fallback: 'none' }).of(code)) || '';
function titleLang(texts) {
  const s = texts.join(' \n ');
  const scripts = { ru: (s.match(/[а-яё]/gi) || []).length, ko: (s.match(/[가-힯]/g) || []).length, ja: (s.match(/[぀-ヿ]/g) || []).length, zh: (s.match(/[一-鿿]/g) || []).length, th: (s.match(/[฀-๿]/g) || []).length, ar: (s.match(/[؀-ۿ]/g) || []).length };
  const latin = (s.match(/[a-z]/gi) || []).length;
  for (const [k, n] of Object.entries(scripts)) if (n > latin * 0.4 && n > 20) return k === 'zh' && scripts.ja > 5 ? 'ja' : k;
  const STOP = {
    en: /\b(the|and|this|that|with|you|my|is|are|was|but|how|what|why|in|of|to|for|every|level|beat|first|hardest|i)\b/gi,
    es: /\b(el|la|los|las|de|del|que|y|en|un|una|por|para|con|mi|es|pero|nivel|niveles|cómo|como|más|mas|nunca|todo|esto|este|cuando|difícil|jugando|hice)\b/gi,
    pt: /\b(o|os|as|do|da|dos|das|que|em|um|uma|por|para|com|meu|minha|é|não|nao|mais|fiz|jogando|nível|nivel|joguei|você|voce)\b/gi,
    fr: /\b(le|la|les|des|du|de|et|un|une|pour|avec|mon|ma|est|pas|plus|niveau|niveaux|j'ai|c'est|qui|sur|ce|cette)\b/gi,
    de: /\b(der|die|das|und|ist|ein|eine|mit|mein|nicht|ich|auf|für|von|schwerste|zu|den)\b/gi,
    pl: /\b(i|w|z|na|jest|nie|się|sie|to|mój|moj|poziom|najtrudniejszy|jak|czy)\b/gi,
  };
  const sc = {};
  for (const [k, re] of Object.entries(STOP)) sc[k] = (s.match(re) || []).length;
  sc.en *= 0.8;
  if (/[ñ¿¡]/i.test(s)) sc.es += 3;
  if (/[ãõç]/i.test(s)) sc.pt += 3;
  if (/[ąęłśźż]/i.test(s)) sc.pl += 4;
  const [top, second] = Object.entries(sc).sort((a, b) => b[1] - a[1]);
  if (!top || top[1] < 3 || top[1] / (top[1] + (second?.[1] || 0)) < 0.6) return null;
  return top[0];
}

// One channel: last 50 uploads, or more with more pages (titles, tags, views, length) → GTag shares, type, language, upload status
export async function checkChannel(ch, now, pages = 1) {
  const items = [];
  for (let page = 1, token = ''; page <= pages && token != null; page++) {
    const list = await yt(`playlistItems?part=contentDetails&maxResults=50&playlistId=UU${ch.id.slice(2)}${token && '&pageToken=' + token}`);
    const ids = (list.items || []).map((it) => it.contentDetails?.videoId).filter(Boolean);
    if (ids.length) items.push(...((await yt(`videos?part=snippet,statistics,contentDetails&id=${ids.join(',')}&maxResults=50`)).items || []));
    token = list.nextPageToken ?? null;
  }
  if (!items.length) return { videos: 0 };
  const vids = items.map((v) => ({
    text: `${v.snippet?.title || ''} ${(v.snippet?.tags || []).join(' ')}`,
    about: (v.snippet?.description || '').slice(0, 600), title: v.snippet?.title || '', at: Date.parse(v.snippet?.publishedAt) || 0,
    views: parseInt(v.statistics?.viewCount) || 0, short: durSec(v.contentDetails?.duration) <= 180,
    lang: (v.snippet?.defaultAudioLanguage || '').toLowerCase().split('-')[0],
  })).sort((a, b) => b.at - a.at);
  const nameGD = /gorilla|g[\s_-]?tag|gilla|monke|\bgt\b|gt$/i.test(ch.title) || /gorilla|gtag|gilla|monke|gt$/i.test(ch.handle || '') || /gorilla\s*tag|\bg\s?tag\b|\bgilla\b/i.test(ch.description || '');
  const strong = vids.filter((v) => STRONG_WORDS.test(v.text)).length / vids.length;
  const says = vids.filter((v) => !GOOGLES_TAG.test(v.text) && (STRONG_WORDS.test(v.text) || STRONG_WORDS.test(v.about))).length / vids.length;
  const weakOk = strong >= 0.2 || (nameGD && says >= 0.1);      // a name alone isn't enough: zoo gorillas, techno, a food channel
  for (const v of vids) v.gd = !GOOGLES_TAG.test(v.text) && !aboutAnother(v.title) && (STRONG_WORDS.test(v.text) || (!OTHER_GAMES.test(v.text) && (STRONG_WORDS.test(v.about) || (weakOk && GTag.test(v.text)))));
  const upShare = vids.filter((v) => v.gd).length / vids.length;
  // where the views come from, with each video capped at 3× the median so one viral video can't decide it
  const med = [...vids].map((v) => v.views).sort((a, b) => a - b)[Math.floor(vids.length / 2)] || 1;
  const w = (v) => Math.min(v.views, med * 3);
  const allW = vids.reduce((a, v) => a + w(v), 0) || 1;
  const gdW = vids.filter((v) => v.gd).reduce((a, v) => a + w(v), 0);
  const gdViews = gdW / allW;
  const shortsW = vids.filter((v) => v.gd && v.short).reduce((a, v) => a + w(v), 0);
  const type = gdW ? (shortsW / gdW > 0.5 ? 'shorts' : 'regular') : (vids.filter((v) => v.short).length > vids.length / 2 ? 'shorts' : 'regular');
  // language: what the creator set as the audio language, else the titles, else English
  const votes = {};
  for (const v of vids) if (langName(v.lang)) votes[v.lang] = (votes[v.lang] || 0) + 1;
  const nVotes = Object.values(votes).reduce((a, b) => a + b, 0);
  const [aTop, aN] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  let lang = 'en';
  if (aTop && aTop !== 'en' && nVotes >= 3 && aN / nVotes >= 0.6) lang = aTop;
  else { const tl = titleLang(vids.slice(0, 40).map((v) => v.title)); if (tl && tl !== 'en') lang = tl; }
  // uploading, from GTag uploads: none in a year (or the newest ones aren't GTag any more) → stopped
  const gdRec = vids.filter((v) => v.gd);
  const lastGD = gdRec[0] ? (now - gdRec[0].at) / DAY : Infinity;
  const last10 = vids.slice(0, 10);
  let uploading;
  if (last10.length >= 5 && (now - vids[0].at) / DAY <= 365 && last10.filter((v) => v.gd).length / last10.length < 0.3) uploading = 'no';
  else if (lastGD > 365) uploading = 'no';
  else if (lastGD <= 60 && gdRec.filter((v) => (now - v.at) / DAY <= 120).length >= 3) uploading = 'yes';
  else uploading = 'rare';
  return {
    videos: vids.length, last: vids[0]?.at || 0, gdViews, gdUploads: upShare, nameGD, type, uploading,
    language: langName(lang),
    sample: gdRec.slice(0, 3).map((v) => v.title.slice(0, 90)),
    nonGd: vids.filter((v) => !v.gd).sort((a, b) => b.views - a.views).slice(0, 2).map((v) => v.title.slice(0, 90)),
  };
}
export const looksGD = (r) => r.videos >= 3 && ((r.gdViews >= 0.5 && r.gdUploads >= 0.4) || (r.nameGD && r.gdUploads >= 0.5 && r.gdViews >= 0.3));

// The newest videos of a tracked channel, as the nightly update stored them (v/<channel id>.json): [id, title, date, views, seconds]
const profileOf = (id) => { try { return JSON.parse(fs.readFileSync(path.join(path.dirname(OUT), '../v', id + '.json'), 'utf8')); } catch { return {}; } };
// Those have titles only, no tags, so just the words that say it clearly
const aboutGame = (title) => STRONG_WORDS.test(title) && !aboutAnother(title) && !GOOGLES_TAG.test(title);
// Somebody set this creator to Inactive by hand, and nothing looks at that again. Are at least half of their newest videos about the
// game, and half of the ones from the last 90 days? → what the owner's Review says about it, else null
function backAgain(c, now) {
  const vids = (profileOf(c.channelId).videos || []).filter((v) => typeof v?.[1] === 'string'), ours = vids.filter((v) => aboutGame(v[1]));
  const recent = (list) => list.filter((v) => now - v[2] < 90 * DAY).length;
  if (!recent(ours) || ours.length < vids.length / 2 || recent(ours) < recent(vids) / 2) return null;
  return { channelId: c.channelId, name: c.name, count: ours.length, of: vids.length, title: ours[0][1].slice(0, 90), at: ours[0][2] };
}

// The label says Shorts or Longform. Do the newest videos say the other one? At least 8 of them, and four in five of the videos and of
// their views are up to 60 seconds (Shorts) or over 3 minutes (Longform). Streams are left out (isStream). That alone doesn't make the
// label wrong: a channel with ten years of long videos can be posting Shorts right now. So shortsShare then looks at the whole channel.
function otherType(c) {
  const vids = (profileOf(c.channelId).videos || []).filter((v) => v?.[4] > 0 && !isStream({ t: String(v[1]), dur: v[4] }));
  if (vids.length < 8) return null;
  const from = c.type === 'shorts' ? 'shorts' : 'regular', to = from === 'shorts' ? 'regular' : 'shorts', views = (list) => list.reduce((n, v) => n + (v[3] || 0), 0);
  const fit = vids.filter((v) => (to === 'shorts' ? v[4] <= 60 : v[4] > 180));
  if (fit.length < vids.length * 0.8 || views(fit) < views(vids) * 0.8) return null;
  return { channelId: c.channelId, name: c.name, field: 'type', from, to };
}
// How much of a channel is Shorts, over all its years. YouTube has lists of every channel's Shorts (UUSH…) and long videos (UULF…), which
// say how many there are, and the same two with the most watched first (UUPS…, UULP…): the views of the top 50 of each are compared.
// Streams are in none of them. 6 units. → { count: Shorts and long videos, uploads, views: how much of those is Shorts, 0 to 1 }, null: can't tell
async function shortsShare(id) {
  const list = (kind, max) => yt(`playlistItems?part=contentDetails&maxResults=${max}&playlistId=${kind}${id.slice(2)}`);
  const total = async (kind) => (await list(kind, 1)).pageInfo?.totalResults || 0;
  const top = async (kind) => {
    const ids = ((await list(kind, 50)).items || []).map((it) => it.contentDetails?.videoId).filter(Boolean);
    const vids = ids.length ? (await yt(`videos?part=statistics&id=${ids.join(',')}&maxResults=50`)).items || [] : [];
    return { any: ids.length > 0, views: vids.reduce((n, v) => n + (parseInt(v.statistics?.viewCount) || 0), 0) };
  };
  const shorts = await total('UUSH'), long = await total('UULF'), topS = await top('UUPS'), topL = await top('UULP');
  const count = shorts + long, views = topS.views + topL.views;
  if (!count || !views || topS.any !== shorts > 0 || topL.any !== long > 0) return null;      // (one of the lists is missing)
  return { count, uploads: shorts / count, views: topS.views / views };
}
// The label is only called wrong when most of all uploads and most of the views are the other kind: 60% of both
function typeDoubt(x, share) {
  const [uploads, views] = [share.uploads, share.views].map((n) => (x.to === 'shorts' ? n : 1 - n));
  if (!(uploads >= 0.6 && views >= 0.6)) return null;
  return { ...x, why: `${Math.round(uploads * 100)}% of all ${share.count.toLocaleString('en-US')} uploads are ${x.to === 'shorts' ? 'Shorts' : 'long videos'}, and ${Math.round(views * 100)}% of the views of the top videos.` };
}

// The weekly search: popular GTag videos of the last 7 days, in the languages GTag YouTube is big in
const SEARCHES = [
  ['gorilla tag', ''], ['gorilla tag vr', ''], ['gorilla tag shorts', ''], ['gtag', ''], ['gorilla tag funny', ''], ['gorilla tag update', ''],
  ['gorilla tag comp', ''], ['gilla', ''], ['gilla vr', ''], ['gorilla tag español', 'es'], ['gorilla tag português', 'pt'],
];

async function main() {
  const now = Date.now();
  const sa = process.env.FIREBASE_SERVICE_ACCOUNT ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT) : null;
  if (!sa && !DRY_RUN) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set');
  const auth = sa ? { Authorization: 'Bearer ' + (await getAccessToken(sa)) } : {};

  const doc = await (await fetch(`${ROOT}/games/gorilla-tag`, { headers: auth })).json();
  const creators = fromFs(doc.fields?.creators) || [];
  if (creators.length < 50) throw new Error('creator list looks empty — stopping');
  const tracked = new Set(creators.map((c) => c.channelId).filter(Boolean));
  const trackedHandles = new Set(creators.map((c) => (/@([^/?#]+)/.exec(c.url || '') || [])[1]).filter(Boolean).map((h) => { try { return decodeURIComponent(h).toLowerCase(); } catch { return h.toLowerCase(); } }));
  const dismissed = new Set(fromFs(doc.fields?.reviewDismissed) || []);
  try { for (const id of JSON.parse(fs.readFileSync(path.join(path.dirname(OUT), 'removed.json'), 'utf8'))) dismissed.add(id); } catch {}      // channels the owner removed before 25 Dec 2026

  const prev = (() => { try { return JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { return { candidates: [] }; } })();
  const keep = new Map();
  for (const c of prev.candidates || []) {
    const key = c.channelId || c.key;
    if (!key || tracked.has(key) || dismissed.has(key)) continue;          // (without a channelId the key can still be one: see cantAdd)
    keep.set(key, c);
  }

  // 1. visitor suggestions. One is only deleted (at the very end) once it was dealt with: the channel was checked, is tracked or
  //    was dismissed already, or stands in the review list with the reason why not. If YouTube doesn't answer or tonight's limit
  //    is reached, it stays for the next night. After 14 days it goes to the review list unchecked, so nothing piles up.
  const toCheck = new Map();      // channelId → { source, note, foundAt, from: the suggestions it came from }
  const open = new Map();         // suggestions not dealt with yet: document name → { name, at, url, note }
  const done = [];
  const urlKey = (s) => 'url:' + String(s.url || '').slice(0, 200);
  const dealtWith = (s) => { open.delete(s.name); done.push(s.name); };
  const cantAdd = (s, problem, key = urlKey(s), url = s.url) => {
    if (!dismissed.has(key) && !keep.get(key)?.channelId) keep.set(key, { key, channelId: null, url, name: url, source: 'visitor', note: s.note || keep.get(key)?.note || '', foundAt: s.at, problem });
    dealtWith(s);
  };
  const NOT_FOUND = "couldn't find this channel on YouTube";
  const sugg = [];
  for (let token = ''; sa && token != null && sugg.length < MAX_READ;) {
    const j = await (await fetch(`${SUGGESTIONS}?pageSize=300${token && '&pageToken=' + encodeURIComponent(token)}`, { headers: auth })).json();
    sugg.push(...(j.documents || [])); token = j.nextPageToken || null;
  }
  sugg.sort((a, b) => Date.parse(a.createTime) - Date.parse(b.createTime));
  // YouTube's units for today are used up: nothing more is asked, but what was done until then is saved
  let out = null; const usedUp = (e) => { if (!e.fatal) return false; out = e; return true; };
  const asked = new Map();        // address → channel id or null: the same one sent twice is looked up once
  for (const d of sugg) {
    // anyone can send one, so only the two texts the site's form has are taken from it
    const text = (k, max) => { const v = d.fields?.[k]?.stringValue; return typeof v === 'string' ? v.trim().slice(0, max) : ''; };
    const s = { url: text('url', 200), note: text('note', 300), name: d.name, at: d.createTime };
    if (!s.url) { done.push(s.name); continue; }          // not from the form: nothing to check
    open.set(s.name, s);
    let id = null;
    if (asked.has(s.url)) id = asked.get(s.url);
    else {
      if (out || asked.size >= MAX_LOOKUPS) continue;
      asked.set(s.url, undefined);
      try { id = await channelFromUrl(s.url); asked.set(s.url, id); } catch (e) { usedUp(e); continue; }
    }
    if (id === undefined) continue;                       // YouTube didn't answer the first time
    if (!id) { cantAdd(s, NOT_FOUND); continue; }
    if (tracked.has(id) || dismissed.has(id)) { dealtWith(s); continue; }
    const had = toCheck.get(id) || keep.get(id), old = OLD_LINK.exec(s.url);
    const note = [s.note, old && `suggested as youtube.com/c/${old[1]}`].filter(Boolean).join(' · ');
    const waits = keep.get(id);
    if (waits?.channelId && now - Date.parse(waits.checkedAt) < 7 * DAY) { Object.assign(waits, { source: 'visitor', note: note || waits.note }); dealtWith(s); continue; }      // in the review list already, and checked not long ago
    if (!toCheck.has(id) && toCheck.size >= MAX_SUGGESTED) continue;
    toCheck.set(id, { source: 'visitor', note: note || had?.note || '', foundAt: had?.foundAt || s.at, from: [...(had?.from || []), s] });
  }
  console.log(`Visitor suggestions: ${sugg.length}`);

  // 2. weekly YouTube search (also re-checks the channels still waiting for review)
  const lastSearch = Date.parse(prev.lastSearchAt || 0) || 0;
  let doSearch = process.env.SEARCH === '1' || now - lastSearch > 6.5 * DAY;
  if (out) doSearch = false;
  if (doSearch) {
    use = 'found';
    const after = new Date(now - 7 * DAY).toISOString();
    // the ones waiting in Review first: one that the search finds too keeps its note, and stays a visitor's suggestion
    for (const [key, c] of keep) if (c.channelId && !toCheck.has(c.channelId)) toCheck.set(c.channelId, { source: c.source, note: c.note, foundAt: c.foundAt });
    for (const [q, lang] of SEARCHES) {
      try {
        const j = await yt(`search?part=snippet&type=video&maxResults=50&order=viewCount&publishedAfter=${after}&q=${encodeURIComponent(q)}${lang ? '&relevanceLanguage=' + lang : ''}`);
        for (const it of j.items || []) {
          const id = it.snippet?.channelId;
          if (id && !tracked.has(id) && !dismissed.has(id) && !toCheck.has(id)) toCheck.set(id, { source: 'search', foundAt: new Date(now).toISOString() });
        }
      } catch (e) {
        // (the searches have a limit of their own: the rest goes on, and the search gets another try tomorrow)
        if (e.fatal) { console.log("::warning::YouTube's searches for today are used up, so the weekly search for new channels isn't complete"); doSearch = false; break; }
        console.log(`Search "${q}" failed: ${e.message}`);
      }
      await sleep(200);
    }
    console.log(`Search found ${toCheck.size} channels to look at`);
  }

  // 3. channel stats, then a closer look at the ones big enough
  const idList = [...toCheck.keys()];
  const info = new Map(), answered = new Set();
  for (let i = 0; i < idList.length && !out; i += 50) {
    const ids = idList.slice(i, i + 50); let j;
    try { j = await yt(`channels?part=snippet,statistics&id=${ids.join(',')}&maxResults=50`); } catch (e) { if (usedUp(e)) break; throw e; }
    for (const id of ids) answered.add(id);
    for (const it of j.items || []) info.set(it.id, it);
    await sleep(120);
  }
  for (const [id, { from = [] }] of toCheck) {          // suggested, but there's nothing to check
    const it = info.get(id); if (!answered.has(id)) continue;
    for (const s of from) {
      if (!it) cantAdd(s, NOT_FOUND);
      else if (it.statistics?.hiddenSubscriberCount) cantAdd(s, `"${it.snippet?.title || 'this channel'}" hides its subscriber count, so it can't be ranked`, id, `https://www.youtube.com/channel/${id}`);
    }
  }
  const suggested = (x) => (x.meta.from ? 1 : 0);       // new suggestions first, and of those the ones waiting longest
  const queue = idList
    .map((id) => ({ id, it: info.get(id), meta: toCheck.get(id) }))
    .filter((x) => x.it && !(x.it.statistics?.hiddenSubscriberCount))
    .filter((x) => x.meta.source === 'visitor' || (parseInt(x.it.statistics?.subscriberCount) || 0) >= MIN_SUBS)
    .filter((x) => x.meta.source === 'visitor' || keep.get(x.id)?.looksGD !== false)     // a close call from the import had a longer look there: it waits for the owner
    .sort((a, b) => suggested(b) - suggested(a) || (suggested(a) && Date.parse(a.meta.foundAt) - Date.parse(b.meta.foundAt))
      || (b.meta.source === 'visitor') - (a.meta.source === 'visitor') || (parseInt(b.it.statistics.subscriberCount) || 0) - (parseInt(a.it.statistics.subscriberCount) || 0))
    .slice(0, MAX_CHECKS);
  let added = 0, rejected = 0;
  for (const { id, it, meta } of queue) {
    if (out) break;
    const ch = { id, title: it.snippet?.title || '', handle: it.snippet?.customUrl || '', description: it.snippet?.description || '' };
    let r; use = meta.source === 'visitor' ? 'suggested' : 'found';
    try { r = await checkChannel(ch, now); } catch (e) { usedUp(e); continue; }
    const subs = parseInt(it.statistics?.subscriberCount) || 0;
    const gd = looksGD(r);
    if (!gd && meta.source !== 'visitor') { keep.delete(id); rejected++; continue; }
    // Shorts or Longform: by the whole channel, uploads and views counting the same. If that can't be read, by the last 50 uploads.
    const share = await shortsShare(id).catch((e) => { usedUp(e); return null; });
    if (out) break;
    for (const s of meta.from || []) { keep.delete(urlKey(s)); dealtWith(s); }
    if (share) r.type = share.uploads + share.views > 1 ? 'shorts' : 'regular';
    const handle = ch.handle && ch.handle.startsWith('@') ? ch.handle : ch.handle ? '@' + ch.handle : '';
    keep.set(id, {
      channelId: id, name: ch.title, url: handle ? `https://www.youtube.com/${handle}` : `https://www.youtube.com/channel/${id}`,
      subs, views: parseInt(it.statistics?.viewCount) || 0, videoCount: parseInt(it.statistics?.videoCount) || 0,
      avatar: packAvatar(it.snippet?.thumbnails?.medium?.url || it.snippet?.thumbnails?.default?.url || ''),
      type: r.type || 'regular', language: r.language || 'English', uploading: r.uploading || 'rare',
      gdViews: Math.round((r.gdViews || 0) * 100), gdUploads: Math.round((r.gdUploads || 0) * 100), looksGD: gd,
      sample: r.sample || [], nonGd: r.nonGd || [], source: meta.source, note: meta.note || '',
      foundAt: meta.foundAt || new Date(now).toISOString(), checkedAt: new Date(now).toISOString(),
    });
    added++;
  }
  console.log(`Checked ${added + rejected}: ${added} waiting for review, ${rejected} not GTag enough. ~${units} quota units.`);

  if (out) doSearch = false;                            // what the search found wasn't all looked at: it gets another try tomorrow
  for (const s of [...open.values()]) if (now - Date.parse(s.at) > 14 * DAY) cantAdd(s, "couldn't be checked for 14 days");
  if (open.size) console.log(`${open.size} suggestions couldn't be checked tonight and stay for the next night`);

  // (YouTube's numbers aren't kept for more than 30 days: one that couldn't be checked again for that long leaves the list)
  const fresh = (x) => !x.checkedAt || now - Date.parse(x.checkedAt) < 30 * DAY;
  let unknown = 0;                 // (the ones that waited before come first in `keep`, so new ones can't push them out)
  const room = (c) => c.channelId || (!(now - Date.parse(c.foundAt) > 30 * DAY) && ++unknown <= MAX_UNKNOWN);
  const candidates = [...keep.values()].filter((c) => !tracked.has(c.channelId || c.key) && fresh(c) && room(c)).sort((a, b) => (b.subs || 0) - (a.subs || 0));
  if (unknown > MAX_UNKNOWN) console.log(`${unknown - MAX_UNKNOWN} suggestions without a channel left out: there are ${MAX_UNKNOWN} in the review list already`);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ updatedAt: new Date(now).toISOString(), lastSearchAt: doSearch ? new Date(now).toISOString() : prev.lastSearchAt || null, candidates }) + '\n');
  console.log(`Wrote ${candidates.length} candidates to ${OUT}`);

  // 3. Drift check: are tracked channels still mostly GTag? A different 1/30 of them every night, so each
  //    channel is looked at about once a month (~70 channels, ~140 quota units a night). Flagged ones show up
  //    in the owner's Review panel; "Keep" there adds drift:<channelId> to reviewDismissed.
  const DRIFT = path.join(path.dirname(OUT), 'drift.json');
  const driftPrev = (() => { try { return JSON.parse(fs.readFileSync(DRIFT, 'utf8')); } catch { return { flagged: [] }; } })();
  const bucket = (id) => [...id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 9973, 7) % 30;
  const todayBucket = Math.floor(now / DAY) % 30;
  const todays = creators.filter((c) => c.channelId && bucket(c.channelId) === todayBucket);
  const flagged = new Map((driftPrev.flagged || []).filter((x) => tracked.has(x.channelId) && !dismissed.has('drift:' + x.channelId)).map((x) => [x.channelId, x]));
  let driftChecked = 0; use = 'recheck';
  for (const c of todays) {
    if (out) break;
    let r;
    try { r = await checkChannel({ id: c.channelId, title: c.name || '', handle: (/@([^/?#]+)/.exec(c.url || '') || [])[1] || '', description: '' }, now); }
    catch (e) { usedUp(e); continue; }
    driftChecked++;
    flagged.delete(c.channelId);
    if (dismissed.has('drift:' + c.channelId) || !r.videos || r.videos < 10) continue;
    // only channels that are clearly not GTag now: under 35% of recent uploads AND of where the views come from
    if (!looksGD(r) && r.gdUploads < 0.35 && r.gdViews < 0.35) {
      flagged.set(c.channelId, { channelId: c.channelId, name: c.name, url: c.url, gdViews: Math.round(r.gdViews * 100), gdUploads: Math.round(r.gdUploads * 100),
        nonGd: r.nonGd || [], sample: r.sample || [], checkedAt: new Date(now).toISOString() });
    }
  }
  // …and the other way round: Inactive by hand, but making GTag again. Every night anew, from the stored videos (no YouTube calls).
  // Not the flagged ones: there most of the last 50 videos are something else. "Keep" in Review adds back:<channelId> to reviewDismissed.
  const back = creators.filter((c) => c.channelId && c.uploading === 'no' && c.uploadingMode !== 'auto' && !flagged.has(c.channelId) && !dismissed.has('back:' + c.channelId)).map((c) => backAgain(c, now)).filter(Boolean);
  // Shorts / Longform labels the videos contradict: first the newest videos, then the whole channel, which is remembered (looked) and read
  // again after 28 days. "Keep" adds type:<channelId>. The label itself is only changed by the owner.
  const looked = new Map((driftPrev.looked || []).filter((x) => now - Date.parse(x.at) < 30 * DAY).map((x) => [x.channelId, x]));
  const maybe = creators.filter((c) => c.channelId && !dismissed.has('type:' + c.channelId)).map(otherType).filter(Boolean);
  let asks = out ? 0 : MAX_LABELS;
  for (const { channelId } of maybe) {
    if (now - Date.parse(looked.get(channelId)?.at || 0) < 28 * DAY || asks <= 0) continue;
    asks--;
    try { const share = await shortsShare(channelId); if (share) looked.set(channelId, { channelId, at: new Date(now).toISOString(), ...share }); }
    catch (e) { if (e.fatal) { console.log("::warning::YouTube's units for today are used up, so not every Shorts / Longform label was checked"); asks = 0; } }
  }
  const seen = maybe.filter((x) => looked.has(x.channelId)), types = seen.map((x) => typeDoubt(x, looked.get(x.channelId))).filter(Boolean);
  fs.writeFileSync(DRIFT, JSON.stringify({ updatedAt: new Date(now).toISOString(), flagged: [...flagged.values()].filter(fresh), back, types, looked: seen.map((x) => looked.get(x.channelId)) }) + '\n');
  console.log(`Marked inactive, but making GTag again: ${back.length}. Shorts / Longform labels that look wrong: ${types.length} (${maybe.length} by their newest videos, ${maybe.length - seen.length} of those not checked yet)`);
  console.log(`Drift check: ${driftChecked} tracked channels rechecked, ${flagged.size} flagged as maybe not GTag any more`);

  // Who was looked at for the first list of a new tracker (scripts/import.mjs): before the 30 days are over only that and the answer, no numbers (the oldest rows can be a few days older than "at")
  try {
    const file = path.join(path.dirname(OUT), 'import-report.json'), r = JSON.parse(fs.readFileSync(file, 'utf8')), at = ['id', 'name', 'result'].map((k) => r.columns.indexOf(k));
    if (r.columns.length > 3 && now - Date.parse(r.at) > 26 * DAY) fs.writeFileSync(file, JSON.stringify({ ...r, columns: at.map((i) => r.columns[i]), rows: r.rows.map((x) => at.map((i) => x[i])) }) + '\n');
  } catch { /* this tracker has none */ }

  // 4. processed suggestions are now in the candidates file → remove them from Firestore
  if (!DRY_RUN) { if (HANDLED) fs.writeFileSync(HANDLED, JSON.stringify(done)); else await clear(done, auth); }
  if (out) throw out;              // (everything is saved, but the owner should know: the workflow says so)
}

// Only suggestions, and with the name in the request's body: in an address, some characters would make it point somewhere else
const isSuggestion = (name) => { const at = SUGGESTIONS.slice(SUGGESTIONS.indexOf('projects/')) + '/'; return typeof name === 'string' && name.startsWith(at) && name.length > at.length && !name.slice(at.length).includes('/'); };
async function clear(names, auth) {
  for (const name of names.filter(isSuggestion)) await fetch(`${ROOT}:commit`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [{ delete: name }] }) }).catch(() => {});
}
async function clearHandled() {
  if (!HANDLED || !fs.existsSync(HANDLED)) { console.log('No suggestions to clear'); return; }
  const names = JSON.parse(fs.readFileSync(HANDLED, 'utf8'));
  if (names.length) await clear(names, { Authorization: 'Bearer ' + (await getAccessToken(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))) });
  console.log(`Cleared ${names.length} suggestions that were dealt with`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) (CLEAR ? clearHandled() : main()).then(() => saveUnits(path.dirname(OUT)), (e) => { console.error('FAILED:', e.message); saveUnits(path.dirname(OUT)); process.exit(1); });
