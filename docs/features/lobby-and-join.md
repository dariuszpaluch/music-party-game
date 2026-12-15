# Lobby and join

## What it does

- The host opens `/admin` on the TV. It shows a QR code and the join address, the players at the table, the deck tiles, the speaker and "Start gry".
- A guest scans the code and opens the phone page. The guest types a name, picks one of 12 avatars ("Wylosuj" picks a free one) and joins. The phone then waits in the lobby.
- Name rules (server): trimmed, 1-10 characters, first letter a capital, no duplicate (case and Polish letters are ignored). Up to 10 players. The phone makes the first letter a capital while typing.
- An avatar belongs to one player. A taken avatar is greyed out on the join form. The form reads the taken list when it opens and again just before the join. A start pick that was taken meanwhile changes silently. An avatar the guest chose gives `avatar-taken`.
- Without an avatar (a player the host added, an old client) the server gives the first free one. 12 avatars and 10 players mean a free one always exists.
- The host can add a player without a phone ("Dodaj gracza bez telefonu") and remove any player ("Gracze" window, with a confirmation).
- A phone keeps its seat (player id and token) in localStorage. A reload or a lost Wi-Fi gives the same player. A phone that lost its seat cannot take the old name: the host removes the old player first.
- A guest who joins during a running game is a late player: one starting card, 2 tokens, and a place at the end of the order from the next round. With no card left in the deck the join is refused (`no-cards`). After the game ended, a new player just waits for the next game.
- A removed player's phone gets "Zostałeś usunięty z gry" and "Dołącz ponownie" (forgets the seat, shows the join form). The server keeps the removed seats in `game.removed` until the game document is replaced.
- "Start gry" is disabled while something is missing. The TV says "Brakuje: ..." (Spotify, speaker, deck, players). The server checks the same things again.
- The player language (PL / EN) is chosen on the join and lobby screens and kept in localStorage. The TV is always Polish.

## Design

Boards: `Host-Lobby`, `Host-Lobby-NoSpotify`, `Host-NoPhone-Lobby`, `Host-Players`, `Phone-Join`, `Phone-Lobby`.

Differences from the canvas:
- The join screen keeps an intro line ("Pokażemy je na telewizorze...") that explains who sees the name.
- "Wylosuj" is 44 px high (canvas 40 px): the layout rule is 44 px touch targets.
- The lobby has the speaker picker in its side panel. The canvas has none. The speaker test is the icon next to "Spotify".
- The "Brakuje" alert is amber like the canvas.
- The server counts the name limit in characters. The input fields use HTML `maxLength`, which counts UTF-16 units, so an emoji takes two places there.
- The lobby page does not scroll. Deck tiles and player cards scroll inside their lists on a low screen (1440x810).
- The canvas has "Zagraj za gracza" in the players window. It was removed (see `host-controls.md`, no-phone mode).

## Code

- `src/server/game/lobby.ts` - join rules, names, avatars, late players.
- `src/server/player/playerRoutes.ts` - `POST /api/join`, `GET /api/avatars`, the phone's view and stream.
- `src/server/host/hostRoutes.ts` - the join link and QR code, add and remove players.
- `src/shared/avatars.ts` - the 12 avatars. The pictures are in `src/public/avatars/`.
- `src/frontend/host/HostScreen.tsx`, `LobbyPanel.tsx`, `LobbyPlayers.tsx`, `StartButton.tsx`, `startMissing.ts` - the lobby.
- `src/frontend/phone/JoinForm.tsx`, `PhoneLobby.tsx`, `PhoneRemoved.tsx`, `seat.ts` - the phone side.

## Decisions and limits

- Player colours (10, `PLAYER_COLORS` in `src/shared/game.ts`) are for accents only. A saved game with the old palette is read with the new colour of the same index (`OLD_PLAYER_COLORS`).
- An old saved game without avatars gets free ones when it is read, and its undo steps are cleared.
- The QR address is `MUSIC_PARTY_PUBLIC_URL`. When it is empty, the phones get the LAN address of the machine (dev) or the address the host screen uses.
- The host screen has no password: the game runs only at home. Anyone on the network can open `/admin` and call `/api/host/*`.
- In dev, `localhost` redirects to `127.0.0.1`: the Spotify return address must be a loopback IP.

## Tests

- Jest: `server/game/lobby.test.ts`, `server/game/state.test.ts`, `server/app.test.ts`, `shared/avatars.test.ts`, `frontend/shared/name.test.ts`, `frontend/host/startMissing.test.ts`, `frontend/phone/PhoneScreen.test.tsx`.
- e2e: `join.spec.ts`, `lobby.spec.ts`, `layout.spec.ts`.
