# Lobby and join

## What it does

- The host opens `/admin` on the TV: a QR code and the join address, the players, the Collection tiles, the speaker and "Start gry".
- A guest scans the code, types a name, picks one of 12 avatars ("Wylosuj" picks a free one) and joins. The phone then waits in the lobby. Limit: a game has 10 players at most, so 12 avatars are enough.
- Players pick PL / EN on the join and lobby screens (kept in localStorage). The TV is always Polish.
- Name rules (server): trimmed, 1-10 characters, first letter a capital, no duplicate (case and Polish letters are ignored). Up to 10 players.
- An avatar belongs to one player. The join form reads the taken list when it opens and again just before the join. A start pick that was taken meanwhile changes silently. An avatar the guest chose gives `avatar-taken`. Without an avatar (a player the host added, an old client) the server gives the first free one.
- The host can add a player without a phone ("Dodaj gracza bez telefonu") and remove any player (with a confirmation).
- A phone keeps its seat (player id and token) in localStorage. A reload or a lost Wi-Fi gives the same player: the phone asks the server to set the stream cookie again from the stored token, then opens the stream. Too many joins in a minute are refused with a readable message (`too-many-joins`). A phone that lost its seat cannot take the old name: the host removes the old player first.
- A guest who joins during a running game is a late player: one starting card, 2 tokens, and a place at the end of the order from the next round. With no card left in the deck the join is refused (`no-cards`).
- A removed player's phone gets "Zostałeś usunięty z gry" and "Dołącz ponownie" (forgets the seat). The server keeps the removed seats in `game.removed` until the game document is replaced.
- "Start gry" is disabled while something is missing ("Brakuje: ..."). The server checks the same things again.

## Design

Design notes:
- The lobby keeps the speaker picker in its side panel (not in the settings window).
- The server counts the name limit in characters. The input fields use HTML `maxLength` (UTF-16 units), so an emoji takes two places there.

## Code

- `src/server/game/lobby.ts` - join rules, names, avatars, late players.
- `src/server/player/playerRoutes.ts` - join and the phone stream. `src/server/host/hostRoutes.ts` - the join link and QR code.

## Decisions and limits

- Player colours (`PLAYER_COLORS`) are for accents only. A saved game with the old palette is read with the new colour of the same index (`OLD_PLAYER_COLORS`).
- An old saved game without avatars gets free ones when it is read, and its undo steps are cleared.
- The QR address is `MUSIC_PARTY_PUBLIC_URL`. When it is empty, the phones get the LAN address of the machine (dev) or the address the host screen uses.
- The host screen has no password (see Invariants in `../architecture.md`).
- In dev, `localhost` redirects to `127.0.0.1`: the Spotify return address must be a loopback IP.
- The QR code is dark (`#0E0F1A`) on the light card of the design (`#F4F1EA`): phones read dark-on-light codes best.
- The join body caps a name at 200 characters. The rules give the readable `name-too-long` error for a long name.
- `GET /api/avatars` greys out the taken avatars in the join form. The list may be a little old, so the server checks the pick again at the join.
- `POST /api/player/session` sets the seat cookie again: a reloaded phone has its token in `localStorage` and may have lost the cookie. The cookie path is `/api/player`, so it never goes to the host routes.
- `POST /api/host/players` adds a player without a phone, with the same name rules and the same late-join rule as a phone join.
- `seatIdIncludingRemoved` also finds the seat of a removed player: that phone then gets the "removed" view.
- `LobbyPanel` reads the one-shot `?spotify=<reason>` of the login callback and removes it from the address, so a reload does not show it again. The problem "not connected" is only the red alert above, not a second message. `startMissing` asks for the speaker only after Spotify is connected, because the speaker list needs Spotify.
- `useMusic` reads the speaker list again on window focus: the host may have switched the speaker on in another app.
- `PhoneScreen` shows the join form again when the server refuses the stream of a seat it does not know. The stream cookie is set from the token in `localStorage`: after a reload, and again when the stream was refused (`POST /api/player/session`). The join answer sets it too. `JoinForm` keeps `isAvatarChosen`: it is false while the pick is only the form's own random start, and such a pick may change at the join without asking. The join reads the taken list again first, because another phone may have taken the pick since the list was read.
