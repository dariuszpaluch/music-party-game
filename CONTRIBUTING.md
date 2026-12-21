# Contributing

Thank you for your interest. This is a small hobby project, and help is welcome.

## Bugs and ideas

Open a GitHub issue. For a bug, say what you did, what you expected and what happened. Add the log lines from the terminal if you can. Remove any Spotify tokens or keys first.

## Pull requests

1. Fork the repo and make a branch.
2. Make a small change. Add or change tests for it.
3. Run `pnpm check`. It runs the name check, format, lint, typecheck and Jest.
4. For a change of the screens or the game flow, run the e2e specs that it can break (see [AGENTS.md](AGENTS.md)).
5. Open the pull request. Every commit must be a [conventional commit](https://www.conventionalcommits.org) (`feat:`, `fix:`, `docs:`, ...). Commit lint checks it, and the release is computed from the messages. The release runs on `master` and needs no npm publish, no changelog file and no commit back. A dependency update (`chore(deps)`, from Renovate) ships as a patch. Other `chore:` commits do not release.

Code rules, and the rules for docs and comments, are in [docs/code-style.md](docs/code-style.md).

## Development

```bash
pnpm test        # Jest, with the game simulator (random games, fixed seed)
pnpm test:e2e    # Playwright: desktop, android, ios (e2e/, own game per test)
pnpm check       # name check, format, lint, typecheck (app and tests) and Jest
pnpm docs:screenshots  # makes the README screenshots in docs/images/ again (run it by hand after a change of the look)
```

`pnpm dev` also writes every request line, and the clicks of every open page, to `dev-logs/dev.log` (git ignores it). The terminal shows the same request lines in dev and in production.

`tsc` is TypeScript 7 (the native compiler), installed as `@typescript/native`. The `typescript` package is TypeScript 6, because ts-jest and ts-node need the JS compiler API, and TypeScript 7 has no stable one.

The map of the code is in [docs/architecture.md](docs/architecture.md). How to run the app: [docs/setup.md](docs/setup.md).

## CI and releases

Pull requests run lint, format, typecheck, Jest, build and e2e (desktop, android, ios). Every push to `master` runs `.github/workflows/release.yml`. It runs the same checks first (the CI workflow, with the e2e tests). Then, when `feat:`, `fix:` or `chore(deps):` commits are new, it pushes `ghcr.io/dariuszpaluch/music-party-game:<version>` (amd64, arm64) and creates the tag and the GitHub Release. The release tools are in `devDependencies` (lockfile), and every action is pinned by commit SHA. Renovate keeps both up to date.

## Licence

Your contribution is under the [MIT licence](LICENSE) of the project.

## Security

Do not report a security hole in a public issue. See [SECURITY.md](SECURITY.md).
