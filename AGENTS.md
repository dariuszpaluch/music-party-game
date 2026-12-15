# music-party

## Docs

- Docs live in `docs/features/<feature>.md` (index: `docs/features/README.md`).
- There is no build log (`docs/tasks.md`). Do not create one. History stays in git.
- `docs/party.md` is a how-to for the host at a party.

## Design

- The design is the Claude Design canvas: https://example.com/private-design . Each board is a file `project/<Board>.dc.html` (for example `project/Host-Lobby.dc.html`). Use the claude-artifacts tools `list_files` and `read_file` on that artifact to read a board.
- Do not copy canvas files into the repo.
- When the app differs from a board on purpose, write it in the `## Design` section of the feature doc.
