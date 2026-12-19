# Music Party - rules for contributors and coding agents

## Docs

- Docs live in `docs/features/<feature>.md` (index: `docs/features/README.md`). `docs/architecture.md` is the map of the code. `docs/party.md` is a how-to for the host at a party.
- When the app differs from the intended design on purpose, write it in the `Design notes` list of the feature doc.

## Words

- [GLOSSARY.md](GLOSSARY.md) names the terms of the game. Use its words in code, UI text, tests and docs. Do not use its _Avoid_ words.
- The Polish UI uses the `_PL_` word of a term.
- Add a new term to the glossary before you use it.
- [docs/code-names.md](docs/code-names.md) lists the old code words and the new word for each. `pnpm check` fails on an old word.

## Code style

Run `pnpm check` before you commit, and fix every error your change added.
Read [docs/code-style.md](docs/code-style.md) when you plan a feature or review a change.

## Commits and writing

- Commits are [conventional commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `docs:`, ...). The message describes the change.
- Write in plain English: short sentences, common words, one idea per sentence.

## Tests

- `pnpm check` runs the name check, format, lint, typecheck (app and tests) and Jest. Run it before a commit.
- Jest tests sit next to the code (`*.test.ts(x)`). The game simulator (`src/simulation/`) plays random games with a fixed seed. A rule that has many inputs goes to Jest.
- Do not create or update visual snapshot files.

### Functional tests (e2e)

Playwright tests are in `e2e/`. Each test starts its own app (`e2e/server.ts`: in-memory store, fake speaker) on port 3108. They are for the paths of the user and the behaviour of the whole system, not for a rule with many inputs.

- `page` is the guest's phone. The TV is its own 1440x810 context in every project.
- Projects (`playwright.config.ts`): `android` (Pixel 7) runs the game tests and skips `@desktop-only`. `desktop` (Desktop Chrome) skips `@phone-only`. `ios` (iPhone 15, WebKit) runs only tests tagged `@ios`. When you fix a bug that shows only in Safari or on iOS, add a test tagged `@ios`.
- A test never waits for a game clock. The e2e server moves the game's clock instead (`party.endClock()`).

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
