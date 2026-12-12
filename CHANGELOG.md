# Changelog

## 1.3.0

- **Final Shot**, a third way to pick: seal 2 to 6 movies in a foil pack and rip it on the TV. A 3, 2, 1 countdown shakes the pack, it tears open, the face-down card glows gold and beats while a light runs along the lineup, then it flips to the winner with sparks and confetti. Toggle it in the picks tray. How it works explains it.
- The server draws the winner with a fair random pick (`POST /api/rip`, host only). Phones that scan the code see the same rip and the same movie. A sealed pack takes no ballots or extra movies.
- No new migration: Final Shot uses the `mode` and `phase` columns from 1.2.0.

## 1.2.0

- **Final Cut**, a second way to pick: everyone pitches one movie from their phone, the host presses **Shuffle**, and the TV flips through every pick and lands on 3 at random. Then everyone votes on those 3. Toggle it in the picks tray or press **Start a Final Cut** on the home page. How it works explains it.
- One pitch per name (pitching again swaps it), up to 20. Ballots wait until the shuffle, and only the host can shuffle.
- New migration: `migrations/0003_final_cut.sql`. **Upgrading:** run `npx wrangler d1 execute movie-night --remote --file migrations/0003_final_cut.sql`.

## 1.1.0

- **Search bar** in the top bar, with results as you type. The friend's films come first.
- **The friend's Films page:** tabs for Watched, Reviews and Watchlist. Filter by genre, length, decade, the friend's stars, US rating and liked; sort by recently watched, rating, title, release date or runtime.
- **Add a movie to a shared vote:** anyone with the link can add one (up to 10). It shows "Added by …" and appears on every screen.
- **A page address for every section:** `/c/<row>`, `/films`, `/films/reviews`, `/films/watchlist`, `/search?q=`.
- **Weekly sync:** an optional Worker (`workers/weekly-sync`) adds the friend's new diary entries every week, at the day, hour and time zone you choose.
- **TV shows:** miniseries and specials match to the show.
- **Stricter matching:** no near misses, such as a making-of documentary instead of the show. TMDB's own wording is accepted ("The …", British spellings, "Part One").
- **Export import:** reviews attach to the right film, and films are sent 6 per request to stay inside Workers' limits.
- **Matching top-bar icons**, a quick-add ＋ on every tile, a **Share link** button, link previews that name the vote and its movies, and a **Make your own** link to this repo.
- Rows stay cached at the edge for an hour, but browsers check for updates every minute.

## 1.0.0

- First release: the home page with the friend's rows and general rails, Details, voting with a QR code and live tally, the reveal, the Letterboxd export importer, and the RSS-fed "Recently watched" row.
