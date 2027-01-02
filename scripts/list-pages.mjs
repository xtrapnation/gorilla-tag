// Lists with an address of their own, for the questions people type into Google and ChatGPT:
//
//   most-subscribed-gorilla-tag-youtubers/   "most subscribed Gorilla Tag YouTubers": the answer in one dated
//                                              sentence, the top 100, the biggest Shorts and long-video channels
//   es/youtubers-de-gorilla-tag/             the same question in Spanish: the biggest Spanish-language channels
//
// The other lists are made in scripts/more-lists.mjs and scripts/new-lists.mjs, with the helpers from here. Which lists there are, and who is on
// them, is in scripts/lists.mjs: every link to a list goes by that.
// scripts/update-stats.mjs writes them every night, with the look and the number formats of the creator pages.
// By hand:  node scripts/creator-page.mjs   (rebuilds these too)

import fs from 'node:fs';
import path from 'node:path';
import { SITE_URL, WEBSITE, TYPE, esc, full, fmtSubs, dateText, newest, rankCreators, pageNames, breadcrumbs, top } from './creator-page.mjs';
import { TOP_LIST, WATCH_LIST, SMALL_LIST, GILLA_LIST, STOPPED_LIST, SPANISH_LIST, RUSSIAN_LIST, VIDEOS_LIST, NOW_LIST, PORTUGUESE_LIST, TOPICS, available, isUploading, SOURCE, ytLogo, OTHER_TOPS } from './lists.mjs';
import { morePages } from './more-lists.mjs';
import { newPages } from './new-lists.mjs';
import { readKept } from './kept.mjs';
// (more-lists.mjs imports this file as well, and is read first: it can use what's exported here inside its functions only)

const SIZE = 100;
const DEVELOPER = 'UCyOG9f8likyOBaPg7RmeUIw';    // the game's own channel: biggest channel, but not a YouTuber like the others
const MAKER = 'UCnGNaXrIYZHJa1S-uQmL01g';        // xtrapnation, who makes this tracker
export const LIST_PAGE_CSS = `
main{max-width:860px}h2{font-size:18px;margin:30px 0 10px}.say{margin:10px 0 18px;font-size:16.5px}h1+.m{margin-top:6px}.in,footer a{color:var(--a)}.in{text-decoration:underline}
table,.list{width:100%;background:var(--s);border:1px solid var(--l);border-radius:12px}table{border-collapse:separate;border-spacing:0;font-variant-numeric:tabular-nums}
th,td{padding:8px 12px;text-align:left;font-weight:500;color:var(--m);white-space:nowrap}thead th{font-size:12.5px;font-weight:700}tbody>*>*{border-top:1px solid var(--l)}
td:first-child,thead th:first-child{width:1%;padding-right:2px;text-align:right}.s{text-align:right}td.s{color:var(--t);font-weight:700}
tbody th{width:99%;white-space:normal}tbody th a{display:flex;align-items:center;gap:11px;color:var(--t);font-weight:700;overflow-wrap:anywhere}tbody th a:hover{color:var(--a)}
img{flex:none;width:36px;height:36px;border-radius:50%;background:var(--s2)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:0 18px}.list{list-style:none;padding:0 14px}.list a{display:flex;gap:10px;padding:8px 0;font-variant-numeric:tabular-nums}.list li+li{border-top:1px solid var(--l)}
.list i{flex:none;width:1.4em;font-style:normal;text-align:right;color:var(--m)}.list b{flex:1;min-width:0;overflow-wrap:anywhere;font-weight:600}.list a:hover b{color:var(--a)}.list span{color:var(--m)}
.two section{display:grid;grid-template-rows:subgrid;grid-row:span 3}.two p{margin-bottom:10px}.list+.m{margin-top:8px}.go{margin:-6px 0 16px}.lists{display:flex;flex-wrap:wrap;gap:0 20px;list-style:none;padding:0}.lists a{display:block;padding:7px 0;color:var(--a);text-decoration:underline}
p+p{margin-top:10px}.btns{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}
@media(max-width:620px){.two{grid-template-columns:1fr}.x{display:none}th,td{padding:8px 9px}td:first-child,thead th:first-child{padding-left:10px}h1{font-size:23px}}
@media(max-width:380px){th,td{padding:8px 6px}tbody th a{gap:8px;font-size:14px}tbody img{width:28px;height:28px}}`;

// ── For every list page ───────────────────────────────────
// 14.2M → "14.2 million". Smaller ones, which only a very short list gets to, are written out.
export const inWords = (n, word) => (n >= 999.5e3 ? fmtSubs(n).replace('M', ` ${word}`) : full(n));
export const picture = (c, i) => (c.avatar ? `<img src="${esc(c.avatar.replace(/=s\d+-(.*)$/, '=s88-$1-l80'))}" alt="" width="36" height="36"${i < 10 ? '' : ' loading="lazy"'} decoding="async" referrerpolicy="no-referrer">` : '');

// The table: place, channel, one number (subscribers, or what "main" gives), then the columns "cells" gives as HTML.
// link: a creator's own page, from here. Phones only have room for the first three columns: the others are hidden there,
// except the ones in "keep" (0 = the first one after the number). Those have the class k, to give them a look.
// table() and rows() need the same keep.
const side = (keep, i) => (keep.includes(i) ? 'k' : 'x');
export function rows(list, link, cells = () => [], { keep = [], main = (c) => fmtSubs(c.subscribers) } = {}) {
  return list.map((c, i) => `<tr><td>${i + 1}</td><th scope="row"><a href="${esc(link(c))}">${picture(c, i)}${esc(c.name)}</a></th><td class="s">${main(c)}</td>${cells(c).map((x, k) => `<td class="${side(keep, k)}">${x}</td>`).join('')}</tr>`).join('\n');
}
export const table = (heads, body, { keep = [] } = {}) => `<table><thead><tr>${heads.map((h, i) => `<th scope="col"${i === 2 ? ' class="s"' : i > 2 ? ` class="${side(keep, i - 3)}"` : ''}>${h}</th>`).join('')}</tr></thead><tbody>
${body}
</tbody></table>`;
export const shortList = (list, link) => `<ol class="list">${list.map((c, i) => `<li><a href="${esc(link(c))}"><i>${i + 1}</i><b>${esc(c.name)}</b><span>${fmtSubs(c.subscribers)}</span></a></li>`).join('\n')}</ol>`;
// What the page is, for search engines. The list itself is in the table, so only its length is in here.
export const data = ({ title, url, at, lang, count, ordered = true }) => ({ '@type': 'CollectionPage', '@id': url, url, name: title, isPartOf: WEBSITE, inLanguage: lang, dateModified: new Date(at).toISOString().slice(0, 10),
  mainEntity: { '@type': 'ItemList', name: title, numberOfItems: count, itemListOrder: ordered ? 'https://schema.org/ItemListOrderDescending' : undefined } });

// ── Links between the lists ───────────────────────────────
// Every list: its address, the language it's in, its short name in the tracker's footer, and its name on the other lists
const LISTS = [
  [TOP_LIST, 'en', 'Top 100 most subscribed Gorilla Tag YouTubers', { en: 'Top 100 most subscribed Gorilla Tag YouTubers', es: 'Top 100 mundial de youtubers de Gorilla Tag', ru: 'Топ-100 ютуберов Gorilla Tag в мире', pt: 'Top 100 mundial de youtubers de Gorilla Tag' }],
  [VIDEOS_LIST, 'en', 'Most viewed videos', { en: 'Most viewed Gorilla Tag videos of all time', es: 'Los videos de Gorilla Tag más vistos', ru: 'Самые просматриваемые видео по Gorilla Tag', pt: 'Os vídeos de Gorilla Tag mais vistos' }],
  [NOW_LIST, 'en', TOPICS?.short, { en: TOPICS?.h1, es: TOPICS?.es, ru: TOPICS?.ru, pt: TOPICS?.pt }],
  [WATCH_LIST, 'en', 'YouTubers to watch', { en: 'Gorilla Tag YouTubers to watch', es: 'Youtubers de Gorilla Tag para ver ahora', ru: 'Каких ютуберов Gorilla Tag смотреть', pt: 'Youtubers de Gorilla Tag para ver agora' }],
  [SMALL_LIST, 'en', 'Small YouTubers', { en: 'Small Gorilla Tag YouTubers to watch', es: 'Youtubers pequeños de Gorilla Tag', ru: 'Небольшие каналы по Gorilla Tag', pt: 'Youtubers pequenos de Gorilla Tag' }],
  [GILLA_LIST, 'en', 'Gilla YouTubers', { en: 'Gilla YouTubers', es: 'Youtubers de Gilla', ru: 'Ютуберы, снимающие Gilla', pt: 'Youtubers de Gilla' }],
  [STOPPED_LIST, 'en', 'Who stopped or came back', { en: 'Gorilla Tag YouTubers who stopped or came back', es: 'Youtubers de Gorilla Tag que dejaron de subir videos o volvieron', ru: 'Ютуберы Gorilla Tag, которые перестали выпускать видео или вернулись', pt: 'Youtubers de Gorilla Tag que pararam ou voltaram a postar' }],
  [SPANISH_LIST, 'es', 'En español', { en: 'Youtubers de Gorilla Tag en español', es: 'Youtubers de Gorilla Tag en español', ru: 'Испаноязычные ютуберы Gorilla Tag', pt: 'Youtubers de Gorilla Tag em espanhol' }],
  [PORTUGUESE_LIST, 'pt', 'Em português', { en: 'Youtubers de Gorilla Tag em português', es: 'Youtubers de Gorilla Tag en portugués', ru: 'Португалоязычные ютуберы Gorilla Tag', pt: 'Youtubers de Gorilla Tag em português' }],
  [RUSSIAN_LIST, 'ru', 'На русском', { en: 'Русскоязычные ютуберы Gorilla Tag', es: 'Youtubers rusoparlantes de Gorilla Tag', ru: 'Русскоязычные ютуберы Gorilla Tag', pt: 'Youtubers de Gorilla Tag em russo' }],
];
const MORE = { en: 'More lists', es: 'Más listas', ru: 'Другие списки', pt: 'Mais listas' };
const PAGE_IN = { es: { en: 'en inglés', ru: 'en ruso', pt: 'en portugués' }, ru: { en: 'на английском', es: 'на испанском', pt: 'на португальском' }, pt: { en: 'em inglês', es: 'em espanhol', ru: 'em russo' } };
// "More lists": the other lists there are. here: the address of the page it's on · lang: the language of that page.
// English pages name a list in its own language, the others say which language it's in.
export function otherLists(lists, up, here, lang = 'en') {
  const links = LISTS.filter(([where]) => where !== here && lists.has(where)).map(([where, its, , name]) => `<li><a href="${up}${where}"${its === lang ? '' : ` hreflang="${its}"${lang === 'en' ? ` lang="${its}"` : ''}`}>${name[lang]}${PAGE_IN[lang]?.[its] && !/en portugués|em (espanhol|russo)$/.test(name[lang]) ? ` (${PAGE_IN[lang][its]})` : ''}</a></li>`);
  return links.length ? `<h2>${MORE[lang]}</h2>\n<ul class="lists">${links.join('\n')}</ul>` : '';
}
// The links in the footer of the tracker (index.html, between the LISTS markers)
export const listLinks = (lists) => LISTS.filter(([where]) => lists.has(where)).map(([where, its, name]) => `<a href="${where}"${its === 'en' ? '' : ` hreflang="${its}" lang="${its}"`}>${name}</a>`).join('');

// ── The two biggest questions ─────────────────────────────
// ranked: everyone, biggest first · names: their pages (pageNames) · lists: what available() in lists.mjs found
const who = (c) => `<b>${esc(c.name)}</b>`;

export function mostSubscribedPage({ ranked, names, lists }) {
  const here = lists.get(TOP_LIST), list = here.slice(0, SIZE), at = newest(ranked), url = SITE_URL + TOP_LIST, up = '../', link = (c) => `${up}c/${names.get(c.channelId)}`, all = full(ranked.length);
  const title = `Top ${list.length} Most Subscribed Gorilla Tag YouTubers (${new Date(at).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })})`, name = `Top ${list.length} most subscribed Gorilla Tag YouTubers`;
  const desc = `Leaderboard of the ${list.length} most subscribed Gorilla Tag YouTubers, updated every night: ${list.slice(0, 3).map((c, i) => `${i + 1}. ${c.name} (${fmtSubs(c.subscribers)})`).join(', ')}. With Shorts or longform, language and last upload.`;
  const million = (c) => inWords(c.subscribers, 'million'), developer = (l) => l[0].channelId === DEVELOPER;
  const [a, b, c] = developer(list) ? list.slice(1) : list, date = dateText(at, 'en-US', 'long');
  const say = developer(list)
    ? `As of ${date}, the most subscribed Gorilla Tag channel is ${who(list[0])}, run by the game's developer, with ${million(list[0])} subscribers. The most subscribed Gorilla Tag YouTuber after that is ${who(a)} with ${million(a)}, followed by ${who(b)} (${million(b)}) and ${who(c)} (${million(c)}).`
    : `As of ${date}, the most subscribed Gorilla Tag YouTuber is ${who(a)} with ${million(a)} subscribers, followed by ${who(b)} (${million(b)}) and ${who(c)} (${million(c)}).`;
  // the ten biggest of each type, with the answer in a sentence
  const types = [['shorts', 'Shorts channel', 'Shorts channels', here.filter((x) => x.type === 'shorts')], ['long', 'channel for long videos', 'channels for long videos', here.filter((x) => x.type !== 'shorts')]].filter(([, , , l]) => l.length > 3);
  const tens = types.map(([id, kind, kinds, l]) => {
    const [x, y, z] = developer(l) ? l.slice(1) : l;
    return `<section><h2 id="${id}">Most subscribed Gorilla Tag ${kinds}</h2>
<p>${developer(l) ? `After ${who(l[0])}, the channel of the game's developer, the` : 'The'} most subscribed Gorilla Tag ${kind} is ${who(x)} with ${million(x)} subscribers, ahead of ${who(y)} and ${who(z)}.</p>
${shortList(l.slice(0, 10), link)}</section>`;
  });
  const maker = here.findIndex((x) => x.channelId === MAKER);
  const ld = [data({ title, url, at, lang: 'en', count: list.length }), breadcrumbs(['Most subscribed', url])];
  return `${top({ title, short: name, desc, url, type: 'website', ld, css: LIST_PAGE_CSS, total: ranked.length, page: 'top list', up })}<h1>${name}</h1>
<p class="say">${say}</p>
<p class="go">Or go to: ${[...types.map(([id, , kinds]) => `<a class="in" href="#${id}">${kinds}</a>`), lists.has(WATCH_LIST) && `<a class="in" href="${up}${WATCH_LIST}">YouTubers to watch now</a>`, lists.has(GILLA_LIST) && `<a class="in" href="${up}${GILLA_LIST}">Gilla YouTubers</a>`].filter(Boolean).join(', ')}.</p>
${table(['#', 'Channel', 'Subscribers', 'Type', 'Language', 'Last upload'], rows(list, link, (x) => [TYPE[x.type] || TYPE.regular, esc((x.language || 'English').trim()), x.lastUploadAt ? dateText(x.lastUploadAt) : '—']))}
<div class="two">${tens.join('\n')}</div>
<h2>How this list works</h2>
<p>This leaderboard has the ${list.length} biggest of the ${all} GTag YouTubers in the tracker, by subscribers. A channel is tracked when Gorilla Tag or Gilla is most of what it uploads, or what it became known for; ones that have stopped stay on the list. Shorts or Longform is the kind of video that got a channel most of its recent views.</p>
<p>The first list was mostly put together by a script that looks at what a channel uploads. New channels come from a weekly YouTube search and from visitors, and a person decides about each one. Is somebody missing? <a class="in" href="${up}#suggest">Suggest a channel</a>.</p>
<p>The numbers come from YouTube every night. YouTube rounds subscriber counts, so channels that are close together can swap places.</p>
<p>The tracker is made by <a class="in" href="https://www.youtube.com/channel/${MAKER}">xtrapnation</a> and Claude${maker < 0 ? '' : `. xtrapnation's own channel is ${maker < SIZE ? 'on this list' : 'in the tracker'} too, ranked by the same numbers as everybody else`}. Not affiliated with the game's developer or YouTube.</p>
<p class="btns"><a class="btn p" href="${up}">Open the tracker<span aria-hidden="true"> →</span></a><a class="btn" href="${up}c/">All ${all} creators</a></p>
${otherLists(lists, up, TOP_LIST)}
<footer>${ytLogo(up)}${SOURCE.en} Visits are counted without personal data: <a href="${up}#what-we-count">what we count</a>. ${OTHER_TOPS.en}</footer>
</main></body></html>
`;
}

// In Spanish from top to bottom, except the pages it links to: those say (en inglés). And one line in English, for
// whoever asked Google in English: it leads to the same creators in the tracker. Numbers and dates the way Latin
// America writes them (4.86 M), like YouTube there.
export function spanishPage({ ranked, names, lists }) {
  const ours = lists.get(SPANISH_LIST), world = lists.get(TOP_LIST), list = ours.slice(0, SIZE), at = newest(ranked), url = SITE_URL + SPANISH_LIST, up = '../../', link = (c) => `${up}c/${names.get(c.channelId)}`;
  const title = 'Youtubers de Gorilla Tag en español con más suscriptores', million = (c) => inWords(c.subscribers, 'millones');
  const desc = `Los ${list.length} youtubers de Gorilla Tag en español con más suscriptores: ${list.slice(0, 3).map((c, i) => `${i + 1}. ${c.name} (${fmtSubs(c.subscribers)})`).join(', ')}. También los que siguen subiendo videos. Lista actualizada cada noche.`;
  const date = dateText(at, 'es-419', 'long'), [a, b, c] = list, first = world[0], place = world.indexOf(a) + 1;
  // still there: a video in the last 30 days, and not one the owner marked because it stopped making videos of this game
  const active = ours.filter((x) => isUploading(x, at) && x.uploading !== 'no').slice(0, 10);
  const ld = [data({ title, url, at, lang: 'es', count: list.length }), breadcrumbs(['Youtubers de Gorilla Tag', url])];
  const TIPO = { shorts: 'Shorts', regular: 'Videos largos' };
  return `${top({ title, short: title, desc, url, type: 'website', ld, css: LIST_PAGE_CSS, total: ranked.length, page: 'spanish', up, lang: 'es', intro: `Suscriptores, vistas y crecimiento de ${full(ranked.length)} youtubers de Gorilla Tag. Se actualiza cada noche.` })}<h1>${title}</h1>
<p class="m" lang="en">In English: <a class="in" href="${up}?lang=spanish">all Spanish-language Gorilla Tag YouTubers in the tracker</a>.</p>
<p class="say">Al ${date}, el youtuber de Gorilla Tag en español con más suscriptores es ${who(a)}, con ${million(a)}. Le siguen ${who(b)} (${million(b)}) y ${who(c)} (${million(c)}). ${place === 1 ? `${who(a)} también es el número 1 del mundo.` : `En todo el mundo, el canal de Gorilla Tag con más suscriptores es ${who(first)}${first.channelId === DEVELOPER ? ', del desarrollador del juego' : ''}, con ${million(first)}; ${who(a)} está en el puesto ${full(place)}.`}</p>
${active.length > 2 ? '<p class="go">¿Buscas canales activos? Mira <a class="in" href="#activos">los más grandes que siguen subiendo videos</a>.</p>\n' : ''}${table(['#', 'Canal', 'Suscriptores', 'Tipo', 'Último video'], rows(list, link, (x) => [TIPO[x.type] || TIPO.regular, x.lastUploadAt ? dateText(x.lastUploadAt, 'es-419') : '—']))}
<div class="two">${active.length > 2 ? `<section><h2 id="activos">Los ${active.length} más grandes que siguen subiendo videos</h2>
<p>Canales en español que subieron algún video en los últimos 30 días.</p>
${shortList(active, link)}</section>
` : ''}<section><h2>Los 10 canales de Gorilla Tag más grandes del mundo</h2>
<p>En todos los idiomas. La lista completa: <a class="in" href="${up}${TOP_LIST}" hreflang="en">top 100 mundial</a> (en inglés).</p>
${shortList(world.slice(0, 10), link)}</section></div>
<p class="m">Las páginas de los canales están en inglés.</p>
<h2>Cómo funciona esta lista</h2>
<p>El tracker sigue a ${full(ranked.length)} canales de Gorilla Tag, y ${full(ours.length)} de ellos son en español. “En español” se refiere al idioma de los videos, no al país de quien los hace. Un canal entra en la lista si la mayor parte de lo que sube es de Gorilla Tag o Gilla, o si se hizo conocido por eso; los que ya no suben videos siguen en ella.</p>
<p>Los números se actualizan cada noche con datos de YouTube. YouTube redondea los suscriptores, así que dos canales con números muy parecidos pueden cambiar de lugar.</p>
<p>¿Falta alguien? <a class="in" href="${up}#suggest" hreflang="en">Sugiere un canal</a> (en inglés).</p>
<p class="btns"><a class="btn p" href="${up}" hreflang="en">Abrir el tracker (en inglés)</a></p>
${otherLists(lists, up, SPANISH_LIST, 'es')}
<footer>${ytLogo(up)}${SOURCE.es} Contamos las visitas sin datos personales: <a href="${up}#what-we-count" hreflang="en">qué contamos</a> (en inglés). ${OTHER_TOPS.es}</footer>
</main></body></html>
`;
}

// ── All pages ─────────────────────────────────────────────
// A list that no longer has enough creators: its page sends visitors on to the top 100, and search engines drop it
const FORWARD = {
  en: ['Gorilla Tag YouTubers', 'The most subscribed Gorilla Tag YouTubers', ''],
  es: ['Youtubers de Gorilla Tag', 'Los youtubers de Gorilla Tag con más suscriptores', ' (en inglés)'],
  ru: ['Ютуберы Gorilla Tag', 'Ютуберы Gorilla Tag с наибольшим числом подписчиков', ' (на английском)'],
  pt: ['Youtubers de Gorilla Tag', 'Os youtubers de Gorilla Tag com mais inscritos', ' (em inglês)'],
};
function forwardPage(where, lang) {
  const [title, text, note] = FORWARD[lang], to = '../'.repeat(where.split('/').length - 1) + TOP_LIST;
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<title>${title}</title>
<meta name="robots" content="noindex">
<meta name="viewport" content="width=device-width, initial-scale=1">
<!-- Not enough creators for this list right now. As soon as there are, scripts/list-pages.mjs writes it here again. -->
<meta http-equiv="refresh" content="0; url=${to}">
</head>
<body><p><a href="${to}">${text}</a>${note}</p></body>
</html>
`;
}

// Writes every list into the site's folder. profiles: Map of channel id → what v/<channel id>.json has.
// Returns [{ path, changed }] for the sitemap.
export function writeListPages(site, creators, profiles = new Map()) {
  const ranked = rankCreators(creators), names = pageNames(ranked), kept = readKept(), lists = available(ranked.filter((c) => names.has(c.channelId)), profiles, kept), ctx = { ranked, names, lists, profiles, kept }, out = [];
  const fileOf = (where) => path.join(site, where, 'index.html'), read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
  const write = (where, html) => {
    const file = fileOf(where), old = read(file);
    if (old !== html) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, html); }
    out.push({ path: where, changed: old !== html });
  };
  if (lists.has(TOP_LIST)) write(TOP_LIST, mostSubscribedPage(ctx));
  if (lists.has(SPANISH_LIST)) write(SPANISH_LIST, spanishPage(ctx));
  for (const [where, html] of [...morePages(ctx), ...newPages(ctx)]) write(where, html);
  const made = new Set(out.map((p) => p.path)), known = [...profiles.values()].some((p) => p?.videos?.length);
  // (some lists are made from the profiles: when those couldn't be read, their pages stay as they are)
  if (made.has(TOP_LIST)) for (const [where, lang] of LISTS) {
    if (!where || made.has(where) || (!known && [WATCH_LIST, SMALL_LIST, GILLA_LIST, NOW_LIST].includes(where))) continue;
    const old = read(fileOf(where));
    if (old && !/http-equiv="refresh"/.test(old)) { fs.writeFileSync(fileOf(where), forwardPage(where, lang)); console.log(`${where}: not enough creators any more, it goes to the top list now`); }
  }
  console.log(`Lists of creators: ${out.length} (${out.filter((x) => x.changed).length} changed)`);
  return out;
}
