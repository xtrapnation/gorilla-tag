// This site is the Geometry Dash tracker's code with another game in it. This script makes it: it copies the code from
// a checkout of xtrapnation/geometry-dash and changes what's different here. Run it again to bring over improvements
// made there. It never touches the lists (backups/, data/, v/, c/), the pictures or the readme.
//
//   node tools/from-gd.mjs ../gd-tracker-repo
//
// Every change has to fit exactly: when the other site's code has moved on and one doesn't, the script stops and says
// which. At the end it looks for leftovers of the other game.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), FROM = path.resolve(process.argv[2] || path.join(HERE, '../gd-tracker-repo'));
const VERSION = '1.3.0';           // the ?v= behind the site's own files: raise it with every change to css/ or js/
const read = (f) => fs.readFileSync(path.join(FROM, f), 'utf8').replace(/\r\n/g, '\n');
const mine = (f) => { try { return fs.readFileSync(path.join(HERE, f), 'utf8').replace(/\r\n/g, '\n'); } catch { return ''; } };

// ── What's different ──────────────────────────────────────
const UPDATES = `const UPDATES = [
  { version: '1.3', date: '2027-01-02', text: 'The list starts higher on the page, above all on phones. Growth columns say which period they show, and gains and losses have arrows instead of many colours. "Updated" at the top also says when the next numbers come. The tracker has the game\\'s own logo.' },
  { version: '1.2', date: '2026-12-25', text: 'Every day has a new game: who has more subscribers? Favourites start with their newest videos, can be taken to another device with a link, and show when somebody uploaded since you last looked. A creator, two creators side by side or your favourites become a picture to post. A creator\\'s window shows similar channels and the next milestone, and links to a creator open faster. Top uploads shows one video per creator, no live streams, and has a switch between Gorilla Tag and Gilla. New lists: small YouTubers to watch, and YouTubers who stopped uploading. On phones a window closes when you pull it down.' },
  { version: '1.1', date: '2026-12-25', text: 'Now with 1,300+ creators. Top uploads shows big pictures, and a creator opens with their videos first. Compare and Favourites suggest creators to start with. Search copes with typing mistakes. On phones the search box comes first and all filters are behind one button. There is a button to the Geometry Dash tracker. Graphs show the last 7 or 28 days. The tracker has a new name and logo.' },
  { version: '1.0', date: '2026-12-23', text: 'The Gorilla Tag tracker is here: subscribers, views, daily growth, rankings, top uploads, compare and milestones. Channels that make Gilla videos are in it too.' },
];`;

// Is it a Gorilla Tag video? (scripts/discover.mjs) Gilla counts as well: its own game, with much the same YouTubers and viewers.
const WORDS = `const STRONG_WORDS = new RegExp([
  'gor+il+a+s?[\\\\s._-]*t+a+g', 'goril+at+a?g', '\\\\bg[\\\\s._-]?tag\\\\b', 'gtag', '#gt\\\\b', '\\\\bgilla', 'gillavr', '#?another ?axiom', 'shiny ?rocks?\\\\b', 'finger ?painter', 'ghost ?codes?\\\\b',
  '\\\\bdaisy ?09\\\\b', '\\\\bj3vu\\\\b', '\\\\bpbbv\\\\b', '\\\\becho ?ghost', 'гор+ил+а\\\\s*т[аэ]г', 'ゴリラ\\\\s?タグ', '고릴라\\\\s?태그',
].join('|'), 'i');
// Words that only count on a channel that's about the game anyway…
const GTag = new RegExp([
  '\\\\bmonk(e|es|ey|eys)\\\\b', '\\\\bgorillas?\\\\b', '\\\\bapes?\\\\b', '\\\\bgt\\\\b', 'ghosts?\\\\b', '\\\\bvr\\\\b', 'quest ?[23]', '\\\\bcomp\\\\b', 'juk(e|es|ing|ed)\\\\b', 'branch', 'wall ?(run|walk|climb)', 'pinch ?climb', 'cosmetics?\\\\b', '\\\\bmod(s|ded|der|ders|ding| menu)?\\\\b',
  'long ?arms', 'lob+(y|ies)', 'infection', 'lava ?monke', 'monkeyes?', 'fan ?games?', '\\\\bcodes?\\\\b', 'private ?server', '\\\\bhackers?\\\\b', '\\\\btag(ged|ging|ger)?\\\\b', 'forest map', 'city map', 'canyons?', 'basement', '\\\\bcasuals?\\\\b', '\\\\bfans?\\\\b',
].join('|'), 'i');
// …and not in a video about one of the other VR games these channels play
const OTHER_GAMES = /animal ?company|scary ?baboon|orion ?drift|blade ?(and|&|n) ?sorcery|bonelab|boneworks|beat ?saber|i am (a )?(cat|monkey|security)|big ?scary|\\byeeps\\b|vr ?chat|rec ?room|pavlov|contractors|job ?sim|capuchin|\\bpenguin ?paradise|ug ?vr|\\bfortnite\\b|minecraft|roblox|among ?us|geometry ?dash|steal a brainrot/i;
// A title that names one of those games and not this one, whatever tags and hashtags come with it
const aboutAnother = (title) => { const says = title.replace(/#[^\\s#]+/g, ' '); return OTHER_GAMES.test(says) && !STRONG_WORDS.test(says); };
// "gtag" is also what Google calls its own tag for websites
const GOOGLES_TAG = /tag ?manager|google ?(analytics|ads|tag)|gtag\\.js/i;`;
const SEARCHES = `const SEARCHES = [
  ['gorilla tag', ''], ['gorilla tag vr', ''], ['gorilla tag shorts', ''], ['gtag', ''], ['gorilla tag funny', ''], ['gorilla tag update', ''],
  ['gorilla tag comp', ''], ['gilla', ''], ['gilla vr', ''], ['gorilla tag español', 'es'], ['gorilla tag português', 'pt'],
];`;

const COLOURS = [['#29c2ee', '#ff8a3d'], ['#6ad8f7', '#ffb27d'], ['#03202b', '#2b1200'], ['#066c91', '#a83a00'], ['#055a78', '#8a2f00'],
  ['rgba(41, 194, 238', 'rgba(255, 138, 61'], ['rgba(41,194,238', 'rgba(255,138,61'], ['rgba(9, 145, 192', 'rgba(224, 98, 20']];
const TEXT = [
  ['most-subscribed-geometry-dash-youtubers', 'most-subscribed-gorilla-tag-youtubers'], ['youtubers-de-geometry-dash', 'youtubers-de-gorilla-tag'],
  ['geometry-dash-youtubers-to-watch', 'gorilla-tag-youtubers-to-watch'], ['geometry-dash-youtubers-who-stopped', 'gorilla-tag-youtubers-who-stopped'], ['small-geometry-dash-youtubers', 'small-gorilla-tag-youtubers'], ['most-viewed-geometry-dash-videos', 'most-viewed-gorilla-tag-videos'], ['geometry-dash-mod-youtubers', 'gorilla-tag-mod-youtubers'], ['youtubery-geometry-dash', 'youtubery-gorilla-tag'],
  ['channelranks.com/geometry-dash', 'channelranks.com/gorilla-tag'], ['/geometry-dash/', '/gorilla-tag/'], ['\\/geometry-dash\\/', '\\/gorilla-tag\\/'], ['Geometry Dash', 'Gorilla Tag'], ['Геометри Даш', 'Горилла Таг'],
  ['gd-tracker-v2-', 'gtag-tracker-'], ['gd-favs', 'gtag-favs'], ['gd-compact', 'gtag-compact'], ['gd-hidecols', 'gtag-hidecols'], ['gd-showcols', 'gtag-showcols'], ['gd-sugg', 'gtag-sugg'], ['gd-game', 'gtag-game'],
  ['`gd-youtubers-', '`gtag-youtubers-'], ['`gd-tracker-$', '`gtag-tracker-$'], [/\bGD\b/g, 'GTag'],
];   // (the theme, the owner's sign-in and the visitor's number are the same on all of channelranks.com: gd-theme, gd-owner, gd-vid, gd-notrack, …)
// file → [[find, replace, how many times (1 when left out)], …], done before the changes above
const FILES = {
  'index.html': [
    [/(id="version-txt">)v[\d.]+/, (m, a) => `${a}v${/version: '([\d.]+)'/.exec(UPDATES)[1]}`],      // (js/app.js writes the same)
    // (the nightly update keeps the number right, in both trackers)
    [/for [\d,]+\+? Geometry Dash YouTubers/g, () => `for ${/for ([\d,]+\+?) Gorilla Tag (?:and Gilla )?YouTubers/.exec(mine('index.html'))?.[1] || '1,300+'} Geometry Dash and Gilla YouTubers`, 3],
    ['"alternateName":"ChannelRanks GD"', '"alternateName":["ChannelRanks GTag","ChannelRanks GT"]'],
    ['placeholder="e.g. RobTopGames"', 'placeholder="e.g. Gorilla Tag VR"'], ['placeholder="https://www.youtube.com/@RobTopGames"', 'placeholder="https://www.youtube.com/@_GorillaTagVR"'],
    ['<a href="/">Other games</a>', '<a href="{other-path}">{other-name} tracker</a>\n      <span class="sep" aria-hidden="true">•</span>\n      <a href="/terraria/">Terraria tracker</a>'],
    ['href="/" aria-label="Other games" title="YouTubers of other games on ChannelRanks"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg><span class="og-l">Other games</span><span class="og-s">Games</span></a>', 'href="{other-path}" aria-label="{other-name} YouTubers" title="Another game: {other-name} YouTubers"><img src="{other-path}logo-96.png?v=4" width="20" height="20" alt=""><span class="og-l">{other-name}</span><span class="og-s">{other-short}</span></a>'],
    // (the sentence is GD's, only its links are different here)
    ['">top 100</a> or <a href="c/">all creators</a>.', '">top 100</a>, <a href="gilla-youtubers/">Gilla YouTubers</a>, <a href="geometry-dash-youtubers-to-watch/">YouTubers to watch</a> or <a href="c/">all creators</a>.'],
    [/(<div class="seg" id="up-kind"[^\n]*\n)/, (m, a) => `${a}      <div class="seg" id="up-game" role="group" aria-label="Game" hidden><button class="on" data-g="" aria-pressed="true">All</button><button data-g="gt" aria-pressed="false">Gorilla Tag</button><button data-g="gilla" aria-pressed="false">Gilla</button></div>\n`],
    ['that mostly make Geometry Dash videos.', 'that mostly make Gorilla Tag videos (Gilla counts too).'], [/\?v=1\.\d+(\.\d+)?/g, `?v=${VERSION}`, 0],
  ],
  '404.html': [],
  'css/site.css': [], 'css/admin.css': [],
  'js/core.js': [
    ["doc: 'tracker/data',        ", "doc: 'games/gorilla-tag',   "], ["quotaOthers: [['Gorilla Tag', '/gorilla-tag/", "quotaOthers: [['{other-name}', '{other-path}"], [/historyStart: '[\d-]+',/, () => `historyStart: '${/historyStart: '([\d-]+)'/.exec(mine('js/core.js'))?.[1] || '2026-12-24'}',`],
    [/const UPDATES = \[\n[\s\S]*?\n\];/, () => UPDATES],
  ],
  'js/public.js': [['${FS_ROOT}/suggestions?', '${FS_URL}/suggestions?']],
  'js/admin.js': [['Saved in tracker/data → reviewDismissed', 'Saved in games/gorilla-tag → reviewDismissed'], ['const SUGGESTIONS = `${FS_ROOT}/suggestions`;', 'const SUGGESTIONS = `${FS_URL}/suggestions`;'],
    ["LAND_GAMES[game] || 'Geometry Dash'", "LAND_GAMES[game] || '{other-name}'"], ["[['/gorilla-tag/', 'Gorilla Tag'], ", "[['{other-path}', '{other-name}'], "]],
  'js/creator.js': [["['var(--accent)', 'var(--gold)', 'var(--rose)', 'var(--text)']", "['var(--accent)', 'var(--t-big)', 'var(--t-mega)', 'var(--text)']"]],
  'js/visits.js': [
    // one visitor count for all of channelranks.com; the first page says which game it was
    ['const x = { r: visitSource(), l: land,', "const x = { r: visitSource(), l: `gt ${land}`,"], ["|| 'creators');\n    let z", "|| 'creators');     // (at most 16 characters with the \"gt \" in front)\n    let z"],
  ],
  'js/data.js': [
    // the very first day, which the other tracker doesn't have any more
    ['It needs ${w} days of daily snapshots.', "It needs ${w === 1 ? 'two nights' : `${w} days`} of daily snapshots."],
    ["${overdue ? '' : `<span class=\"pn-meter\">", "${overdue || w === 1 ? '' : `<span class=\"pn-meter\">"],
    ['    <button class="btn sm" type="button" data-win-switch="1">Show 24h</button>`;', '    ${w === 1 ? \'\' : \'<button class="btn sm" type="button" data-win-switch="1">Show 24h</button>\'}`;'],
  ],
  'js/app.js': [], 'js/game.js': [], 'js/charts.js': [], 'js/list.js': [], 'js/milestones-page.js': [], 'js/milestones.js': [], 'js/overview.js': [], 'js/pack.js': [], 'js/share.js': [],
  'scripts/creator-page.mjs': [['newest titles name Geometry Dash or something in it', 'newest titles name Geometry Dash or Gilla']], 'scripts/site-data.mjs': [], 'scripts/indexnow.mjs': [],
  'scripts/clean-history.mjs': [], 'scripts/units.mjs': [], 'scripts/kept.mjs': [], 'scripts/most-viewed.mjs': [], 'scripts/new-lists.mjs': [["The views are YouTube's own count", "Videos that name Gilla aren't here: that's a game of its own. The views are YouTube's own count"]], 'scripts/tests/new-lists.test.mjs': [],
  'scripts/game.mjs': [],
  'scripts/lists.mjs': [
    ['/geometry\\s?dash/i.test(text)', '/gorilla\\s?tag|\\bg\\s?tag\\b|\\bgilla/i.test(text)'],
    [/const GAMES = \[\n[\s\S]*?\n\];/, () => "const GAMES = [\n  ['{other-name}', '{other-path}', '{other-list}/', '{other-es}/'],\n  ['Terraria', '/terraria/', 'most-subscribed-terraria-youtubers/', 'es/youtubers-de-terraria/'],\n];"],
    ["WATCH_LIST = '',", "WATCH_LIST = 'geometry-dash-youtubers-to-watch/',"], [/^\/\/ \(WATCH_LIST and .*\n/m, ''],
    ["SMALL_LIST = '';", "SMALL_LIST = 'small-geometry-dash-youtubers/';"],
    ["GILLA_LIST = '';", "GILLA_LIST = 'gilla-youtubers/';"],
    [/const GAME_WORDS = .*\nexport const GAME_WORDS_ARE = .*/, () => "const GAME_WORDS = /gorilla\\s?tag|\\bg\\s?tag\\b|\\bgilla/i;\nexport const GAME_WORDS_ARE = 'Gorilla Tag or Gilla';"],
    // (a title that names both counts as Gilla: "gorilla tag" is a hashtag under most of its videos)
    ['UPLOAD_GAMES = null;', 'UPLOAD_GAMES = { gilla: /gilla/i, gt: /gorilla\\s?tag|\\bg\\s?tag|gtag/i };'],
  ],
  'scripts/more-lists.mjs': [
    ['and then uploaded about Geometry Dash again.', 'and then uploaded about Geometry Dash or Gilla again.'], ['Still uploading, without Geometry Dash in the titles', 'Still uploading, without Geometry Dash or Gilla in the titles'],
    ['became known for Geometry Dash, or used to make videos about it.', 'became known for Geometry Dash or Gilla, or used to make videos about them.'], ['names it or something in it. We only see titles, so a video can still be about the game.', 'names them. We only see titles, so a video can still be about one of them.'],
    ['Everyone below uploaded in the last 30 days.', 'Everyone below uploaded in the last 30 days. Videos about Gilla count too.'],
    ['посвящено Geometry Dash или если он стал известен благодаря этой игре', 'посвящено Gorilla Tag или Gilla либо если он стал известен благодаря этим играм'],
  ],
  'scripts/list-pages.mjs': [
    ['when Geometry Dash is most of what it uploads', 'when Gorilla Tag or Gilla is most of what it uploads'], ['lo que sube es de Geometry Dash,', 'lo que sube es de Gorilla Tag o Gilla,'],
    ["const DEVELOPER = 'UCz_yk8mDSAnxJq0ar66L4sw';    // RobTopGames, who makes the game", "const DEVELOPER = 'UCyOG9f8likyOBaPg7RmeUIw';    // the game's own channel"], ["page: 'most subscribed'", "page: 'top list'"],
  ],
  'scripts/update-stats.mjs': [["process.env.FS_DOC || 'tracker/data'", "process.env.FS_DOC || 'games/gorilla-tag'"], ['Firestore tracker/data      the', 'Firestore games/gorilla-tag the'], ['(default tracker/data)', '(default games/gorilla-tag)']],
  'scripts/discover.mjs': [
    [/const GD = new RegExp\(\[\n[\s\S]*?\]\.join\('\|'\), 'i'\);\nconst GD_STRONG = new RegExp\(\[\n[\s\S]*?\]\.join\('\|'\), 'i'\);/, () => WORDS],
    ['// ── Is it a GD channel? (same rules as the December 2026 import) ──', '// ── Is it a GD channel? (scripts/import.mjs goes by the same rules) ──'], ['the big December 2026 import was', 'the first import was (scripts/import.mjs)'],
    ["    title: v.snippet?.title || '', at:", "    about: (v.snippet?.description || '').slice(0, 600), title: v.snippet?.title || '', at:"],
    [/const nameGD = .*;/, () => "const nameGD = /gorilla|g[\\s_-]?tag|gilla|monke|\\bgt\\b|gt$/i.test(ch.title) || /gorilla|gtag|gilla|monke|gt$/i.test(ch.handle || '') || /gorilla\\s*tag|\\bg\\s?tag\\b|\\bgilla\\b/i.test(ch.description || '');"],
    ['GD_STRONG.test(v.text)).length', 'STRONG_WORDS.test(v.text)).length'],
    ['  const weakOk = nameGD || strong >= 0.2;', "  const says = vids.filter((v) => !GOOGLES_TAG.test(v.text) && (STRONG_WORDS.test(v.text) || STRONG_WORDS.test(v.about))).length / vids.length;\n  const weakOk = strong >= 0.2 || (nameGD && says >= 0.1);      // a name alone isn't enough: zoo gorillas, techno, a food channel"],
    ['v.gd = GD_STRONG.test(v.text) || (weakOk && GD.test(v.text));', 'v.gd = !GOOGLES_TAG.test(v.text) && !aboutAnother(v.title) && (STRONG_WORDS.test(v.text) || (!OTHER_GAMES.test(v.text) && (STRONG_WORDS.test(v.about) || (weakOk && GD.test(v.text)))));'],
    [/const aboutGame = .*;/, () => 'const aboutGame = (title) => STRONG_WORDS.test(title) && !aboutAnother(title) && !GOOGLES_TAG.test(title);'],
    [/const SEARCHES = \[\n[\s\S]*?\n\];/, () => SEARCHES],
    ['    .filter((x) => x.meta.source === \'visitor\' || (parseInt(x.it.statistics?.subscriberCount) || 0) >= MIN_SUBS)\n', '    .filter((x) => x.meta.source === \'visitor\' || (parseInt(x.it.statistics?.subscriberCount) || 0) >= MIN_SUBS)\n    .filter((x) => x.meta.source === \'visitor\' || keep.get(x.id)?.looksGD !== false)     // a close call from the import had a longer look there: it waits for the owner\n'],
    ['videos: vids.length, gdViews,', 'videos: vids.length, last: vids[0]?.at || 0, gdViews,'],
    ['`${ROOT}/tracker/data`', '`${ROOT}/games/gorilla-tag`'], ['stored in tracker/data', 'stored in games/gorilla-tag'], ['const SUGGESTIONS = `${ROOT}/suggestions`;', 'const SUGGESTIONS = `${ROOT}/games/gorilla-tag/suggestions`;'], ['(Firestore collection `suggestions`)', '(Firestore collection `games/gorilla-tag/suggestions`)'],
    ['async function checkChannel(ch, now) {', 'export async function checkChannel(ch, now, pages = 1) {'], ['// One channel: last 50 uploads (titles,', '// One channel: last 50 uploads, or more with more pages (titles,'],
    [/  const list = await yt\(`playlistItems[\s\S]*?const vids = \(det\.items \|\| \[\]\)\.map\(/, () => `  const items = [];
  for (let page = 1, token = ''; page <= pages && token != null; page++) {
    const list = await yt(\`playlistItems?part=contentDetails&maxResults=50&playlistId=UU\${ch.id.slice(2)}\${token && '&pageToken=' + token}\`);
    const ids = (list.items || []).map((it) => it.contentDetails?.videoId).filter(Boolean);
    if (ids.length) items.push(...((await yt(\`videos?part=snippet,statistics,contentDetails&id=\${ids.join(',')}&maxResults=50\`)).items || []));
    token = list.nextPageToken ?? null;
  }
  if (!items.length) return { videos: 0 };
  const vids = items.map(`], ['const looksGD = ', 'export const looksGD = '], ['async function getAccessToken(', 'export async function getAccessToken('], ['async function yt(', 'export async function yt('], ["let units = 0, use = 'suggested';", "export let units = 0, use = /import\\.mjs$/.test(process.argv[1]) ? 'import' : 'suggested';"], ['const packAvatar = ', 'export const packAvatar = '],
    ['(CLEAR ? clearHandled() : main())', "if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) (CLEAR ? clearHandled() : main())"], ["import path from 'node:path';", "import path from 'node:path';\nimport { pathToFileURL } from 'node:url';"],
  ],
  '.github/workflows/update-stats.yml': [
    ['          BUDGET: 800 ', '          BUDGET: 500 '],
    ["- cron: '5 7 * * *'\n    - cron: '5 8 * * *'\n    - cron: '5 11 * * *'", "- cron: '35 7 * * *'\n    - cron: '35 8 * * *'\n    - cron: '35 11 * * *'"],
    ['    # GitHub\'s clock is UTC', '    # Half an hour after the first tracker on channelranks.com, which uses the same YouTube key.\n    # GitHub\'s clock is UTC'], ['(07:05 UTC = midnight PDT in summer, 08:05 UTC = midnight PST in winter)', '(07:35 UTC = after midnight PDT in summer, 08:35 UTC = after midnight PST in winter)'], ['(07:05 UTC in winter)', '(07:35 UTC in winter)'],
    ["        type: boolean\n        default: false\n\npermissions", "        type: boolean\n        default: false\n      import:\n        description: 'Make the list from backups/import-seed.json, or add the channels that are left in it'\n        type: boolean\n        default: false\n      limit:\n        description: 'With the one above: only this many of the biggest (empty: all that are left)'\n        type: string\n        default: ''\n\npermissions"],
    ['the backup file (and store milestone card images)\n  issues: write              # milestone notifications are opened as issues', 'the backup file'],
    ['|| hour === "23");', '|| hour === "23" || !last);   // (no list yet: see "import")\n            let left = 0;                 // channels from the import list that nobody has looked at yet\n            try { left = JSON.parse(fs.readFileSync("backups/import-report.json", "utf8")).left; } catch (e) {}'],
    ['`skip=${skip ? "true" : "false"}\\n`);', '`skip=${skip ? "true" : "false"}\\nleft=${left > 0 ? "true" : "false"}\\n`);'],
    ['      - name: Fetch stats and save to Firestore\n', `      - name: Add the channels from the import list
        id: import
        # by hand, or on its own in the next nightly update while channels are left (the day's YouTube limit doesn't fit them all)
        if: github.event.inputs.import == 'true' || (steps.gate.outputs.skip != 'true' && steps.gate.outputs.left == 'true')
        continue-on-error: \${{ github.event.inputs.import != 'true' }}   # the night's numbers matter more
        timeout-minutes: 10
        run: node scripts/import.mjs
        env:
          LIMIT: \${{ github.event.inputs.limit }}
          FIREBASE_SERVICE_ACCOUNT: \${{ secrets.FIREBASE_SERVICE_ACCOUNT }}
          YT_API_KEY: \${{ secrets.YT_API_KEY }}

      - name: Fetch stats and save to Firestore
`],
    ['          MILESTONE_OBSERVATIONS_PATH: ${{ runner.temp }}/milestone-observations.json\n          BACKUP_PATH', '          BACKUP_PATH'],
    [/      - name: Queue subscriber milestones\n[\s\S]*?(?=      - name: Look for new channels)/, ''], [/      - name: Count visitors \(private[\s\S]*?(?=      - name: Commit backup)/, ''], [/\n      - name: Install milestone card dependencies\n[\s\S]*$/, () => `
      # The steps above never stop the update, so without this nobody would see that one of them went wrong
      - name: Did everything work?
        if: steps.discover.outcome == 'failure' || steps.viewed.outcome == 'failure' || steps.import.outcome == 'failure'
        run: |
          echo "::error::Tonight's numbers are published, no need to run it again. What went wrong: new channels (\${{ steps.discover.outcome }}), most viewed videos (\${{ steps.viewed.outcome }}), channels from the import list (\${{ steps.import.outcome || 'skipped' }})."
          exit 1
`],
    ['backups/drift.json backups/most-viewed.json bot/milestones-state.json index.html', 'backups/drift.json backups/most-viewed.json backups/import-report.json js/core.js index.html'],
  ],
  'site.webmanifest': [['"GD Ranks"', '"GTag Ranks"']],
  'dabe202c539e21816916a0ae0517c850.txt': [],
};
// {other-name} and {other-path} in the changes above: the other game itself, put in at the very end, after the check for leftovers
const OTHER = [['{other-name}', 'Geometry Dash'], ['{other-short}', 'GD'], ['{other-path}', '/geometry-dash/'], ['{other-list}', 'most-subscribed-geometry-dash-youtubers'], ['{other-es}', 'es/youtubers-de-geometry-dash']];
// allowed to mention the other game: where a visitor came from, and the list of other games. (The list and the suggestions of the other
// tracker are never allowed.)
const LEFTOVER = /[Gg]eometry|Геометри|tracker\/data\b|\$\{(FS_)?ROOT\}\/suggestions|\bGD\b|[Rr]ob[Tt]op|\bgd-(?!theme|vid|owner|excl|notrack|visit|vbasic|yt-tracker|tracker-ytkey)/, FINE = /gdbrowser|OTHER_GAMES/;

// ── Do it ─────────────────────────────────────────────────
const inner = (html, id) => {          // [from, to] of what's inside the element with this id
  const open = new RegExp(`<([a-z][a-z0-9]*)\\b[^>]*\\sid="${id}"[^>]*>`).exec(html); if (!open) return null;
  const tags = new RegExp(`<(/?)${open[1]}\\b[^>]*>`, 'g'), from = tags.lastIndex = open.index + open[0].length;
  for (let d = 1, t = tags.exec(html); t; t = tags.exec(html)) { d += t[1] ? -1 : 1; if (!d) return [from, t.index]; } return null;
};
const NIGHTLY = ['upd-text', 'brand-count', 'k-count', 'k-count-sub', 'k-subs', 'k-subs-sub', 'k-views', 'k-views-sub', 'k-active', 'k-active-sub', 'count', 'k-meter', 'movers-list'];
function carryOver(html) {             // the numbers and rows in the page are the nightly update's: keep the ones that are here
  const old = mine('index.html');
  for (const id of NIGHTLY) { const a = inner(html, id), b = old && inner(old, id); if (!a) throw new Error(`index.html: no #${id}`); html = html.slice(0, a[0]) + (b ? old.slice(...b) : '') + html.slice(a[1]); }
  const cut = (s) => { const a = s.indexOf('<!-- TOP100:START'); return a < 0 ? null : [s.indexOf('-->', a) + 3, s.indexOf('<!-- TOP100:END -->')]; };
  const a = cut(html), b = cut(old); html = html.slice(0, a[0]) + (b ? old.slice(...b) : '\n          ') + html.slice(a[1]);
  const links = /<!-- LISTS:START -->[\s\S]*?<!-- LISTS:END -->/;       // which lists there are is different here too
  if (!links.test(html)) throw new Error('index.html: no LISTS markers');
  html = html.replace(links, () => links.exec(old)?.[0] || '<!-- LISTS:START --><!-- LISTS:END -->');
  return html.replace(/(<input id="search"[^>]* placeholder=")[^"]*"/, `$1${/<input id="search"[^>]* placeholder="([^"]*)"/.exec(old)?.[1] || 'Search creators…'}"`);
}
const count = (s, f) => (typeof f === 'string' ? s.split(f).length - 1 : (s.match(new RegExp(f.source, f.flags.includes('g') ? f.flags : f.flags + 'g')) || []).length);
let bad = 0; const complain = (t) => { bad++; console.log('PROBLEM', t); }, out = new Map();
for (const [file, changes] of Object.entries(FILES)) {
  let s = read(file);
  if (file === 'index.html') s = carryOver(s);
  for (const [find, to, times = 1] of changes) {
    const n = count(s, find); if (times ? n !== times : !n) complain(`${file}: "${String(find).slice(0, 70)}" is there ${n} times instead of ${times || 'at least once'}`);
    s = typeof find === 'string' ? s.split(find).join(to) : s.replace(find, to);
  }
  for (const [find, to] of [...TEXT, ...COLOURS]) s = typeof find === 'string' ? s.split(find).join(to) : s.replace(find, to);
  s.split('\n').forEach((line, i) => { if (LEFTOVER.test(line) && !FINE.test(line)) complain(`${file}:${i + 1} still says ${LEFTOVER.exec(line)[0]}: ${line.trim().slice(0, 140)}`); });
  for (const [find, to] of OTHER) s = s.split(find).join(to);
  out.set(file, s);
}
const known = new Set(Object.keys(FILES)), skipped = ['js/', 'css/', 'scripts/'].flatMap((d) => fs.readdirSync(path.join(FROM, d)).filter((f) => /\.\w+$/.test(f) && !known.has(d + f)).map((f) => d + f)).filter((f) => f !== 'scripts/analytics.mjs')      // (visits are counted over there, for the whole address);
if (skipped.length) complain('new files over there, not in FILES: ' + skipped.join(', '));
if (bad) { console.log(`${bad} problems, nothing written`); process.exit(1); }
for (const [file, s] of out) { fs.mkdirSync(path.dirname(path.join(HERE, file)), { recursive: true }); fs.writeFileSync(path.join(HERE, file), s); }
console.log(`${out.size} files written`);
