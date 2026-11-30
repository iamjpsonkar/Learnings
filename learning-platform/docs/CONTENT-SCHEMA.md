# Content schema

Each curated topic is one JSON file: `content/topics/<topic-id>.json`. Structure (id, title, category, level, prerequisites, related) lives in `content/catalog.json` and is **authoritative** — a topic file must repeat the same `id` and must not redefine those fields. Validate with:

```bash
node scripts/validate-content.mjs                 # all topics
node scripts/validate-content.mjs content/topics/docker-fundamentals.json   # one file
```

Strings may use a small Markdown subset: paragraphs, `-` lists, `1.` lists, `**bold**`, `*italic*`, `` `code` ``, links `[t](https://…)`, tables, and fenced code blocks. Raw HTML is not rendered. Escape JSON properly (`\n`, `\"`).

## Grounding rule (important)

Repository-specific claims must come from the files listed in `sources`, which you must actually read. Mark each lesson section with `origin`:

- `"repo"` — taken from or directly based on the repository notes/code in `sources`.
- `"supplement"` — added background knowledge that the repo does not cover. Never present supplement material as if the repo said it.

Never invent file paths, commands, or behaviours. If you are unsure of a technical detail, leave it out.

## Topic file

```jsonc
{
  "id": "dsa-sorting-searching",            // = catalog id
  "summary": "One sentence, <= 200 chars.",
  "minutes": 30,                            // honest estimate of lesson reading time
  "tags": ["sorting", "binary search"],
  "sources": [ { "path": "DS_ALGO/README.md", "note": "Sorting section" } ],   // repo-relative, must exist
  "recap": {                                // used by revision sessions
    "summary": "2-3 sentences.",
    "keyPoints": ["5-8 short bullet strings"],
    "definitions": [ { "term": "Stable sort", "meaning": "…" } ]   // 3-6
  },
  "sections": [ /* see below */ ],
  "mistakes": [ { "id": "m1", "title": "…", "wrong": "what people believe/do", "why": "why it is wrong", "fix": "what to do instead" } ],  // 3-5
  "quiz": [ /* questions */ ],              // >= 8
  "exercises": [ /* exercises */ ],         // >= 3
  "interview": [ /* interview questions */ ],// >= 5
  "flashcards": [ { "id": "f1", "kind": "concept|definition", "front": "…", "back": "…" } ]  // >= 8
}
```

All `id`s inside a topic file must be unique within their list and match `^[a-z0-9][a-z0-9-]*$`.

## Sections

`sections` is the ordered lesson. Use these `kind`s in roughly this order (omit a kind only when it genuinely does not apply): `intro`, `why`, `concepts`, `how`, `example`, `code`, `mistakes`, `best-practices`, `advanced`, `related`.

```jsonc
{ "id": "how-it-works", "kind": "how", "title": "How it works", "level": "beginner|intermediate|advanced",
  "origin": "repo|supplement", "blocks": [ /* blocks */ ] }
```

Keep sections digestible: no block of plain text longer than ~150 words; prefer a diagram, table, or example. Order content beginner → advanced; put deep material in `expand` blocks. A `mistakes` section should summarise the topic's `mistakes` list as a short md block (do not duplicate wording; the interactive mistakes list is rendered separately). The `related` section is a short md paragraph; topic links are rendered from the catalog automatically.

## Blocks

| `t` | Fields | Notes |
|---|---|---|
| `md` | `text` | Markdown. |
| `code` | `lang`, `code`, `caption?`, `file?` | `lang`: python, javascript, bash, yaml, json, sql, dockerfile, nginx, html, css, hcl, text. `file` = repo path if the snippet comes from a real file (must exist). Code must be correct and, where it claims to run, runnable. |
| `callout` | `tone` (`tip`/`warn`/`note`), `title?`, `text` | |
| `tabs` | `tabs: [{label, blocks}]` | Different explanations/use-cases/languages. 2–4 tabs. |
| `reveal` | `prompt`, `hint?`, `blocks` | Click-to-reveal mini challenge: learner thinks first. |
| `expand` | `title`, `blocks` | Collapsible advanced detail. |
| `compare` | `title`, `columns: [A, B, …]`, `rows: [{label, cells: [..]}]` | Interactive comparison of 2–4 related concepts. Cells are short strings (inline Markdown). |
| `diagram` | `title`, `direction` (`LR`/`TB`), `nodes: [{id, label, detail, group?}]`, `edges: [[from, to, label?], …]`, `caption?` | Auto-laid-out; clicking a node shows its `detail` (1–2 sentences). 4–12 nodes. `group` is any short string; same group = same colour. |
| `stepper` | `title`, `steps: [{title, text, highlight?: [nodeId…]}]`, `diagram?` (same fields as `diagram`, without `title`) | Step through a process; `highlight` lights nodes of the attached diagram. 3–8 steps. |
| `timeline` | `items: [{label, text}]` | |
| `image` | `src`, `alt`, `caption?` | `src` is a repo path to an existing image that the repo notes already use (e.g. `KUBERNETES/assets/…png`). |
| `demo` | `id` | Interactive simulator. Allowed ids: `sorting`, `binary-search`, `token-bucket`, `lru-cache`, `load-balancer`, `cidr`, `dp-grid`, `reconcile-loop`. Only use a demo where it matches the topic. |

## Questions (`quiz`)

```jsonc
{ "id": "q1", "type": "mcq|multi|tf|short", "kind": "concept|code|debug|scenario", "difficulty": 1,   // 1 beginner, 2 intermediate, 3 advanced
  "prompt": "…", "code": { "lang": "python", "code": "…" },   // code optional (required for kind code/debug)
  "options": ["…","…","…","…"],     // mcq/multi: 3-5 options
  "answer": 2,                      // mcq: index; multi: [0,2]; tf: true/false; short: omit
  "accept": ["token bucket"],       // short only: lower-case keywords/phrases; any one matching (case-insensitive substring) counts
  "modelAnswer": "…",               // short only: shown after checking
  "explain": "Why the answer is right (1-3 sentences).",
  "wrong": { "0": "why option 0 is wrong", "1": "…" },    // mcq/multi: explain EVERY wrong option you can
  "hint": "A nudge that does not give the answer away." }
```

Mix types and kinds across the bank: at least 2 `tf`, 1 `multi` or `short`, 1 `code` or `debug`, 1 `scenario`, and difficulties 1–3. Distractors must be plausible. No “all of the above”. For `debug`, show buggy code and ask what is wrong / what the fix is.

## Exercises

```jsonc
{ "id": "e1", "title": "…", "difficulty": 1, "kind": "concept|code|debug|scenario|design|implementation",
  "objective": "What the learner will be able to do.", "concepts": ["…"],
  "statement": "Markdown problem statement.",
  "starter": { "lang": "python", "code": "…" },          // optional
  "hints": ["first nudge", "stronger nudge", "near-answer"],   // 2-3, progressive
  "expected": "Markdown: what a correct outcome looks like.",
  "checklist": ["Self-check criteria the learner ticks off (3-5)"],
  "solution": [ /* blocks (md/code) */ ],
  "explanation": "Why the solution works; common alternative approaches.",
  "extra": "Optional additional challenge (Markdown)." }
```

Include a mix: at least one difficulty 1, one 2, one 3, and at least one `debug` or `scenario` or `design`. Exercises must be doable from the lesson plus the repo sources. Code solutions must be correct.

## Interview questions

```jsonc
{ "id": "i1", "level": 1, "type": "conceptual|coding|scenario|debugging", "question": "…",
  "hint": "…", "answer": "Markdown model answer with an example where useful.",
  "keyPoints": ["3-6 short points a strong answer covers; learners tick these when self-grading"],
  "commonWrong": [ { "answer": "A tempting incorrect answer", "why": "Why it is wrong" } ],
  "followups": [ { "q": "Interviewer follow-up", "a": "Answer (Markdown)" } ] }
```

Questions must reflect what real interviews for this subject ask (not generic filler). Cover levels 1–3 and at least two `type`s. 1–3 follow-ups per question (at least 3 questions with follow-ups).

## Authoring checklist

1. Read every file in `sources` (and more if the topic needs it) before writing.
2. Teach the *why* and *how*, not just the *what*; define terms on first use; use an analogy only where it truly helps.
3. 8–11 sections, at least 1 `diagram` or `stepper`, 1 `compare` or `tabs`, 2 `reveal` challenges, 2+ `code` blocks, 1+ `expand`.
4. Address real misconceptions in `mistakes`.
5. Run the validator on your file(s) and fix every error and warning before finishing.
6. Python code blocks are executed by `node scripts/check-python-snippets.mjs content/topics/<id>.json`. If a python block cannot run standalone (needs Flask, Django, a database, the network, or is only a fragment), set `"run": false` on that block (it keeps syntax highlighting) and be extra careful that it is accurate. Prefer making short snippets self-contained so they can be verified. Non-Python code cannot be run automatically, so check it by careful reading.
