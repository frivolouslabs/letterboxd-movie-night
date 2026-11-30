// Everything that makes the site yours. Edit this, then `npm run build` and deploy.
export default {
  // The streaming-service name shown in the top bar, page titles and link previews.
  appName: "Friend+",
  // Whose taste the site is built around (used in row titles like "Alex's Five-Star Films").
  friend: "Alex",
  // Their public Letterboxd username (letterboxd.com/<username>). Used for the live diary feed and links.
  letterboxdUser: "your-letterboxd-username",
  // Where the site will live (for link previews and QR codes).
  siteUrl: "https://example.com",
  tagline: "Pick a few. Everyone votes. Watch the winner.",
  // Optional: who built it, shown in the About pop-up. Leave "" to hide.
  builtBy: "",
  // Letterboxd lists to turn into rows. `file` is the list's CSV name inside the Letterboxd export's lists/ folder.
  lists: [
    { key: "recommend", title: "{friend} Recommends", file: "movies-i-recommend.csv" },
    { key: "cry", title: "Movies That Made {friend} Cry", file: "movies-that-made-me-cry.csv" },
    { key: "top-2025", title: "{friend}'s Top Ten of 2025", file: "top-ten-2025.csv", top10: true },
  ],
};
