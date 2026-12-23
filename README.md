# Gorilla Tag YouTuber Tracker

Subscribers, views, growth and uploads of the biggest Gorilla Tag YouTubers, updated every day. Channels that make Gilla videos are in it too.

- **[Open the tracker](https://channelranks.com/gorilla-tag/)**: search, rankings, top uploads, compare, milestones
- [Most subscribed Gorilla Tag YouTubers](https://channelranks.com/gorilla-tag/most-subscribed-gorilla-tag-youtubers/)
- [Youtubers de Gorilla Tag en español](https://channelranks.com/gorilla-tag/es/youtubers-de-gorilla-tag/)
- [All creators](https://channelranks.com/gorilla-tag/c/)

Is somebody missing? Use **Suggest a channel** on the site.

## How it works

The site is plain HTML, CSS and JavaScript on GitHub Pages, without a build step. A GitHub Action gets the numbers from the YouTube Data API every day and saves them in this repository. YouTube rounds subscriber counts.

| Folder | What's in it |
|---|---|
| `js/`, `css/` | the site |
| `scripts/` | the daily update and everything it makes |
| `backups/` | the full list and its history |
| `data/`, `v/` | small files the site downloads |
| `c/`, `es/`, `most-subscribed-gorilla-tag-youtubers/`, `gorilla-tag-youtubers-to-watch/`, `gilla-youtubers/` | pages for search engines and shared links |
| `tools/` | `from-gd.mjs` brings over the code of the [Geometry Dash tracker](https://github.com/xtrapnation/geometry-dash) |

The code comes from the Geometry Dash tracker: change things there first, then run `node tools/from-gd.mjs ../gd-tracker-repo` here and raise `VERSION` in that script. What only this game has (the words that tell a Gorilla Tag video, the colours, the texts) is in that script as well.

Made by [xtrapnation](https://www.youtube.com/channel/UCnGNaXrIYZHJa1S-uQmL01g) and Claude. Not affiliated with Another Axiom or YouTube.
