---
summary: One domain, a handful of small repositories and no framework. Here's how codesthings.com is built, checked and kept in step.
updated: 2027-01-01
tags: node, static site, meta
---

# Personal Website

When I first wrote this post in March, it covered one site with a CV next door. Since then I've redesigned the site, given the CV the same day and night, and rebuilt the CampSnap pages to match. By the end of that I was copying the same logo and icons between folders by hand.

So I gave the shared pieces a home of their own, and worked out how to keep everything in step.

The code for this site is still small: about 3,600 lines of JavaScript, a folder of JSON, and no framework. This is how it all fits together.

## The repositories

Everything you see on codesthings.com comes from one of these.

| Repository                                                                                   | What it holds                           | Where it goes                         |
| -------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------- |
| [jamescodesthings.github.io](https://github.com/jamescodesthings/jamescodesthings.github.io) | This site                               | [codesthings.com](/)                  |
| [cv](https://github.com/jamescodesthings/cv)                                                 | My CV, as a page and a set of PDFs      | [codesthings.com/cv](/cv)             |
| [campsnap](https://github.com/jamescodesthings/campsnap)                                     | The finished CampSnap filter site       | [codesthings.com/campsnap](/campsnap) |
| [codesthings-resources](https://github.com/jamescodesthings/codesthings-resources)           | The logo, the icons and the brand notes | Copied into the sites                 |

There's also a private one that builds the filter packs, and a small parent repository that holds the others as git submodules, so I can work on all of them from one folder. Each site keeps its own history and deploys on its own.

## The shape of it

The pattern is **data in, pipeline, files out**, borrowed from the tool I wrote to build my [CampSnap filters](/campsnap). Nothing runs on a server and no page content is rendered in the browser. The pages are finished HTML before anyone asks for them.

### Data

All content lives in `data/`:

- `site.json`, `now.json`, `uses.json` and `links.json` hold the homepage copy, the Now page, the Uses page and the link list.
- `projects/` has one JSON file per project, with a `lane` of `work` or `make`.
- `photos/` has one JSON file per photo.
- `blog/` has one Markdown file per post. The file name gives the slug and the date.

To change the site, I edit one of those files. A project or photo file with a missing key or a bad `lane` fails the build and names the file, rather than rendering a broken card.

### The build

`src/index.js` is orchestration only. It loads the data, builds the assets, and renders every page through a single `renderPage` function. The work happens in small modules under `src/lib/`:

- `data.js` reads and validates everything under `data/`.
- `validate.js` checks project and photo files.
- `frontmatter.js` splits a post into its front matter and body.
- `markdown.js` renders posts with markdown-it, adds heading anchors, callouts and copy buttons, and highlights code with Shiki at build time.
- `reading.js` works out the reading time.
- `images.js` is the image pipeline.
- `css.js` bundles the stylesheets with Lightning CSS.
- `og.js` draws the share card for each page.
- `feeds.js` writes the Atom feed and the sitemap.
- `buildstamp.js` reads the git commit for the version in the footer.

Templates are EJS files in `src/templates/`, and every page is built from the same header, footer and head partials.

### Images

Every image a post, project or photo refers to goes through [sharp](https://sharp.pixelplumbing.com/). It writes AVIF and WebP at 480, 960 and 1600 pixels wide, wraps them in a `<picture>` with the real width and height, and lazy-loads everything except the first image. Results are cached in `.cache/images/`, keyed by a hash of the source, so a rebuild only does new work. Only images that something refers to are shipped. If a post points at an image that doesn't exist, the build fails and names the post and the path.

### Styling and scripts

The stylesheet is plain CSS in ordered files: tokens, base, layout, components, pages and print. The build joins and minifies them into one file. Dark is the default and light is a switch on `<html>`, set by a tiny inline script before first paint. The JavaScript is plain ES modules with no framework and no bundler, and the post-only scripts (the contents list, the copy buttons and the video facade) only load on posts.

### Tests

The logic has unit tests that run with `node --test`: front matter, validation, the image pipeline, the Markdown renderer, share cards, feeds and the browser scripts that hold some state, such as the theme switch. `npm test` runs them all. `npm run contrast` checks the colour pairs in the theme, by day and by night, so a new shade can't quietly make the text hard to read.

### Numbers that go stale

The home page says how many times my models have been downloaded from MakerWorld. That number used to be typed in by hand, and it fell a long way behind.

Now `npm run stats` asks MakerWorld for the current figures, rounds them down and writes them into `data/`. I read the change and commit it. The build never fetches anything itself, so somebody else's server having a bad day can't break mine.

## The CV is a separate site

My CV lives in its own repository, built the same way: JSON in `data/`, EJS templates, and a small Node build with two runtime dependencies, `ejs` and `debug`. It builds an HTML page and six PDFs, which it makes by sending the page to a [Gotenberg](https://gotenberg.dev/) container that turns HTML into PDF. Each version of the CV has a page limit, and the build fails if it runs over.

I split them because the CV changes for different reasons. It gets edited when I change jobs or apply for one, and this site gets edited when I write or make something.

## CampSnap is two repositories

One repository, which is private, holds the tools: it builds each filter pack, the PDF guide that goes with it and the web page. The other is public and holds only what came out the far end.

That second repository has no build at all. GitHub Pages serves it exactly as it is.

## Sharing a logo without sharing a build

The logo and the icons live in `codesthings-resources`. Each site has a short list of the files it wants, and `make sync-resources` copies them in and writes down which commit they came from.

The copies are committed, so every site still builds on its own with nothing else checked out. A site picks up a new icon when I run the sync and not before, which means I can change the logo without wondering what I've just broken three folders away.

The theme hasn't made that move yet. The CampSnap site still takes its colours and fonts from this one by hand.

## Deploying

I work on a branch for anything bigger than a typo. Every push, on any branch, runs the same two checks in GitHub Actions:

1. **Build.** `make build` runs the Node build inside a `node:24-alpine` container.
2. **Lighthouse.** The built site is served inside the job and measured on two pages, three times each. Accessibility, best practices and SEO have to score 100, and the layout can't shift as the page loads. A slow page gets a warning.

If both pass and the branch is `main`, a third job publishes the `public/` folder to the `pages` branch, and GitHub Pages serves it. On any other branch it stops there, and I find out what I broke before you do.

## The morning check

A green build only says the site was fine when it left. Links rot, and other people's sites move.

So at 06:00 UTC every day a script visits the live sites. It opens the main pages, follows the links from the home page, the CV and the CampSnap page, and counts the pages in each CV PDF. If something's wrong, GitHub emails me. Most mornings it has nothing to say.

## Why no framework?

The site is a handful of pages that change when I write something. A framework would add a dependency tree and a runtime for no gain you'd notice as a reader, and I can still read the whole of this one in an afternoon.

If you're building something similar, the [code is all there to read](https://github.com/jamescodesthings/jamescodesthings.github.io). Come and have a look around.
