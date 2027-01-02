// More lists with an address of their own (their addresses, and who is on them: scripts/lists.mjs):
//
//   to watch      the biggest channels that uploaded in the last 30 days, with a new video about the game: 25 with
//                 long videos and 25 with Shorts
//   small         active channels under 10,000 subscribers whose new videos get the most views, in the same two kinds
//   gilla         the biggest YouTubers making Gilla videos (Gorilla Tag only)
//   stopped       the biggest channels whose last video is more than a year old, and the month it's from. Also the ones that
//                 made a new video after a year or more, and the ones that still upload, but nothing about the game
//   russian       the biggest Russian-language channels, in Russian
//
// scripts/list-pages.mjs writes them every night together with its own. The two files import each other, so nothing
// from there may be used here before a function is called.

import { SITE_URL, esc, full, fmtN, fmtSubs, dateText, newest, breadcrumbs, top, OWN, TYPE } from './creator-page.mjs';
import { LIST_PAGE_CSS, inWords, rows, table, data, otherLists } from './list-pages.mjs';
import { WATCH_LIST, GILLA_LIST, STOPPED_LIST, RUSSIAN_LIST, SOURCE, ytLogo, OTHER_TOPS, SMALL_LIST, GAME_WORDS_ARE, NOT_LISTED, aboutTheGame, stillAboutIt, aboutGilla, isUploading, returned, movedAway } from './lists.mjs';

const SIZE = 100, WATCH_SIZE = 25, STOPPED_SIZE = 50;

// What's in the column k (a video, or the date of the last one) goes under the channel's name on phones
export const VIDEO_CSS = `
tbody th{width:42%}td.k{width:57%;white-space:normal;font-size:14px;line-height:1.4}.k a{color:var(--a);overflow-wrap:anywhere}.k a:hover{text-decoration:underline}.k span{display:block;font-size:13px;margin-top:2px}`, UNDER_CSS = `
@media(max-width:620px){tr{display:grid;grid-template-columns:40px 1fr auto}.k a{display:inline-block;padding:4px 0}.k span{margin-top:-2px}td:first-child,thead th:first-child,tbody th{width:auto}tbody td{padding-top:15px}tbody th{padding-bottom:2px}tr .k{grid-column:2/4;width:auto;border:0;padding:2px 9px 11px 56px}thead th{padding-bottom:0}thead .k{padding-left:9px}}
@media(max-width:380px){tr{grid-template-columns:38px 1fr auto}tbody td{padding-top:11px}tr .k{padding:2px 6px 11px 42px}thead .k{padding-left:6px}}`;

const who = (c) => `<b>${esc(c.name)}</b>`;
const month = (at) => new Date(at).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
// "A (1), B (2) and C (3)", also when there are only one or two
export const inARow = (items, and = 'and') => (items.length > 1 ? `${items.slice(0, -1).join(', ')} ${and} ${items.at(-1)}` : items.join(''));
// The two lists with a video: it's the first column after the subscribers, and stays on phones
const VIDEO = { keep: [0] };
export const withVideo = (heading, list, link, cell) => table(['#', 'Channel', 'Subscribers', heading], rows(list, link, (c) => [cell(c)], VIDEO), VIDEO);
export const videoCell = ([id, title, at], extra = '') => `<a href="https://www.youtube.com/watch?v=${esc(id)}">${esc(title)}</a><span>${dateText(at)}${extra}</span>`;

// Under every list in English
export const ending = ({ up, total, lists, here, missing = true }) => `${missing ? `<p>Is somebody missing? <a class="in" href="${up}#suggest">Suggest a channel</a>.</p>
` : ''}<p class="btns"><a class="btn p" href="${up}">Open the tracker<span aria-hidden="true"> →</span></a><a class="btn" href="${up}c/">All ${full(total)} creators</a></p>
${otherLists(lists, up, here, 'en')}
<footer>${ytLogo(up)}${SOURCE.en} YouTube rounds subscriber counts. Visits are counted without personal data: <a href="${up}#what-we-count">what we count</a>. ${OTHER_TOPS.en}</footer>
</main></body></html>
`;

// ── To watch ──────────────────────────────────────────────
// The video to show: the newest one that names the game, if there is one from the last 30 days
const pick = (videos, at) => videos.find((v) => aboutTheGame(v) && at - v[2] <= 30 * 864e5) || videos[0];

export function watchPage({ ranked, names, lists, profiles }, uploading) {
  const videos = (c) => profiles.get(c.channelId).videos, at = newest(ranked), url = SITE_URL + WATCH_LIST, up = '../', link = (c) => `${up}c/${names.get(c.channelId)}`;
  const list = uploading.filter((c) => stillAboutIt(videos(c))), shorts = list.filter((c) => c.type === 'shorts').slice(0, WATCH_SIZE), long = list.filter((c) => c.type !== 'shorts').slice(0, WATCH_SIZE);
  if (!shorts.length && !long.length) return null;
  const h1 = 'Gorilla Tag YouTubers to watch right now', title = `${h1} (${month(at)})`;
  const desc = `Gorilla Tag YouTubers who uploaded in the last 30 days, biggest first, each with a new video. Long videos: ${long.slice(0, 3).map((c) => c.name).join(', ')}. Shorts: ${shorts.slice(0, 3).map((c) => c.name).join(', ')}.`;
  const biggest = (l) => l.find((c) => !OWN[c.channelId]), first = [[biggest(long), 'for long videos'], [biggest(shorts), 'for Shorts']].filter(([c]) => c).map(([c, what]) => `${who(c)} ${what} (${inWords(c.subscribers, 'million')} subscribers)`);
  const part = (id, heading, channels) => (channels.length ? `<h2 id="${id}">${heading}</h2>
${withVideo('New video', channels, link, (c) => { const language = (c.language || 'English').trim(); return videoCell(pick(videos(c), at), /^english$/i.test(language) ? '' : ` · ${esc(language)}`); })}
` : '');
  const ld = [data({ title, url, at, lang: 'en', count: long.length + shorts.length, ordered: false }), breadcrumbs(['YouTubers to watch', url])];
  return `${top({ title, short: h1, desc, url, type: 'website', ld, css: LIST_PAGE_CSS + VIDEO_CSS + UNDER_CSS, total: ranked.length, page: 'to watch', up })}<h1>${h1}</h1>
<p class="say">As of ${dateText(at, 'en-US', 'long')}, the biggest Gorilla Tag YouTuber${first.length > 1 ? 's' : ''} still active ${first.length > 1 ? 'are' : 'is'} ${inARow(first)}. Everyone below uploaded in the last 30 days. Videos about Gilla count too. The order is by subscribers, not our opinion.</p>
${first.length > 1 ? '<p class="go">Two lists: <a class="in" href="#long">channels with long videos</a> and <a class="in" href="#shorts">Shorts channels</a>.</p>\n' : ''}${part('long', 'Channels with long videos', long)}${part('shorts', 'Shorts channels', shorts)}<h2>How this list works</h2>
<p>These are the ${WATCH_SIZE} biggest channels of each kind that uploaded in the last 30 days and are still about the game: at least one in four of their newest videos has ${GAME_WORDS_ARE} in the title, and no other big game. The video shown is the newest one that names the game, if there is one from the last 30 days. A channel that stops uploading leaves the list by itself.</p>
<p>It goes by subscribers only, so it says who is big and uploading, not who is best. Smaller channels can be just as much fun: ${lists.has(SMALL_LIST) ? `see <a class="in" href="${up}${SMALL_LIST}">small Gorilla Tag YouTubers to watch</a>` : 'they are all in the tracker'}.</p>
${ending({ up, total: ranked.length, lists, here: WATCH_LIST })}`;
}

// ── Small ones to watch ───────────────────────────────────
// By the typical views of the newest videos: with so few subscribers, those say little about who is watched
export function smallPage({ ranked, names, lists, profiles }, few) {
  const videos = (c) => profiles.get(c.channelId).videos, at = newest(ranked), url = SITE_URL + SMALL_LIST, up = '../', link = (c) => `${up}c/${names.get(c.channelId)}`;
  const list = [...few].sort((a, b) => b.medianViews - a.medianViews), shorts = list.filter((c) => c.type === 'shorts').slice(0, WATCH_SIZE), long = list.filter((c) => c.type !== 'shorts').slice(0, WATCH_SIZE);
  const h1 = 'Small Gorilla Tag YouTubers to watch', title = `${h1} (${month(at)})`;
  const some = (kind, l) => (l.length ? ` ${kind}: ${l.slice(0, 3).map((c) => c.name).join(', ')}.` : '');
  const desc = `Gorilla Tag YouTubers with fewer than 10,000 subscribers whose new videos get the most views, each with a new video.${some('Long videos', long)}${some('Shorts', shorts)}`;
  const part = (id, heading, channels) => (channels.length ? `<h2 id="${id}">${heading}</h2>
${withVideo('New video', channels, link, (c) => videoCell(videos(c).find(aboutTheGame), ` · typically ${fmtN(c.medianViews)} views`))}
` : '');
  const ld = [data({ title, url, at, lang: 'en', count: long.length + shorts.length, ordered: false }), breadcrumbs(['Small YouTubers to watch', url])];
  return `${top({ title, short: h1, desc, url, type: 'website', ld, css: LIST_PAGE_CSS + VIDEO_CSS + UNDER_CSS, total: ranked.length, page: 'small', up })}<h1>${h1}</h1>
<p class="say">${full(few.length)} Gorilla Tag YouTubers with fewer than 10,000 subscribers fit the rules below, such as a video about the game from the last 30 days. These are the ones whose new videos get the most views.</p>
${long.length && shorts.length ? '<p class="go">Two lists: <a class="in" href="#long">channels with long videos</a> and <a class="in" href="#shorts">Shorts channels</a>.</p>\n' : ''}${part('long', 'Channels with long videos', long)}${part('shorts', 'Shorts channels', shorts)}<h2>How this list works</h2>
<p>A channel is about the game when at least one in four of its newest videos has ${GAME_WORDS_ARE} in the title, and no other big game. It also needs such a video from the last 30 days: the newest one is shown. Channels marked Inactive in the tracker aren't here, and neither are the ones that belong to a game and not to a YouTuber.</p>
<p>The order is by typical views: the middle value of a channel's newest videos, up to ten. Only videos that are at least two days and at most 180 days old count, and a channel needs five of them. These are the first ${WATCH_SIZE} of each kind. A channel that reaches 10,000 subscribers, or stops making videos about the game, leaves the list by itself.</p>
<p>Do you make Gorilla Tag videos yourself? <a class="in" href="${up}#suggest">Suggest your channel</a>.</p>
${ending({ up, total: ranked.length, lists, here: SMALL_LIST, missing: false })}`;
}

// ── Gilla ─────────────────────────────────────────────────
// (says nothing about who makes Gilla, and never how many Gilla videos a channel has)
export function gillaPage({ ranked, names, lists, profiles }, makers) {
  const list = makers.slice(0, SIZE), at = newest(ranked), url = SITE_URL + GILLA_LIST, up = '../', link = (c) => `${up}c/${names.get(c.channelId)}`, [a, ...more] = list.slice(0, 3);
  const h1 = 'Biggest Gilla YouTubers', title = `${h1} (${month(at)})`, million = (c) => inWords(c.subscribers, 'million');
  const desc = `The ${list.length} biggest Gorilla Tag YouTubers making Gilla videos, updated every night: ${list.slice(0, 3).map((c, i) => `${i + 1}. ${c.name} (${fmtSubs(c.subscribers)})`).join(', ')}. With their newest Gilla video.`;
  const ld = [data({ title, url, at, lang: 'en', count: list.length }), breadcrumbs(['Gilla YouTubers', url])];
  return `${top({ title, short: h1, desc, url, type: 'website', ld, css: LIST_PAGE_CSS + VIDEO_CSS + UNDER_CSS, total: ranked.length, page: 'gilla', up })}<h1>${h1}</h1>
<p class="say">As of ${dateText(at, 'en-US', 'long')}, the most subscribed Gorilla Tag YouTuber making Gilla videos is ${who(a)} with ${million(a)} subscribers${more.length ? `, followed by ${inARow(more.map((c) => `${who(c)} (${million(c)})`))}` : ''}.</p>
${withVideo('Newest Gilla video', list, link, (c) => videoCell(profiles.get(c.channelId).videos.find(aboutGilla)))}
<h2>How this list works</h2>
<p>Gilla (or Gilla VR) is a virtual reality game that many Gorilla Tag YouTubers play as well. These are the ${list.length} biggest channels with Gilla in the title of at least three of their newest videos; hashtags don't count. A channel that moves on to other games leaves the list by itself.</p>
<p>The order is by subscribers, and those are for the whole channel, not only for its Gilla videos. It says who is biggest, not who is best.</p>
${ending({ up, total: ranked.length, lists, here: GILLA_LIST })}`;
}

// ── Stopped uploading ─────────────────────────────────────
// (only the date: never why somebody stopped, and nothing about their life. We don't know, and it's not ours to say.)
export function stoppedPage({ ranked, names, lists, profiles }, stopped) {
  const list = stopped.filter((c) => !OWN[c.channelId]).slice(0, STOPPED_SIZE), at = newest(ranked), url = SITE_URL + STOPPED_LIST, up = '../', link = (c) => `${up}c/${names.get(c.channelId)}`, [a, ...more] = list.slice(0, 3);
  // month and year are enough, and a full date would leave too little room for the names on phones
  const last = (c) => new Date(c.lastUploadAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const when = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }), others = ranked.filter((c) => names.has(c.channelId) && !OWN[c.channelId] && !NOT_LISTED.has(c.channelId) && !(c.goneChecks >= 2));
  const videos = (c) => profiles?.get(c.channelId)?.videos, back = others.map((c) => [c, returned(videos(c), at)]).filter(([, b]) => b), breaks = new Map(back), again = back.map(([c]) => c).slice(0, 25), moved = others.filter((c) => movedAway(c, videos(c))).slice(0, 25);
  const h1 = 'Gorilla Tag YouTubers who stopped uploading', title = `Gorilla Tag YouTubers Who Quit${again.length > 2 ? ', Stopped or Came Back' : ' or Stopped Uploading'}`;
  const desc = `The biggest Gorilla Tag YouTubers without a new video for a year or more, and when their last one was: ${list.slice(0, 3).map((c) => `${c.name} (${last(c)})`).join(', ')}.`;
  const ld = [data({ title, url, at, lang: 'en', count: list.length }), breadcrumbs(['Who stopped uploading', url])];
  return `${top({ title, short: h1, desc, url, type: 'website', ld, css: LIST_PAGE_CSS + UNDER_CSS + '\nh2+p{margin-bottom:10px}', total: ranked.length, page: 'stopped', up })}<h1>${h1}</h1>
<p class="say">As of ${dateText(at, 'en-US', 'long')}, the biggest Gorilla Tag channel that stopped uploading is ${who(a)}, with ${inWords(a.subscribers, 'million')} subscribers: its last video is from ${month(a.lastUploadAt)}.${more.length ? ` After that come${more.length > 1 ? '' : 's'} ${inARow(more.map((c) => `${who(c)} (${month(c.lastUploadAt)})`))}.` : ''} No channel in the first list has a new video from the last year. Some are second channels of people who still upload.</p>
${again.length > 2 || moved.length > 4 ? `<p class="go">Or go to: ${[again.length > 2 && '<a class="in" href="#back">who came back</a>', moved.length > 4 && '<a class="in" href="#moved">who uploads without naming the game</a>'].filter(Boolean).join(', ')}.</p>\n` : ''}${table(['#', 'Channel', 'Subscribers', 'Last video', 'Type'], rows(list, link, (c) => [last(c), TYPE[c.type] || TYPE.regular], { keep: [0] }), { keep: [0] })}
${again.length > 2 ? `<h2 id="back">A new video after a year or more</h2>
<p>These went at least a year without a new public video, and then uploaded about Gorilla Tag or Gilla again. The biggest is ${who(again[0])}: nothing new after ${month(breaks.get(again[0])[0])}, and a new video in ${month(breaks.get(again[0])[1])}.</p>
${table(['#', 'Channel', 'Subscribers', 'Silent', 'Last video'], rows(again, link, (c) => [breaks.get(c).map(when).join(' to '), last(c)], { keep: [0] }), { keep: [0] })}
` : ''}${moved.length > 4 ? `<h2 id="moved">Still uploading, without Gorilla Tag or Gilla in the titles</h2>
<p>These channels became known for Gorilla Tag or Gilla, or used to make videos about them. They uploaded in the last 28 days, but none of their newest titles, up to 15, names them. We only see titles, so a video can still be about one of them.</p>
${table(['#', 'Channel', 'Subscribers', 'Last video', 'Type'], rows(moved, link, (c) => [last(c), TYPE[c.type] || TYPE.regular], { keep: [0] }), { keep: [0] })}
` : ''}<h2>How this list works</h2>
<p>The first list has the ${list.length} biggest Gorilla Tag YouTubers in the tracker whose newest public video is more than a year old. We only see the date. Whether somebody quit for good, is taking a break or went on with another channel, we can't tell.</p>
${again.length > 2 ? '<p>The ones with a new video had it in the last 180 days, about the game, with a gap of more than a year among the newest videos that can still be seen. Videos that were deleted or hidden since then look like a gap too.</p>\n' : ''}<p>A channel that uploads again leaves the first list by itself. Quiet channels are checked once a week, so that can take a few days.</p>
${ending({ up, total: ranked.length, lists, here: STOPPED_LIST })}`;
}

// ── Russian ───────────────────────────────────────────────
// In Russian from top to bottom, except the pages it links to: those say (на английском), and one line in English, as on
// the Spanish page. People type the name of the game in Cyrillic too, so that is in here as well.
// Numbers and dates the way YouTube writes them in Russian (943 тыс., 1,20 млн). By language, not by country.
// "каналов: 69" and not "69 каналов": so no word has to change its ending with the number.
export function russianPage({ ranked, names, lists }, ours) {
  const list = ours.slice(0, SIZE), at = newest(ranked), url = SITE_URL + RUSSIAN_LIST, up = '../../', link = (c) => `${up}c/${names.get(c.channelId)}`, [a, ...more] = list.slice(0, 3);
  const subs = (n) => n.toLocaleString('ru-RU', n < 1000 ? {} : { notation: 'compact', minimumSignificantDigits: 3, maximumSignificantDigits: 3 }), num = (n) => n.toLocaleString('ru-RU', { useGrouping: 'always' });
  const title = 'Русскоязычные ютуберы Gorilla Tag (Горилла Таг): топ', h1 = 'Русскоязычные ютуберы Gorilla Tag: топ по подписчикам', date = dateText(at, 'ru-RU', 'long').replace(/\sг\.$/, ' года');
  const desc = `Топ русскоязычных ютуберов Gorilla Tag (Горилла Таг) по числу подписчиков, обновляется каждую ночь: ${list.slice(0, 3).map((c, i) => `${i + 1}. ${c.name} — ${subs(c.subscribers)}`).join(', ')}`;
  const ld = [data({ title, url, at, lang: 'ru', count: list.length }), breadcrumbs(['Русскоязычные ютуберы Gorilla Tag', url])];
  const FORMAT = { shorts: 'Shorts', regular: 'Длинные видео' }, active = ours.filter((c) => isUploading(c, at) && c.uploading !== 'no').slice(0, 10);
  return `${top({ title, short: h1, desc, url, type: 'website', ld, css: LIST_PAGE_CSS, total: ranked.length, page: 'russian', up, lang: 'ru', intro: `Подписчики, просмотры и их прирост у ютуберов Gorilla Tag. Каналов в трекере: ${num(ranked.length)}. Обновляется каждую ночь.` })}<h1>${h1}</h1>
<p class="m" lang="en">In English: <a class="in" href="${up}?lang=russian">all Russian-language Gorilla Tag YouTubers in the tracker</a>.</p>
<p class="say">По данным на ${date} самый популярный русскоязычный ютубер Gorilla Tag (Горилла Таг) — ${who(a)} (${subs(a.subscribers)} подписчиков).${more.length > 1 ? ` Дальше идут ${inARow(more.map((c) => `${who(c)} (${subs(c.subscribers)})`), 'и')}.` : ''} Среди каналов на всех языках больше всего подписчиков у ${who(ranked[0])} (${subs(ranked[0].subscribers)}).</p>
${active.length > 2 ? `<p class="go">Самые крупные каналы, на которых за последние 30 дней выходили новые видео: ${inARow(active.map(who), 'и')}.</p>\n` : ''}${table(['№', 'Канал', 'Подписчики', 'Формат', 'Последнее видео'], rows(list, link, (c) => [FORMAT[c.type] || FORMAT.regular, c.lastUploadAt ? dateText(c.lastUploadAt, 'ru-RU') : '—'], { main: (c) => subs(c.subscribers) }))}
<h2>Топ-10 каналов по Gorilla Tag в мире</h2>
<ol class="list">${ranked.slice(0, 10).map((c, i) => `<li><a href="${esc(link(c))}" hreflang="en"><i>${i + 1}</i><b>${esc(c.name)}</b><span>${subs(c.subscribers)}</span></a></li>`).join('\n')}</ol>
<p class="m">Страницы каналов — на английском.</p>
<h2>Как составлен этот список</h2>
<p>Каналов по Горилла Таг (Gorilla Tag) в трекере: ${num(ranked.length)}, в том числе на русском языке — ${num(ours.length)}. Важен язык видео, а не страна автора. Канал попадает в список, если большинство его видео посвящено Gorilla Tag или Gilla либо если он стал известен благодаря этим играм. Каналы, на которых больше не выходят видео, тоже остаются в списке. Данные берутся с YouTube и обновляются каждую ночь. YouTube округляет число подписчиков, поэтому близкие по размеру каналы могут меняться местами.</p>
<p>Кого-то не хватает? <a class="in" href="${up}#suggest" hreflang="en">Предложите канал</a> (на английском).</p>
<p class="btns"><a class="btn p" href="${up}" hreflang="en">Открыть трекер (на английском)</a></p>
${otherLists(lists, up, RUSSIAN_LIST, 'ru')}
<footer>${ytLogo(up)}${SOURCE.ru} Посещения считаются без персональных данных: <a href="${up}#what-we-count" hreflang="en">что мы считаем</a> (на английском). ${OTHER_TOPS.ru}</footer>
</main></body></html>
`;
}

// ctx: { ranked: everyone, biggest first · names: pageNames(ranked) · lists: available(…) · profiles }.
// Returns [[address, html], …], only for the lists this game has and that have enough creators.
export function morePages(ctx) {
  return [[WATCH_LIST, watchPage], [SMALL_LIST, smallPage], [GILLA_LIST, gillaPage], [STOPPED_LIST, stoppedPage], [RUSSIAN_LIST, russianPage]].flatMap(([where, page]) => {
    const list = (where && ctx.lists.get(where) || []).filter((c) => ctx.names.has(c.channelId)), html = list.length ? page(ctx, list) : null;
    return html ? [[where, html]] : [];
  });
}
