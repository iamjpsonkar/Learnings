# Learnings: interactive learning platform

A static, no-backend web app that turns the notes in this repository into a learning experience: structured lessons, interactive simulators, quizzes, exercises, interview practice, flashcards, spaced revision and a prerequisite map. It deploys to GitHub Pages, has **zero runtime dependencies**, and keeps all learner progress in the browser (`localStorage`).

**Live site:** https://iamjpsonkar.github.io/Learnings/ (built and deployed from `main` by `.github/workflows/pages.yml`; see [Deploy](#deploy-to-github-pages) to set up your own copy)

## What is in it

| | |
|---|---|
| **Curated topics** | <!-- n:topics -->82<!-- /n:topics --> topics in <!-- n:categories -->8<!-- /n:categories --> categories, each grounded in specific repo files: <!-- n:sections -->1006<!-- /n:sections --> lesson sections, <!-- n:quiz -->836<!-- /n:quiz --> quiz questions, <!-- n:exercises -->303<!-- /n:exercises --> exercises, <!-- n:interview -->481<!-- /n:interview --> interview questions, <!-- n:flashcards -->842<!-- /n:flashcards --> flashcards, <!-- n:diagrams -->189<!-- /n:diagrams --> diagrams/step-throughs, <!-- n:simulators -->8<!-- /n:simulators --> interactive simulators (used <!-- n:demoUses -->20<!-- /n:demoUses --> times across lessons), in <!-- n:paths -->14<!-- /n:paths --> guided learning paths |
| **Library** | All <!-- n:notes -->781<!-- /n:notes --> Markdown notes and <!-- n:notebooks -->83<!-- /n:notebooks --> notebooks from the repository, searchable and browsable (notebook code and text only; outputs omitted) |
| **Revision** | Spaced queue (1, 3, 7, 14, 30 days) built from your mistakes and marks; focused revision sessions |
| **Practice mode** | Configurable sessions (topics, weak topics, due topics, random, all) with adaptive difficulty, hints and summaries |
| **Interview simulator** | One question at a time, answer first, tick the key points you covered, follow-ups, replay what you missed |
| **Learning map** | Pan/zoom prerequisite graph coloured by your progress; list view for keyboard and screen-reader use |
| **Dashboard** | What to do next, due/overdue revisions, weak areas, quiz performance, mastery, activity |
| **Flashcards** | Concepts, definitions, common mistakes and interview questions with Leitner-style spacing |
| **Exam mode** | A timed mock test: a fair random sample, no hints and no feedback until you submit, a question navigator with flags, a countdown that survives a reload, and a full review at the end. Exams feed the revision queue and the dashboard history |
| **Glossary** | Every key term from every lesson in one A-Z list; terms several lessons define show each wording; included in global search |
| **My notes** | Private notes under any lesson section (stored only in this browser), a page that collects them, and Markdown export |
| **Daily goal** | Optional goal of learning actions per day, a progress ring on Home and the Dashboard, streaks and a 12-week activity map |
| **Offline use** | The app, scripts, styles and content bundle are cached on your device; library notes you open are kept too. Updates wait for your click; Settings can turn it off and clear it |
| **AI quiz** (optional) | Generate fresh multiple-choice questions from any lesson, either with **Chrome's built-in on-device AI (no key)** or with your own free or paid AI key: Gemini, Groq, OpenRouter, DeepSeek, OpenAI or a local Ollama. The same setup powers "Ask AI to explain my mistake" under a wrong answer and "Ask AI for feedback" on a written interview answer. See [AI quiz](#ai-quiz-no-key-on-device-or-bring-your-own-key) |

Lessons mark every section as **From the repo** or **Supplement**, so original material is never confused with background the platform added. Where the repo's notes contain errors, the lesson says so in a warning callout (see [docs/REPO-NOTES-ISSUES.md](docs/REPO-NOTES-ISSUES.md)).

## How learning is tracked

- **Mastery is evidence-based.** Score (0-100) = reading 20 + quiz accuracy 30 + exercises 20 + interview results 15 + revision stage 15. Quiz and interview parts scale with how many *distinct* questions you have attempted, so reading once, or answering one easy question, cannot produce mastery.
- **"Mark mastered" is gated:** the lesson must be complete and you need 70% accuracy over at least 5 different quiz questions. A failed revision removes the flag.
- **Revision schedule:** a topic enters the queue 1 day after you flag it or miss something. A successful revision that was actually due moves it to the next interval (3, 7, 14, 30 days); after the fifth it graduates. "Hard" retries after half the interval; "forgot" steps back two stages. Practising early is logged but never advances the schedule. A weak in-session quiz overrides an optimistic self-grade.
- **Adaptive difficulty:** practice aims each topic at your recent accuracy: up above 85%, down below 50%. Questions you missed are picked far more often.
- Progress never leaves your browser. The only feature that talks to a third party is the optional AI quiz with a **keyed** provider, and only after you add a key and choose to generate; the on-device Chrome option makes no network calls at all (see below). Settings has export, import and reset.

## Develop

Requires Node 18+ (no `npm install` needed).

```bash
cd learning-platform
node scripts/validate-content.mjs          # validate catalog + topics (add --strict to require all topics)
node scripts/check-python-snippets.mjs content/topics/*.json   # execute every runnable Python sample in the lessons
node --test tests/                          # unit tests (engine, markdown, store, search, content, demos, AI client and key protection)
node scripts/gen-learnings-index.mjs --write   # refresh ../LEARNINGS.md, the index of every Markdown file in the repo (a test fails if it is stale)
node scripts/stats.mjs --write              # refresh the numbers in the READMEs from the real content (a test fails if they drift)
node scripts/build.mjs                      # builds ./dist (gitignored); add --lenient while editing topics to skip files that do not validate yet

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

It visits every topic and tab, drives quizzes, exercises, revision, practice, interviews, flashcards, the map, search and reset, and the AI quiz against a local fake provider (including rate-limit, cancel, the encrypted vault and unlock flow, and checks that the key never appears in storage, request bodies or diagnostics). It also checks for console errors (which includes any CSP violation) and failed requests, and checks full-width layout with no horizontal overflow at five viewport sizes.

## Deploy to GitHub Pages

1. Push this to `main` (the workflow in `.github/workflows/pages.yml` runs on every push to `main`, or run it manually from the Actions tab).
2. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. The workflow validates content (strict), runs the lesson Python samples and unit tests, builds with the correct base path, checks the output, runs the browser smoke test, and deploys `learning-platform/dist`. The smoke-test step is marked `continue-on-error`, so a browser-test failure is visible in the log but does not block a deploy; every other step does.

The site is about 60 MB, mostly images that the notes already reference (only referenced images are copied; the 10,000 CNN training images and datasets are not published). The GitHub Pages limit is 1 GB. The workflow has run successfully on GitHub's runners (all steps, including the browser smoke test, passed on the first deployment). A new deployment usually goes live within a couple of minutes of a push to `main`; check the Actions tab if the site looks out of date.

**Caching.** GitHub Pages sends `cache-control: max-age=600` for every file, so without care a browser can run an old `main.js` next to a new `index.html` for up to ten minutes after a deploy (which showed up as "Page not found" on a route that had just been added). The build prevents this by stamping every module import, stylesheet, script and data request with `?v=<id>`, an id derived from the file contents, so each deploy is one consistent set of files; `check-dist.mjs` fails the build if anything is unstamped. To reproduce Pages-style caching locally, use `node scripts/serve.mjs --base /Learnings/ --cache 600`. The first visit after a deploy can still show the previous version for up to ten minutes if `index.html` itself is cached; that version is internally consistent, so nothing breaks.

## Offline use

The build writes `dist/sw.js`, a service worker that precaches the HTML shell, every stamped script and stylesheet, and the content bundle (`learnings-<build id>` cache), and caches library notes and images you open (capped at 150 entries). It handles only same-origin GET requests inside the site folder: **AI provider calls, a local Ollama server and every POST are never intercepted**, so keys and learner data do not pass through it. The HTML shell is always revalidated; a new version installs in the background and a banner offers "Reload now", so code never changes under you mid-quiz. Settings has "Make the app work offline" (turning it off unregisters the worker and deletes its caches) and "Clear offline data". `check-dist.mjs` verifies the worker matches the build. The first visit needs a connection; offline mode needs HTTPS or `localhost`. To retire the worker in an emergency, ship a build whose `sw.js` just calls `self.registration.unregister()`.

## AI quiz (no key on-device, or bring your own key)

`#/ai-quiz` asks an AI model to write multiple-choice questions **from a lesson's text**, validates them, and runs them like a normal quiz. There is no server. You can use either Chrome's on-device model (no key) or a provider with a key you supply, called directly from your browser. AI results are practice only; they never change mastery or the revision schedule.

**No key: Chrome built-in AI (on-device).** Uses Chrome's [Prompt API](https://developer.chrome.com/docs/ai/prompt-api) (Gemini Nano) so the model runs on your computer and nothing is sent anywhere. Requirements from Chrome's documentation: desktop Chrome (the docs list 148+) on Windows, macOS, Linux or a Chromebook Plus; at least 22 GB of free disk space; a GPU with more than 4 GB of VRAM or 16 GB of RAM with 4+ cores; a one-time model download that must be started with a click (use the "Download model" button). It is a small model: up to 5 questions per quiz, simpler questions, and more of them get rejected by the validator. Output is English. If your browser reports it as unavailable, the page says so and you can pick another provider. The integration was tested against a mock of the documented API; it could not be run against the real model on the development machine, where Chrome reported the model as unavailable, so treat first-hand results on your hardware as the real test.

| Provider (with a key) | Cost (as researched 2026-11-30; verify before relying on it) |
|---|---|
| Google Gemini | Has a free tier; limits are per project and shown in AI Studio. Default model `gemini-flash-latest` is Google's documented alias for the newest Flash model |
| Groq | Free tier without a card, rate-limited |
| OpenRouter | Routes to many models; some are offered free |
| DeepSeek | Pay-as-you-go; a free starter credit could not be confirmed from an official page |
| OpenAI | The API is billed separately from ChatGPT; no free API tier was confirmed |
| Ollama / any OpenAI-compatible URL | Free and local; start Ollama with `OLLAMA_ORIGINS` allowing this site |

ChatGPT (the app) and Gemini (the app) are not APIs: you need an API key from the provider's developer console. Browser access (CORS) was checked with unauthenticated preflight requests from the Pages origin for Gemini, DeepSeek, Groq, OpenRouter and OpenAI; Ollama must be configured to allow the site's origin.

**How your key is protected (keyed providers)**

- With the on-device model there is no key and no network request at all. For keyed providers, the key is sent only to the provider endpoint it was saved for: the saved key is bound to the provider and origin, and changing either clears the field. Requests carry the key in a header (never the URL), with no cookies, no referrer, caching off, and redirects refused.
- By default the key lives in `sessionStorage` for the current tab only. "Remember on this device" stores it **encrypted** (AES-256-GCM, key derived from your passphrase with PBKDF2-SHA-256, 600,000 iterations); the decrypted key is held in memory only and you unlock it per page load. Encryption matters here because all GitHub Pages sites under one user share an origin and therefore share `localStorage`.
- Never written to progress, exports or backups; never logged (the logger scrubs it, and provider error text is masked); never rendered into the page. Resetting all progress removes it too.
- A strict Content-Security-Policy (no inline or third-party scripts, no plugins) blocks the usual way a script-injection bug would steal a key. Model output is untrusted: it must pass the same validator as authored questions and is only shown through the escaping Markdown renderer.
- Only the chosen lesson's text and your settings are sent; never your progress, notes or answers. Free tiers of some providers may use prompts to improve their products, so read their terms.

Use a key with a low spending limit, and revoke it in the provider's console if you ever suspect exposure. A browser extension or a compromised device can still read what you type; no web page can fully defend against that.

## Repository layout

```
learning-platform/
  content/catalog.json     categories, topics, prerequisite graph, learning paths (authoritative structure)
  content/topics/*.json    one authored file per topic (lesson, quiz, exercises, interview, flashcards)
  docs/CONTENT-SCHEMA.md   the content format and authoring rules
  docs/REPO-NOTES-ISSUES.md  mistakes found in the original notes while writing the lessons
  scripts/                 build, validate, serve, check-dist, check-python-snippets, gen-learnings-index, e2e-smoke
  web/                     the app: index.html, css/, js/ (core, lib, engine, ui, views)
  tests/                   node:test unit tests
```

Architecture notes: `web/js/engine/*` is pure logic (no DOM, injectable clock and RNG) and is where the revision scheduler, mastery, adaptive recommendations and session builders live. Content is JSON, separate from UI code. The build converts notes and notebooks to Markdown under `dist/notes/`, builds an inverted search index, and bundles topics into one `content.json`.

## Add or improve content

Edit or add `content/topics/<id>.json` following [docs/CONTENT-SCHEMA.md](docs/CONTENT-SCHEMA.md), register new topics in `content/catalog.json` (the validator checks the prerequisite graph is acyclic), then run `node scripts/validate-content.mjs` and `node scripts/check-python-snippets.mjs content/topics/<id>.json`. Python blocks that cannot run standalone must set `"run": false`.

## Known limitations

- Exercises and short answers are self-assessed (with checklists and key-point ticking); code is not executed in the browser.
- AI-generated questions can be wrong. They are grounded in the lesson and validated for format, not for truth; the lesson is the source of truth. The AI quiz was never run against a real model during development: keyed providers were tested against a local fake server that speaks the same wire formats, and the on-device option against a mock of Chrome's documented API (Chrome on the development machine reported the model as unavailable). Treat your own first run as the real test.
- Notebook outputs and remote images in library notes are not shown; code files open on GitHub.
- Offline mode caches library notes only after you have opened them; uncached notes show a clear message instead of failing silently. Progress is still per browser profile.
- Text highlighting inside lessons is not offered (anchoring to rendered Markdown is fragile); section notes are.
- Progress lives in one browser profile; use Export/Import to move it between devices.
- Library notes are shown as written, including the mistakes catalogued in `docs/REPO-NOTES-ISSUES.md`.
