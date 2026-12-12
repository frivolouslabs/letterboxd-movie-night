# Letterboxd Movie Night

A streaming-service-style movie night built around a friend's taste on [Letterboxd](https://letterboxd.com).

Everyone browses rows of movies: the friend's five-star films, recent watches, lists and watchlist, mixed with Top 10, Trending and genre rows. The host picks 2 to 6 movies and starts a vote, or plays **Final Cut** (everyone pitches one movie and a shuffle cuts the pool to 3) or **Final Shot** (the picks are sealed in a foil pack that rips open on the TV, and one wins at random). Everyone scans a QR code on the TV, votes from their phone, and the site reveals tonight's pick.

It's a fun gift for the movie person in your life: their own "Friend+" service, with their stars and reviews on every movie they've logged.

**See it live:** [raytierneyplus.com](https://raytierneyplus.com) is a real example built with this template.

## Screenshots

From [raytierneyplus.com](https://raytierneyplus.com):

![Home: a search bar, a banner of the friend's recent favorites with their review, and collection tiles](docs/screenshots/home.jpg)

| Rows mix the friend's Letterboxd with Top 10 and trending | Details show their rating and review |
| --- | --- |
| ![Rows](docs/screenshots/rows.jpg) | ![Details](docs/screenshots/details.jpg) |
| **The friend's films**, with tabs, filters and sorts | **Search**, with the friend's films first |
| ![Films page](docs/screenshots/films.jpg) | ![Search](docs/screenshots/search.jpg) |
| **The vote on the TV**, with a QR code and live tally | **Anyone with the link can add a movie** |
| ![Vote screen on a TV](docs/screenshots/vote-tv.jpg) | ![Add a movie](docs/screenshots/add-movie.jpg) |
| **Final Cut:** everyone pitches one movie | **The shuffle** lands on 3 |
| ![Final Cut pitches](docs/screenshots/final-cut.jpg) | ![The Final Cut shuffle](docs/screenshots/shuffle.jpg) |
| **The results**, before the reveal | **Tonight's pick** |
| ![Results](docs/screenshots/results.jpg) | ![The reveal](docs/screenshots/reveal.jpg) |

<p align="center"><img src="docs/screenshots/final-shot.jpg" alt="Final Shot: the pack rips and one movie wins" width="720"><br><em>Final Shot: the pack rips and one movie wins</em></p>

<p align="center"><img src="docs/screenshots/vote-phone.jpg" alt="Voting from a phone" width="300"><br><em>Voting from a phone</em></p>

## What it does

- **Home page:** a swipeable banner of the friend's recent favorites with their review, collection tiles, and about 20 rows. Rows like *Alex's Five-Star Films*, *Recently Watched by Alex*, *Because Alex Loved…* and *Alex's Favorite Thrillers* are mixed with *Top 10 Movies in the U.S. Today*, *Trending This Week*, *New Releases* and genre rows.
- **Every tile** shows the friend's stars when they've logged the movie, plus a quick-add **＋**.
- **Details** show artwork, the title logo, cast, runtime, US rating, streaming service, the friend's rating and review, and "More like this".
- **Search** from the top bar covers any movie on TMDB. The friend's films come first.
- **Alex's Films** is the friend's whole library on one page, with tabs for Watched, Reviews and Watchlist. Filter by genre, length, decade, the friend's stars, US rating or liked. Sort by recently watched, rating, title, release date or runtime.
- **Every page has its own address**, so you can bookmark or share it: `/c/alexs-five-star-films` for a row, `/films/reviews` for the Reviews tab, `/search?q=heat` for a search.
- **Voting:** pick 2 to 6 movies, then **Start the vote**. The TV screen shows a QR code and a live tally, and **Share link** sends the vote by text, so people can vote from anywhere. Shared links preview with the vote's name and movies. Anyone with the link can also **＋ Add a movie** to the vote (up to 10), and it shows up on every screen. Each phone casts one named vote. **Reveal tonight's pick** does a slow, cinematic reveal, and a tie is broken at random.
- **Final Cut:** can't agree on a shortlist? Switch the picks tray to **🎲 Final Cut**, or press **Start a Final Cut** on the home page. Everyone scans the code and pitches one movie (pitching again swaps theirs, up to 20 people). When everyone's in, the host presses **Shuffle**. The TV flips through every pick and lands on 3 at random, and then everyone votes on those 3. Voting stays closed until the shuffle, and the shuffle happens on the server, so nobody can rig it.
- **Final Shot:** no vote at all. Pick 2 to 6 movies, switch the picks tray to **🎴 Final Shot** and press **Rip the pack**. After a 3, 2, 1 countdown the foil pack tears open, the face-down card glows gold while a light runs along the lineup, and it flips to tonight's movie. The server draws the winner (every movie has the same chance), and phones that scan the code watch the same rip. Sound is synthesized in the browser, with a mute button.
- **TV shows count too:** miniseries and specials the friend logged on Letterboxd, like *Over the Garden Wall*, are matched to the show.
- **Keeps itself up to date:** an optional weekly job adds what the friend watched that week (see step 9).
- **How it works** and **About** pop-ups, a **Make your own** link back to this repo, link previews, and phone, laptop and TV layouts. The TV voting screen fits on one screen.

## How it works

```
Letterboxd data export ──► scripts/import-letterboxd.mjs ──► /api/admin/import ──► D1 (films, lists, reviews)
                                                                   │
                                                          matched on TMDB (title + year)
Letterboxd public RSS (hourly) ──► "Recently watched" row          │
Letterboxd public RSS (weekly Worker) ──► /api/admin/sync ──► D1     │
TMDB (trending, discover, search) ──► general rows ────────────────┴──► /api/rows ──► the home page
Votes and ballots ──► D1 (votes, ballots) ──► /api/votes, /api/tickets, /api/shuffle ──► vote and results screens
```

- **Hosting:** a static site in `site/` plus Cloudflare Pages Functions in `functions/api/`, with Cloudflare D1 (SQLite) for storage. There's no framework and no build tooling beyond a small placeholder-filling script.
- **The friend's library** comes from Letterboxd's official **data export**, not from scraping their pages. Only the public diary RSS feed is read live, cached for an hour.
- **Matching** each Letterboxd film to TMDB is strict. It takes the same title (ignoring a leading "The", British spellings and punctuation), or the title plus a subtitle ("… Part One"), within two years, and checks movies and TV together. If nothing fits, the film is left out rather than guessed; in practice that's single TV episodes. On a real 1,900-film library, all but 7 matched, with no wrong matches.
- **Movie data** comes from [TMDB](https://www.themoviedb.org/). The TMDB token stays on the server; browsers never see it. Streaming info is from JustWatch, via TMDB.

## Set it up

You need Node 22.5 or newer, a free [Cloudflare](https://dash.cloudflare.com/sign-up) account, a free [TMDB](https://www.themoviedb.org/signup) account, and your friend's OK to use their Letterboxd data.

1. **Get the code**
   ```sh
   git clone https://github.com/frivolouslabs/letterboxd-movie-night.git
   cd letterboxd-movie-night
   npm install
   ```

2. **Make it yours.** Edit `config.js`: the app name (for example "Alex+"), your friend's name, their Letterboxd username, your site URL, and which of their lists become rows.

3. **Get a TMDB token.** On TMDB go to Settings → API, request a developer key (personal use is fine), and copy the **API Read Access Token** (the long one).

4. **Create the database**
   ```sh
   npx wrangler login
   npx wrangler d1 create movie-night        # copy the database_id it prints into wrangler.toml
   npm run db:init
   ```

5. **Create the Pages project.** In the Cloudflare dashboard go to **Workers & Pages → Create → Pages → Direct upload**, and name the project `movie-night` (the same as `name` in `wrangler.toml`).

6. **Add the secrets**
   ```sh
   npx wrangler pages secret put TMDB_TOKEN --project-name movie-night
   npx wrangler pages secret put ADMIN_KEY  --project-name movie-night   # any long random string; keep it
   ```

7. **Deploy**
   ```sh
   npm run deploy
   ```
   The site is now at `https://movie-night.pages.dev`. To use your own domain, add it under the project's **Custom domains** tab and set `siteUrl` in `config.js`.

8. **Import your friend's Letterboxd.** Your friend goes to Settings → Data → **Export your data** on letterboxd.com and sends you the ZIP.
   ```sh
   unzip letterboxd-*.zip -d letterboxd-export
   ADMIN_KEY=your-admin-key npm run import -- letterboxd-export
   ```
   Each film is matched on TMDB, 6 at a time, so a library of about 1,900 films takes about 5 minutes. Re-run it whenever they send a fresh export. Matched films are kept, and only ratings and order change.

9. **Keep it fresh every week (optional).** A small Worker in `workers/weekly-sync` reads your friend's public diary feed once a week and adds what they've watched since, with their rating, review and watched date. Each diary entry is added once, and films already in the library are updated rather than duplicated.
   ```sh
   # In workers/weekly-sync/wrangler.toml, set SYNC_URL to your site + /api/admin/sync, and pick TIMEZONE, DAY and HOUR.
   npm run sync:deploy
   cd workers/weekly-sync && npx wrangler secret put ADMIN_KEY      # the same ADMIN_KEY as the site
   ```
   The Worker runs every hour but only syncs at the day and hour you chose, in your time zone. Daylight saving is handled. To run a sync right away: `curl -X POST -H "x-admin-key: $ADMIN_KEY" https://your-site/api/admin/sync`.
   The feed only shows about the last 50 diary entries. That's plenty for a week, but it doesn't include rating changes on films watched long ago, so re-import a fresh export now and then for those.

### Optional

- **Logo:** put a transparent PNG at `site/img/logo.png`. Without one, a text wordmark of `appName` is used.
  The logo on raytierneyplus.com was made with ChatGPT's image generation, using this prompt:
  > create a logo for [name]+ in the style of the disney+ logo

  [Open ChatGPT with this prompt filled in](https://chatgpt.com/?q=create%20a%20logo%20for%20%5Bname%5D%2B%20in%20the%20style%20of%20the%20disney%2B%20logo), then swap `[name]` for your friend's name. Ask for a transparent background, or remove the background yourself, so the logo sits cleanly on the dark page. A logo styled after a real brand is fine for a private site among friends; don't use it commercially.
- **Link previews:** put a 1200×630 image at `site/img/og.jpg`, and a square icon at `site/img/icon.png`.
- **Rows:** edit `ROWS` in `lib/friend/rows.js` to reorder them, or to add genres (`genre: "Western"`) and TMDB rails (`tmdb: { path, params }`). Every row gets its own page at `/c/<row-name>`.
- **Lists:** any list in the export's `lists/` folder can become a row. Add it to `lists` in `config.js`, and set `top10: true` for a numbered list.
- **Make your own link:** the top bar links back to this repo. If you'd rather point people at your own fork, change the `mMake` link in `site/index.html`.

### Run it locally

```sh
cp .dev.vars.example .dev.vars      # fill in TMDB_TOKEN and ADMIN_KEY
npx wrangler d1 execute movie-night --local --file migrations/0001_init.sql
npx wrangler d1 execute movie-night --local --file migrations/0002_sync.sql
npx wrangler d1 execute movie-night --local --file migrations/0003_final_cut.sql
npm run dev                         # http://localhost:8788
ADMIN_KEY=... npm run import -- letterboxd-export --site http://localhost:8788
```

## Project layout

```
config.js                 your names, username, lists, site URL
site/                     the pages: home (index.html), vote screen (v/), results (winner/), app.js, app.css
functions/api/            Pages Functions: rows, search, similar, library, votes, add-movie, shuffle, tickets, admin/import, admin/sync
lib/core/                 TMDB client, vote codes, votes and ballots
lib/friend/               Letterboxd export and RSS parsing, TMDB matching, the D1 library, row definitions
migrations/               the database schema (0001_init.sql, 0002_sync.sql, 0003_final_cut.sql)
workers/weekly-sync/      the optional weekly sync Worker
scripts/                  build.mjs (fills in config), import-letterboxd.mjs
docs/screenshots/         the images in this README
test/                     node:test suites (npm test)
```

## Be a good guest

- Ask your friend first. The site shows their ratings and reviews to anyone who has the link. Pages are sent with `noindex`, so search engines skip them.
- Use the data export rather than scraping Letterboxd pages. The live feed is read at most about once an hour.
- Keep the TMDB attribution ("This product uses the TMDB API but is not endorsed or certified by TMDB"). TMDB's terms require it.
- This project isn't affiliated with Letterboxd, TMDB, JustWatch or any streaming service. Don't use their logos as your own.

## Changes

See [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE)
