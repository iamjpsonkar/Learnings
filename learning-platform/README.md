# Learnings: interactive learning platform

A static, no-backend web app that turns the notes in this repository into a learning experience: structured lessons, interactive simulators, quizzes, exercises, interview practice, flashcards, spaced revision and a prerequisite map. It deploys to GitHub Pages, has **zero runtime dependencies**, and keeps all learner progress in the browser (`localStorage`).

**Live site (after you enable Pages, see below):** `https://iamjpsonkar.github.io/Learnings/`

## What is in it

| | |
|---|---|
| **Curated topics** | 44 topics in 8 categories, each grounded in specific repo files: 548 lesson sections, 453 quiz questions, 161 exercises, 256 interview questions, 456 flashcards, 133 diagrams/step-throughs, 15 interactive demos |
| **Library** | All 780 Markdown notes and 83 notebooks from the repository, searchable and browsable (notebook code and text only; outputs omitted) |
| **Revision** | Spaced queue (1, 3, 7, 14, 30 days) built from your mistakes and marks; focused revision sessions |
| **Practice mode** | Configurable sessions (topics, weak topics, due topics, random, all) with adaptive difficulty, hints and summaries |
| **Interview simulator** | One question at a time, answer first, tick the key points you covered, follow-ups, replay what you missed |
| **Learning map** | Pan/zoom prerequisite graph coloured by your progress; list view for keyboard and screen-reader use |
| **Dashboard** | What to do next, due/overdue revisions, weak areas, quiz performance, mastery, activity |
| **Flashcards** | Concepts, definitions, common mistakes and interview questions with Leitner-style spacing |

Lessons mark every section as **From the repo** or **Supplement**, so original material is never confused with background the platform added. Where the repo's notes contain errors, the lesson says so in a warning callout (see [docs/REPO-NOTES-ISSUES.md](docs/REPO-NOTES-ISSUES.md)).

## How learning is tracked

- **Mastery is evidence-based.** Score (0-100) = reading 20 + quiz accuracy 30 + exercises 20 + interview results 15 + revision stage 15. Quiz and interview parts scale with how many *distinct* questions you have attempted, so reading once, or answering one easy question, cannot produce mastery.
- **"Mark mastered" is gated:** the lesson must be complete and you need 70% accuracy over at least 5 different quiz questions. A failed revision removes the flag.
- **Revision schedule:** a topic enters the queue 1 day after you flag it or miss something. A successful revision that was actually due moves it to the next interval (3, 7, 14, 30 days); after the fifth it graduates. "Hard" retries after half the interval; "forgot" steps back two stages. Practising early is logged but never advances the schedule. A weak in-session quiz overrides an optimistic self-grade.
- **Adaptive difficulty:** practice aims each topic at your recent accuracy: up above 85%, down below 50%. Questions you missed are picked far more often.
- Nothing is sent anywhere. Settings has export, import and reset.

## Develop

Requires Node 18+ (no `npm install` needed).

```bash
cd learning-platform
node scripts/validate-content.mjs          # validate catalog + topics (add --strict to require all topics)
node --test tests/                          # unit tests (engine, markdown, store, search, content, demo logic)
node scripts/build.mjs                      # builds ./dist (gitignored)
node scripts/check-dist.mjs                 # asset, import and content-reference integrity
node scripts/serve.mjs --base /Learnings/   # serve dist at http://localhost:4173/Learnings/ (mirrors Pages)
```

Open `http://localhost:4173/Learnings/`. Serving under the `/Learnings/` prefix reproduces the GitHub Pages project-site URL, which catches repository-relative path bugs locally. The app uses relative asset URLs and hash routing (`#/topic/...`), so it works under any sub-path with no server rewrites.

Optional browser smoke test (needs Chrome and `puppeteer-core`, which is deliberately not a project dependency):

```bash
npm install --prefix /tmp/e2e puppeteer-core
PUPPETEER_CORE=/tmp/e2e/node_modules/puppeteer-core CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  BASE_URL=http://localhost:4173/Learnings/ node scripts/e2e-smoke.mjs
```

It visits every topic and tab, drives quizzes, exercises, revision, practice, interviews, flashcards, the map, search and reset, checks for console errors and failed requests, and checks full-width layout with no horizontal overflow at five viewport sizes.

## Deploy to GitHub Pages

1. Push this to `main` (the workflow in `.github/workflows/pages.yml` runs on every push to `main`, or run it manually from the Actions tab).
2. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. The workflow validates content (strict), runs the lesson Python samples and unit tests, builds with the correct base path, checks the output, runs the browser smoke test (non-blocking), and deploys `learning-platform/dist`.

The site is about 60 MB, mostly images that the notes already reference (only referenced images are copied; the 10,000 CNN training images and datasets are not published). The GitHub Pages limit is 1 GB. The workflow has not been run on GitHub from this checkout: the first run is the real test.

## Repository layout

```
learning-platform/
  content/catalog.json     categories, topics, prerequisite graph, learning paths (authoritative structure)
  content/topics/*.json    one authored file per topic (lesson, quiz, exercises, interview, flashcards)
  docs/CONTENT-SCHEMA.md   the content format and authoring rules
  docs/REPO-NOTES-ISSUES.md  mistakes found in the original notes while writing the lessons
  scripts/                 build, validate, serve, check-dist, check-python-snippets, e2e-smoke
  web/                     the app: index.html, css/, js/ (core, lib, engine, ui, views)
  tests/                   node:test unit tests
```

Architecture notes: `web/js/engine/*` is pure logic (no DOM, injectable clock and RNG) and is where the revision scheduler, mastery, adaptive recommendations and session builders live. Content is JSON, separate from UI code. The build converts notes and notebooks to Markdown under `dist/notes/`, builds an inverted search index, and bundles topics into one `content.json`.

## Add or improve content

Edit or add `content/topics/<id>.json` following [docs/CONTENT-SCHEMA.md](docs/CONTENT-SCHEMA.md), register new topics in `content/catalog.json` (the validator checks the prerequisite graph is acyclic), then run `node scripts/validate-content.mjs` and `node scripts/check-python-snippets.mjs content/topics/<id>.json`. Python blocks that cannot run standalone must set `"run": false`.

## Known limitations

- Exercises and short answers are self-assessed (with checklists and key-point ticking); code is not executed in the browser.
- Notebook outputs and remote images in library notes are not shown; code files open on GitHub.
- Progress lives in one browser profile; use Export/Import to move it between devices.
- Library notes are shown as written, including the mistakes catalogued in `docs/REPO-NOTES-ISSUES.md`.
