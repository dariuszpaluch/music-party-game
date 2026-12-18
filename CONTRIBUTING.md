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

## Licence

Your contribution is under the [MIT licence](LICENSE) of the project.

## Security

Do not report a security hole in a public issue. Use GitHub private vulnerability reporting: the "Security" tab of the repo, then "Report a vulnerability".
