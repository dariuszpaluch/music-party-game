# Music Party feature docs

One file per feature, with the sections What it does, Design, Code (1-3 entry points) and Decisions and limits. A doc with a large rule set may add one more section. No test lists: the tests name themselves. The map of the code, the invariants and the shared parts: [../architecture.md](../architecture.md). Update the file in the same commit as the behaviour. Where the app differs from the design on purpose, a "Design notes" list says so.

- [lobby-and-join.md](lobby-and-join.md) - the TV lobby, joining from a phone, avatars, names, the Turn skip of a join in a running game.
- [collections-and-songs.md](collections-and-songs.md) - Collections, the Song list, switching songs off, song edits.
- [years.md](years.md) - the Year check with MusicBrainz and AI, the Year statuses in the CSV and the Unsure years.
- [turn.md](turn.md) - Selection, Ask step, Answer step, answer check, clocks, reveal.
- [tokens.md](tokens.md) - earning tokens, skip and trade.
- [steal.md](steal.md) - the steal window, the thief, passing.
- [game-end.md](game-end.md) - target, last round, tie-break, ranking, end screens.
- [undo.md](undo.md) - "Cofnij ruch".
- [host-controls.md](host-controls.md) - footer, music bar, settings window, players window, full screen, the Phone host and the Host sheet.
- [music.md](music.md) - the Music sources and their order, Song files on the TV, Spotify login, speaker, volume, covers.
- [phoneless-players.md](phoneless-players.md) - Phoneless players: the host plays for them.
- [intro-and-rules.md](intro-and-rules.md) - the intro and the rules screens.
- [ui.md](ui.md) - design system: tokens, colour roles, shared components.
- [realtime-and-state.md](realtime-and-state.md) - saved game, SSE views, what screens may see, logs.
- [simulation.md](simulation.md) - the game simulator and the party e2e tests.
