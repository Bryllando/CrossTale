# CrossTale

CrossTale is a private, browser-based writing studio that takes a writer from naming a first novel to laying out a finished book.

> I built CrossTale to explore the capabilities and limits of [REA](https://github.com/morluto/rea). I have no plans to release the system publicly or publish its source code. This repository contains only this overview and the artwork.

<p align="center">
  <img src="assets/mountain-trail.png" width="720" alt="A lone traveler follows a winding trail through pine trees toward a snow-covered mountain, illustrated in sepia.">
</p>

## Inside the studio

A walnut journal opens to the sign-in page. From there, an illustrated map guides a new writer through nine stops, from choosing a pen name to opening the first chapter. Returning writers can pick a book from the shelf and resume the scene they left unfinished.

- **Plan the story.** Arrange chapters into volumes, track characters and locations, and connect notes, images and scenes on a moodboard.
- **Write and revise.** Draft one scene at a time, change the reading order, and compare saved drafts before restoring an earlier version.
- **Design the book.** Choose chapters, page size, typeface and byline. Preview the layout, print to PDF or export the manuscript as Word, EPUB or plain text.

## What I tested with REA

I wanted to see how much of a writing workflow I could understand from a browser and how much I would need to decide for myself.

| Question | What I learned |
| --- | --- |
| What can REA observe directly? | On the public sign-in screen, REA switched to registration and confirmed that a second password field appeared. |
| What happens when a writer skips a step? | In my local prototype, REA completed the nine-stop map on a phone-sized screen. Leaving the genre and title blank opened *Untitled Novel* with two starter chapters. |
| Where does the evidence end? | A browser can show that a draft reappears after a reload. That alone cannot tell me how another service stores it or handles conflicting edits. I built and tested those parts locally. |

The local tests describe CrossTale. They make no claims about another application's private features or backend.
