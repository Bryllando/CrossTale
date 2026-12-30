# CrossTale

CrossTale is a browser-based writing studio that takes a writer from naming a first novel to laying out a finished book.

> I built CrossTale to explore the capabilities and limits of [REA](https://github.com/morluto/rea). I keep the source code here as a public backup of that experiment. I have no plans to launch CrossTale as a public service.

<p align="center">
  <img src="assets/mountain-trail.png" width="720" alt="A lone traveler follows a winding trail through pine trees toward a snow-covered mountain, illustrated in sepia.">
</p>

## Inside the studio

A walnut journal opens to the sign-in page. From there, an illustrated map guides a new writer through nine stops, from choosing a pen name to opening the first chapter. Returning writers can pick a book from the shelf and resume the scene they left unfinished.

- **Plan the story.** Arrange chapters into volumes, track characters and locations, and connect notes, images and scenes on a moodboard.
- **Write and revise.** Draft one scene at a time, change the reading order, and compare saved drafts before restoring an earlier version.
- **Find the right word.** Look up any word while writing, see related words, keep favorites, and pick new words out of a pasted page. The dictionary works without another website.
- **Design the book.** Choose chapters, page size, typeface and byline. Preview the layout, print to PDF or export the manuscript as Word, EPUB or plain text.

## What I tested with REA

I wanted to see how much of a writing workflow I could understand from a browser and how much I would need to decide for myself.

| Question | What I learned |
| --- | --- |
| What can REA observe directly? | On the public sign-in screen, REA switched to registration and confirmed that a second password field appeared. |
| What happens when a writer skips a step? | In my local prototype, REA completed the nine-stop map on a phone-sized screen. Leaving the genre and title blank opened *Untitled Novel* with two starter chapters. |
| Where does the evidence end? | A browser can show that a draft reappears after a reload. That alone cannot tell me how another service stores it or handles conflicting edits. I built and tested those parts locally. |

The local tests describe CrossTale. They make no claims about another application's private features or backend.

## Restore the project locally

The React and TypeScript frontend lives in `src/`. The Rust server in `server/` uses Axum to serve the built app and its API. It creates a SQLite database on first launch.

Install Node.js 22.12 or newer, stable Rust with Cargo, and a C compiler for bundled SQLite. From a terminal, run the following commands.

```sh
git clone https://github.com/Bryllando/CrossTale.git
cd CrossTale
npm ci
npm run build
npm start
```

Open [the local studio](http://127.0.0.1:8787/studio) and create a local account. For frontend development, keep the server running and start `npm run dev` in a second terminal.

**Back up your writing separately.** This repository includes the source, dependency lockfiles, database schema and tests. Accounts and manuscripts live in `data/crosstales.sqlite3` by default. Stop the server before copying or restoring the `data/` directory. Keep that directory and any local environment files private.

**The dictionary comes with the repository.** `server/dictionary.sqlite3` holds about 127,000 words with their meanings, so a fresh clone needs no download. It contains no personal data. The words a writer saves are part of their account in `data/`. Sources and licenses are in [server/dictionary-credits.md](server/dictionary-credits.md). To take a newer dictionary, run `npm run build:dictionary` with Node.js 22.13 or newer.

To check a restored copy, run `npm run test:chapters` for chapter and scene behavior, `npm run test:api` for the local API and dictionary, and `node scripts/rust.mjs test` for Rust tests.
