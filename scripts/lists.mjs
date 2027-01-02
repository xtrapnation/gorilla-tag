// The lists with an address of their own: where each one is, who is on it, and whether there are enough creators for it.
// Every link to a list goes by available(), so nothing links to a list that doesn't exist (yet).
// The pages themselves: scripts/list-pages.mjs, scripts/more-lists.mjs and scripts/new-lists.mjs. This file only imports kept.mjs (which
// imports nothing of ours), so all can use it.

import { readKept } from './kept.mjs';

export const TOP_LIST = 'most-subscribed-gorilla-tag-youtubers/', SPANISH_LIST = 'es/youtubers-de-gorilla-tag/';
export const WATCH_LIST = 'gorilla-tag-youtubers-to-watch/', RUSSIAN_LIST = 'ru/youtubery-gorilla-tag/';
export const STOPPED_LIST = 'gorilla-tag-youtubers-who-stopped/', SMALL_LIST = 'small-gorilla-tag-youtubers/';
// '' = this game doesn't have that list
export const GILLA_LIST = 'gilla-youtubers/';
// The most watched videos of all time · who plays which mod (TOPICS below) · in Portuguese
export const VIDEOS_LIST = 'most-viewed-gorilla-tag-videos/', NOW_LIST = '', PORTUGUESE_LIST = '';
// (a new one also needs its folder in the "Commit backup + page" step of .github/workflows/update-stats.yml, and in
// NUMBERS in scripts/clean-history.mjs: its older versions may not stay in the history)

// Channels that are in the tracker and not a YouTuber of this game, so no list may say they are one (by hand, by channel id).
// They stay in the tracker itself until the owner takes them out.
export const NOT_LISTED = new Set([
  'UC6Jx5dinzQkPwOMP-gYQgBw',     // GT Bicycles: a real bicycle brand ("GT")
  'UCgFpWCk09A3LF4EyLzRhiCA',     // Bad Ape: another game's own channel
  'UClfAVqq2tbk6MJNuRtnqhXg',     // Official V TAG: the same
]);

const gone = (c) => (c.goneChecks || 0) >= 2;
const speaks = (language) => (c) => (c.language || '').trim().toLowerCase() === language;
export const isSpanish = speaks('spanish'), isRussian = speaks('russian'), isPortuguese = speaks('portuguese');

// Uploaded in the last 30 days (counted from the night the numbers are from)
export const isUploading = (c, now) => !!c.lastUploadAt && now - c.lastUploadAt <= 30 * 864e5 && c.videoCount !== 0;
// A video with Gilla in the title (hashtags don't count), and a channel with 3 or more among its newest videos (up to 15 are kept)
export const aboutGilla = ([, title]) => /\bgilla/i.test(String(title).replace(/#\S+/g, ''));
export const makesGilla = (p) => (p?.videos || []).filter(aboutGilla).length >= 3;
// Was this video a live stream? live: what YouTube says. Premieres count as live there too, so the length or the title has to
// agree; undefined for videos read before 25 December 2026, when this wasn't asked for yet
const LIVE_WORDS = /🔴|\blive\b|stream|directo|en vivo|\bjoin\b|with (viewers|fans)|стрим|powered by liv/i;
export const isStream = ({ t = '', dur = 0, live }) => live !== false && (dur > 3600 || (dur > (live ? 180 : 1200) && LIVE_WORDS.test(t)));
// The games Top uploads can be narrowed to, and how a title says which one it is: the first that fits (null = there's only one)
export const UPLOAD_GAMES = { gilla: /gilla/i, gt: /gorilla\s?tag|\bg\s?tag|gtag/i };

// A new video after a year or more without one (and one in the last 180 days). Returns [the last video before, the first one
// after], or null. videos: the newest ones in v/<id>.json, newest first. A break that's further back isn't in there.
// (Videos that were deleted or made private can't be seen: on the page it's "no public video", never "no video")
export function cameBack(videos, now) {
  const times = (videos || []).map((v) => v?.[2]).filter(Boolean);
  if (!times.length || now - times[0] > 180 * 864e5) return null;
  const k = times.findIndex((t, i) => i && times[i - 1] - t > 365 * 864e5);
  return k < 0 ? null : [times[k], times[k - 1]];
}
// …and for the list of who came back: it's a video about the game that they came back with, and not to say goodbye
export function returned(videos, now) {
  const gap = cameBack(videos, now), since = gap ? videos.filter((v) => v[2] >= gap[1]) : [];
  return since.some((v) => aboutTheGame(v)) && !/\b(final|last|farewell|good ?bye|bye|quit(ting)?|leaving|adi[oó]s|despedida|the end)\b|прощ|последн/i.test(since[0][1]) ? gap : null;
}
// Still uploads (movedOn: marked as stopped, with new videos that are hardly about the game), and not one of the newest titles has
// anything to do with the game, also not in a hashtag
const AROUND_IT = /gdps|layout|hosted by|my part|gauntlet|\bgila\b|in this town|\bterra/i;
export const movedAway = (c, videos) => !!c.movedOn && (videos || []).length >= 5 && !videos.some((v) => aboutTheGame(v) || namesTheGame(v[1]) || AROUND_IT.test(v[1]));
// The mods on the page "who plays which mod": { days, h1, short, why, list: [{ id, name, words }] } (see nowPage in
// scripts/new-lists.mjs). The words are looked for in titles without their hashtags. null = this game has no such page
export const TOPICS = null;
export const topicsOf = (p, now, days) => { const titles = (p?.videos || []).filter((v) => now - v[2] <= days * 864e5); return (TOPICS?.list || []).map((t) => titles.find((v) => t.words.test(v[1].replace(/#\S+/g, ' ')))); };

// Does a video's title name the game, or something in it? (GAME_WORDS_ARE says it on the page)
const GAME_WORDS = /gorilla\s?tag|\bg\s?tag\b|\bgilla/i;
export const GAME_WORDS_ARE = 'Gorilla Tag or Gilla';
// …and not another big game as well (the game's name is a popular hashtag under Lego, Roblox and Clash Royale videos)
const OTHER_GAMES = /clash ?royale|brawl ?stars|minecraft|roblox|fortnite|\bgta ?[56v]?\b|hello ?neighbor|\bosu\b/i;
export const aboutTheGame = ([, title]) => GAME_WORDS.test(title) && !OTHER_GAMES.test(title);
// …and the same for a description, which has to name the game itself
export const namesTheGame = (text) => /gorilla\s?tag|\bg\s?tag\b|\bgilla/i.test(text);
export const aboutAnother = (title) => OTHER_GAMES.test(title);
// Some channels moved on to something else, or never were about the game: at least one in four of the newest videos
// (up to 15 are kept) has to name it. Below that, a channel is still in the tracker and in the other lists.
export const stillAboutIt = (videos) => videos.filter(aboutTheGame).length * 4 >= videos.length;

// ranked: everyone with a subscriber count, biggest first (rankCreators) · profiles: Map of channel id → v/<id>.json
// (uploading "no": the owner marked them Inactive, or the nightly update did)
// Returns a Map of address → the creators on it, biggest first, with only the lists that have enough of them.
export function available(ranked, profiles = new Map(), kept = readKept()) {
  const here = ranked.filter((c) => !gone(c) && !NOT_LISTED.has(c.channelId)), now = Math.max(0, ...ranked.map((c) => c.fetchedAt || 0)), out = new Map();
  const add = (where, least, list) => { if (where && list.length >= least) out.set(where, list); };
  add(TOP_LIST, 10, here);
  add(WATCH_LIST, 20, here.filter((c) => c.uploading !== 'no' && isUploading(c, now) && profiles.get(c.channelId)?.videos?.length));
  // (they need a video about the game from the last 30 days, not just any video: it's the one the page shows)
  // (typical views from fewer than five videos say too little to put a channel above another)
  add(SMALL_LIST, 20, here.filter((c) => { const videos = profiles.get(c.channelId)?.videos; return c.subscribers < 10000 && c.uploading !== 'no' && isUploading(c, now) && c.medianOf >= 5 && videos?.length && stillAboutIt(videos) && videos.some((v) => aboutTheGame(v) && now - v[2] <= 30 * 864e5); }));
  add(GILLA_LIST, 25, here.filter((c) => c.uploading !== 'no' && now - c.lastUploadAt <= 180 * 864e5 && makesGilla(profiles.get(c.channelId))));      // (not the ones that stopped)
  add(STOPPED_LIST, 20, here.filter((c) => c.videoCount > 0 && c.lastUploadAt && now - c.lastUploadAt > 365 * 864e5));
  add(SPANISH_LIST, 10, here.filter(isSpanish));
  add(RUSSIAN_LIST, 10, here.filter(isRussian));
  add(PORTUGUESE_LIST, 15, here.filter(isPortuguese));
  // (only once nearly all channels that could have such a video were gone through: before that the list would be wrong)
  if (kept.ready) { const makers = new Set(kept.videos.map((v) => v.c)); add(VIDEOS_LIST, 5, here.filter((c) => makers.has(c.channelId))); }
  if (NOW_LIST) add(NOW_LIST, 20, here.filter((c) => c.uploading !== 'no' && topicsOf(profiles.get(c.channelId), now, TOPICS.days).some(Boolean)));
  return out;
}

// The other games on channelranks.com, for the last sentence of every page: name, address, top 100, top 100 in Spanish.
// (a list that gets too short leads to the top 100 by itself, see forwardPage in scripts/list-pages.mjs)
const GAMES = [
  ['Geometry Dash', '/geometry-dash/', 'most-subscribed-geometry-dash-youtubers/', 'es/youtubers-de-geometry-dash/'],
  ['Terraria', '/terraria/', 'most-subscribed-terraria-youtubers/', 'es/youtubers-de-terraria/'],
];
export const otherGames = (page = '') => `Other games: ${GAMES.map(([name, at]) => `<a href="${at}${page}">${name} YouTubers</a>`).join(' and ')}.`;
export const OTHER_TOPS = {
  en: `Other games: ${GAMES.map(([name, at, top]) => `<a href="${at}${top}">most subscribed ${name} YouTubers</a>`).join(' and ')}.`,
  es: `Otros juegos: ${GAMES.map(([name, at, , es]) => `<a href="${at}${es}">youtubers de ${name}</a>`).join(' y ')}.`,
  pt: `Outros jogos: ${GAMES.map(([name, at, top]) => `<a href="${at}${top}" hreflang="en">youtubers de ${name}</a>`).join(' e ')} (páginas em inglês).`,
  ru: `Другие игры: ${GAMES.map(([name, at, top]) => `<a href="${at}${top}" hreflang="en">топ ютуберов ${name}</a>`).join(' и ')} (обе страницы на английском).`,
};

// At the bottom of every page with numbers: whose they are, and what is this site's own work
const TERMS = 'https://www.youtube.com/t/terms', PRIVACY = 'https://policies.google.com/privacy';
// YouTube's own logo, linked to YouTube (their rules: as it is, the word at least 20px high). The colours are in creator-page.mjs.
export const ytLogo = (up) => `<a class="ytb" href="https://www.youtube.com/" target="_blank" rel="noopener"><img src="${up}developed-with-youtube.png" width="195" height="24" alt="Developed with YouTube" loading="lazy"></a>`;
export const SOURCE = {
  en: `The numbers come from the YouTube Data API (<a href="${TERMS}">YouTube's terms</a>, <a href="${PRIVACY}">Google's privacy policy</a>). The order and the labels are made here, not by YouTube. By using ChannelRanks you agree to the <a href="/privacy/">privacy policy and terms</a>.`,
  es: `Los números vienen de la API de datos de YouTube (<a href="${TERMS}">condiciones de YouTube</a>, <a href="${PRIVACY}">política de privacidad de Google</a>). El orden y las etiquetas son nuestros, no de YouTube. Al usar ChannelRanks aceptas la <a href="/privacy/" hreflang="en">política de privacidad y las condiciones</a> (en inglés).`,
  pt: `Os números vêm da API de dados do YouTube (<a href="${TERMS}">termos do YouTube</a>, <a href="${PRIVACY}">política de privacidade do Google</a>). A ordem e as etiquetas são nossas, não do YouTube. Ao usar o ChannelRanks, você aceita a <a href="/privacy/" hreflang="en">política de privacidade e os termos</a> (em inglês).`,
  ru: `Данные получены через YouTube Data API (<a href="${TERMS}">условия использования YouTube</a>, <a href="${PRIVACY}">политика конфиденциальности Google</a>). Места в списке и формат каналов определяем мы, а не YouTube. Пользуясь ChannelRanks, вы соглашаетесь с <a href="/privacy/" hreflang="en">политикой конфиденциальности и условиями</a> (на английском).`,
};
