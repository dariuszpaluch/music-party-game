# Music Party - rules for contributors and coding agents

## Docs

- Docs live in `docs/features/<feature>.md` (index: `docs/features/README.md`). `docs/architecture.md` is the map of the code. `docs/party.md` is a how-to for the host at a party.
- When the app differs from the intended design on purpose, write it in the `Design notes` list of the feature doc.

## Code style

- TypeScript with `strict`. No `any`: derive types from the code, so they follow a change.
- Arrow functions (regular methods in classes). `const` by default, never `var`.
- Early returns instead of deep nesting. Small functions with one job. Prefer pure functions, and inject time and random so tests can control them.
- Semicolons, 2 spaces (`.editorconfig`). `oxfmt` and `oxlint` are the formatter and the linter.
- CSS Modules for styles. Icons come from `lucide.json` (`pnpm icons:lucide`) or are drawn by hand.
- Commits are [conventional commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `docs:`, ...). The message describes the change.
- Write in plain English: short sentences, common words, one idea per sentence.

## Docs and comments

Write down only what the code cannot say. Names and types say what the code does. Git says how it changed.

**Docs** (`docs/`) hold the knowledge of a whole feature or of many files:

- The rules and behaviour of a feature: what must happen. Without them, nobody can tell a bug from the intended behaviour.
- Invariants: what must never happen (e.g. "the phone never gets the year before the reveal").
- Decisions and limits: why it is built this way, and where the app differs from the design on purpose.
- A short map of the code: which module does what, by module and symbol names, not by lists of files.

Do not copy into docs what the code or the tests own: lists of props, formulas, every file. Change the doc in the same commit as the behaviour.

**Comments** hold the knowledge of one line or one function:

- Why the code is like this when the simple way does not work, so nobody "simplifies" it or tries the same change again.
- A workaround: the cause and a link to the bug or the spec.
- The contract of a function or a value: units, edge cases. Put a note on a declaration in `/** */` (the editor shows it on hover), and a note inside the code in `//`.
- The source and the licence of copied code.

Change a comment in the same commit as its code. Delete it when its reason is gone.

**Neither:**

- No comment or JSDoc that repeats a name, a type or the next line. No types in `@param` / `@returns`. If code needs a comment to be understood, rename or split it first.
- No history (ticket ids, "moved from", "was X before"): it goes into the commit message or the PR.
- A rule that must hold goes into a test. A comment does not fail.

**Mockups:** none in the repo (no HTML or PNG files of a design).

## Tests

- `pnpm check` runs the name check, format, lint, typecheck (app and tests) and Jest. Run it before a commit.
- Jest tests sit next to the code (`*.test.ts(x)`). The game simulator (`src/simulation/`) plays random games with a fixed seed. A rule that has many inputs goes to Jest.
- Do not create or update visual snapshot files.

### Functional tests (e2e)

Playwright tests are in `e2e/`. Each test starts its own app (`e2e/server.ts`: in-memory store, fake speaker) on port 3108. They are for the paths of the user and the behaviour of the whole system, not for a rule with many inputs.

- `page` is the guest's phone. The host screen is its own 1440x810 context in every project.
- Projects (`playwright.config.ts`): `android` (Pixel 7) runs the game tests and skips `@desktop-only`. `desktop` (Desktop Chrome) skips `@phone-only`. `ios` (iPhone 15, WebKit) runs only tests tagged `@ios`. When you fix a bug that shows only in Safari or on iOS, add a test tagged `@ios`.
- A test never waits for a game timer. The e2e server moves the game's clock instead (`party.endClock()`).

### Tests while you build

The machines that run the tests can be small, and a full e2e run takes long.

- After a change, run only the specs you wrote or changed and the specs of the flows your change can break, e.g. `npx playwright test e2e/steal.spec.ts --project=android`. CI runs the whole suite on every pull request.
- When you fix a failure, run only the failed test first (`--last-failed`, `--max-failures=1`), then the related specs.
- The config runs one worker. Do not raise it.
- When you changed only e2e specs since the last run, set `E2E_NO_BUILD=1`: the run uses the `build/` of the last run.
- A stopped e2e run can leave its server on port 3108, and the next run fails with "already used". Find the pid with `ss -ltnp` and stop it with `kill <pid>`.
- Use one Chrome project per run. Run `ios` only for a Safari- or iOS-specific change, where WebKit can start.
- Run one heavy task at a time: e2e, Jest, typecheck or build. Two at the same time cause timeouts that CI does not have.
- On a timeout, look at the machine load and at what the test waits for. Do not make the test pass with a longer timeout or more retries.
- In your report, say what you ran and what is not checked yet. A partial run is not a full check.
