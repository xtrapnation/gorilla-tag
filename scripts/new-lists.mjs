// The newest lists with an address of their own (their addresses, and who is on them: scripts/lists.mjs):
//
//   most viewed     the most watched videos of all time, long ones and Shorts apart (read by scripts/most-viewed.mjs)
//   playing now     who plays which mod, by the titles of their newest videos (Terraria only, TOPICS in scripts/lists.mjs)
//   portuguese      the biggest Portuguese-language channels, in Portuguese
//
// scripts/list-pages.mjs writes them every night together with its own. These files import each other, so nothing from
// there may be used here before a function is called.

import { SITE_URL, esc, full, fmtN, fmtSubs, dateText, newest, breadcrumbs, top } from './creator-page.mjs';
import { LIST_PAGE_CSS, rows, table, data, otherLists } from './list-pages.mjs';
import { VIDEO_CSS, UNDER_CSS, ending, videoCell, withVideo, inARow } from './more-lists.mjs';
import { VIDEOS_LIST, NOW_LIST, PORTUGUESE_LIST, TOP_LIST, TOPICS, topicsOf, isUploading, SOURCE, ytLogo, OTHER_TOPS, NOT_LISTED } from './lists.mjs';
import { SHOWN, isShort } from './kept.mjs';

const SIZE = 100, EACH = 25;
const who = (c) => `<b>${esc(c.name)}</b>`;
const watch = (id) => `https://www.youtube.com/watch?v=${esc(id)}`;

// ── Most viewed videos ────────────────────────────────────
const VIEWED_CSS = `
.most th{padding-right:6px}.most tbody th a{display:inline;font-weight:700}.most tbody th a:hover{text-decoration:underline}.most tbody th span{display:block;margin-top:2px;font-size:13.5px;font-weight:500}.most tbody th span a{font-weight:600;color:var(--m)}
@media(max-width:620px){.most tbody th a{display:inline-block;padding:3px 0}.most tbody th span{margin-top:0}}`;
export function viewedPage({ ranked, names, lists, kept }) {
  const byId = new Map(ranked.map((c) => [c.channelId, c])), url = SITE_URL + VIDEOS_LIST, up = '../', all = kept.videos.filter((v) => names.has(v.c) && byId.has(v.c) && !NOT_LISTED.has(v.c));
  const long = all.filter((v) => !isShort(v)).slice(0, SHOWN), shorts = all.filter(isShort).slice(0, SHOWN), at = Math.min(...[...long, ...shorts].map((v) => v.read));
  if (!long.length || !shorts.length) return null;
  const h1 = 'Most viewed Gorilla Tag videos of all time', title = `Top ${long.length} Most Viewed Gorilla Tag Videos of All Time`, by = (v) => byId.get(v.c);
  const desc = `The most watched Gorilla Tag videos ever, long videos and Shorts (up to 3 minutes) apart, with their views on ${dateText(at)}. Number 1: a video by ${by(long[0]).name} with ${fmtN(long[0].views)} views.`;
  const list = (id, heading, videos) => `<h2 id="${id}">${heading}</h2>
<table class="most"><thead><tr><th scope="col">#</th><th scope="col">Video</th><th scope="col" class="s">Views</th></tr></thead><tbody>
${videos.map((v, i) => `<tr><td>${i + 1}</td><th scope="row"><a href="${watch(v.v)}">${esc(v.t)}</a><span><a href="${up}c/${esc(names.get(v.c))}">${esc(by(v).name)}</a> · ${dateText(v.at)}</span></th><td class="s">${fmtN(v.views)}</td></tr>`).join('\n')}
</tbody></table>
`;
  const ld = [data({ title, url, at, lang: 'en', count: long.length + shorts.length }), breadcrumbs(['Most viewed videos', url])];
  return `${top({ title, short: h1, desc, url, type: 'website', ld, css: LIST_PAGE_CSS + VIEWED_CSS, total: ranked.length, page: 'most viewed', up })}<h1>${h1}</h1>
<p class="say">As of ${dateText(at, 'en-US', 'long')}, the most viewed long Gorilla Tag video in this tracker has ${full(long[0].views)} views: one by ${who(by(long[0]))}, from ${new Date(long[0].at).getUTCFullYear()}. The most viewed one of up to 3 minutes has ${full(shorts[0].views)}, by ${who(by(shorts[0]))}.</p>
<p class="go">Two lists: <a class="in" href="#long">long videos</a> and <a class="in" href="#shorts">videos up to 3 minutes</a>, such as Shorts.</p>
${list('long', 'Long videos', long)}${list('shorts', 'Shorts and other videos up to 3 minutes', shorts)}<h2>How this list works</h2>
<p>These are videos of the ${full(ranked.length)} creators in the tracker. We went through everything a channel ever uploaded, for ${kept.all ? 'all' : 'nearly all'} channels with enough views to have a video on this list. A hit by somebody who isn't in the tracker is missing.</p>
<p>A video is here when its title names Gorilla Tag, or when it's from a channel about the game and the title or the description has something to do with it. Videos that name Gilla aren't here: that's a game of its own. The views are YouTube's own count, read again every night. A video that was deleted or made private leaves the list by itself after a few days.</p>
${ending({ up, total: ranked.length, lists, here: VIDEOS_LIST })}`;
}

// ── Who plays which mod ───────────────────────────────────
// A list for every mod in TOPICS (scripts/lists.mjs); a channel can be on several. It doesn't say how many channels there are:
// that would be a statistic of our own over several channels, and YouTube's rules don't allow those.
export function nowPage({ ranked, names, lists, profiles }) {
  const at = newest(ranked), url = SITE_URL + NOW_LIST, up = '../', link = (c) => `${up}c/${names.get(c.channelId)}`, { days, list: topics, h1, why } = TOPICS;
  const here = ranked.filter((c) => names.has(c.channelId) && !(c.goneChecks >= 2) && !NOT_LISTED.has(c.channelId)).map((c) => ({ c, on: topicsOf(profiles.get(c.channelId), at, days) }));
  const groups = topics.map((t, k) => ({ ...t, list: here.filter((x) => x.on[k]).slice(0, EACH).map((x) => ({ c: x.c, video: x.on[k] })) })).filter((g) => g.list.length >= 5);
  if (!groups.length) return null;
  const biggest = (g, n) => g.list.slice(0, n).map((x) => x.c), part = (g) => `<h2 id="${g.id}">${esc(g.name)} YouTubers</h2>
<p>${g.note ? `${g.note} ` : ''}The biggest channels with a new video about it: ${inARow(biggest(g, 3).map(who))}.</p>
${withVideo('Newest video about it', g.list.map((x) => x.c), link, (c) => { const l = (c.language || 'English').trim(); return videoCell(g.list.find((x) => x.c === c).video, /^english$/i.test(l) ? '' : ` · ${esc(l)}`); })}
`;
  const title = `${h1}: ${groups.slice(0, 2).map((g) => g.name).join(' and ')}`;
  const desc = `YouTubers with new videos about Gorilla Tag mods: ${groups.map((g) => `${g.name} (${biggest(g, 2).map((c) => c.name).join(', ')})`).join(', ')}. Each with a new video, updated every night.`;
  const ld = [data({ title: h1, url, at, lang: 'en', count: groups.reduce((n, g) => n + g.list.length, 0), ordered: false }), breadcrumbs([h1, url])];
  return `${top({ title: `${title} (${new Date(at).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })})`, short: h1, desc, url, type: 'website', ld, css: LIST_PAGE_CSS + VIDEO_CSS + UNDER_CSS + '\nh2+p{margin-bottom:10px}', total: ranked.length, page: 'playing now', up })}<h1>${h1}</h1>
<p class="say">Channels that named ${inARow(groups.map((g) => `<b>${esc(g.name)}</b>`), 'or')} in the title of a video from the ${days} days before ${dateText(at, 'en-US', 'long')}, each with its newest one.</p>
<p class="go">Go to: ${groups.map((g) => `<a class="in" href="#${g.id}">${esc(g.name)}</a>`).join(', ')}.</p>
${groups.map(part).join('')}<h2>How this list works</h2>
<p>${why} We look at the newest videos of every channel, up to 15, and only at the ones from the last ${days} days. A list has at most ${EACH} channels, and the order is by subscribers, so it says who is big, not who is best or plays it most. The makers of a mod can be on its list too.</p>
<p>Hashtags don't count, because many channels put the same ones under every video. Nor do words in the video itself: we only see the title. A channel leaves a list by itself when its videos about the subject get older than ${days} days.</p>
${ending({ up, total: ranked.length, lists, here: NOW_LIST })}`;
}

// ── Portuguese ────────────────────────────────────────────
// In Portuguese from top to bottom (the way it's written in Brazil), except the pages it links to: those say (em inglês).
// By language, not by country. Numbers and dates the way YouTube writes them there (405 mil, 1,34 mi).
export function portuguesePage({ ranked, names, lists }, ours) {
  const list = ours.slice(0, SIZE), at = newest(ranked), url = SITE_URL + PORTUGUESE_LIST, up = '../../', link = (c) => `${up}c/${names.get(c.channelId)}`, [a, ...more] = list.slice(0, 3);
  const subs = (n) => n.toLocaleString('pt-BR', n < 1000 ? {} : { notation: 'compact', minimumSignificantDigits: 3, maximumSignificantDigits: 3 }).replace(/\s/g, ' '), num = (n) => n.toLocaleString('pt-BR'), dia = (t, m) => dateText(t, 'pt-BR', m).replace(/^1 de/, '1º de');
  const title = 'Youtubers de Gorilla Tag em português com mais inscritos', date = dia(at, 'long'), FORMAT = { shorts: 'Shorts', regular: 'Vídeos longos' };
  const desc = `Os ${list.length} maiores youtubers de Gorilla Tag em português, por número de inscritos: ${list.slice(0, 3).map((c, i) => `${i + 1}. ${c.name} (${subs(c.subscribers)})`).join(', ')}. Lista atualizada todas as noites.`;
  const active = ours.filter((c) => isUploading(c, at)).slice(0, 10), world = lists.get(TOP_LIST) || ranked;
  const ol = (l) => `<ol class="list">${l.map((c, i) => `<li><a href="${esc(link(c))}" hreflang="en"><i>${i + 1}</i><b>${esc(c.name)}</b><span>${subs(c.subscribers)}</span></a></li>`).join('\n')}</ol>`;
  const ld = [data({ title, url, at, lang: 'pt-BR', count: list.length }), breadcrumbs(['Youtubers em português', url])];
  return `${top({ title, short: title, desc, url, type: 'website', ld, css: LIST_PAGE_CSS, total: ranked.length, page: 'portuguese', up, lang: 'pt-BR', intro: `Inscritos, visualizações e crescimento de ${num(ranked.length)} youtubers de Gorilla Tag. Atualizado todas as noites.` })}<h1>${title}</h1>
<p class="m" lang="en">In English: <a class="in" href="${up}?lang=portuguese">all Portuguese-language Gorilla Tag YouTubers in the tracker</a>.</p>
<p class="say">Em ${date}, o maior youtuber de Gorilla Tag em português é ${who(a)}, com ${subs(a.subscribers)}${a.subscribers >= 999500 ? ' de' : ''} inscritos.${more.length > 1 ? ` Depois vêm ${inARow(more.map((c) => `${who(c)} (${subs(c.subscribers)})`), 'e')}.` : ''} Entre os canais de todos os idiomas, o maior é ${who(world[0])}, com ${subs(world[0].subscribers)}.</p>
${active.length > 2 ? '<p class="go">Procura canais ativos? Veja <a class="in" href="#ativos">os maiores que continuam postando vídeos</a>.</p>\n' : ''}${table(['#', 'Canal', 'Inscritos', 'Tipo', 'Último vídeo'], rows(list, link, (c) => [FORMAT[c.type] || FORMAT.regular, c.lastUploadAt ? dia(c.lastUploadAt) : '—'], { main: (c) => subs(c.subscribers) }))}
<div class="two">${active.length > 2 ? `<section><h2 id="ativos">Os ${active.length} maiores que continuam postando</h2>
<p>Canais em português com vídeo novo nos últimos 30 dias.</p>
${ol(active)}</section>
` : ''}<section><h2>Os 10 maiores canais do mundo</h2>
<p>Em todos os idiomas. A lista completa: <a class="in" href="${up}${TOP_LIST}" hreflang="en">top 100 mundial</a> (em inglês).</p>
${ol(world.slice(0, 10))}</section></div>
<p class="m">As páginas dos canais estão em inglês.</p>
<h2>Como funciona esta lista</h2>
<p>O tracker acompanha ${num(ranked.length)} canais de Gorilla Tag, e ${num(ours.length)} deles são em português. O que conta é o idioma dos vídeos, não o país de quem faz. Um canal entra na lista quando a maior parte dos vídeos é de Gorilla Tag, ou quando ficou conhecido por isso. Canais que pararam de postar continuam na lista.</p>
<p>Os números vêm do YouTube e são atualizados todas as noites. O YouTube arredonda o número de inscritos, então canais de tamanho parecido podem trocar de lugar.</p>
<p>Falta alguém? <a class="in" href="${up}#suggest" hreflang="en">Sugira um canal</a> (em inglês).</p>
<p class="btns"><a class="btn p" href="${up}" hreflang="en">Abrir o tracker (em inglês)</a></p>
${otherLists(lists, up, PORTUGUESE_LIST, 'pt')}
<footer>${ytLogo(up)}${SOURCE.pt} As visitas são contadas sem dados pessoais: <a href="${up}#what-we-count" hreflang="en">o que contamos</a> (em inglês). ${OTHER_TOPS.pt}</footer>
</main></body></html>
`;
}

// Like morePages in scripts/more-lists.mjs: [[address, html], …]
export function newPages(ctx) {
  return [[VIDEOS_LIST, viewedPage], [NOW_LIST, nowPage], [PORTUGUESE_LIST, portuguesePage]].flatMap(([where, page]) => {
    const list = (where && ctx.lists.get(where) || []).filter((c) => ctx.names.has(c.channelId)), html = list.length ? page(ctx, list) : null;
    return html ? [[where, html]] : [];
  });
}
