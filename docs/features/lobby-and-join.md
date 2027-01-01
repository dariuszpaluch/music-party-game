# Lobby and join

## What it does

- The host opens `/admin` on the TV: the **Join link** (a QR code and the address), the players, the Collection tiles, the speaker and "Start gry".
- A guest scans the code, types a name, chooses one of 24 avatars ("Wylosuj" chooses a free one) and joins. The phone then waits in the lobby. Limit: a game has 10 players at most, so 24 avatars are enough.
- The join form asks only for the name and the avatar. A taken avatar is grey, and a screen reader reads "zajęty" after its name.
- The avatars stand four in a row on every phone and scroll in their own box, with a scroll bar and a fade at the lower edge. The box goes down to the bar of the join button. It shows at least three rows and a part of the fourth: on a low screen (320x568) the form scrolls too.
- The start avatar of the form stands first in the box, so the guest sees it at once. After that the order does not change. "Wylosuj" scrolls to the new avatar.
- "Dołącz do gry" stands in a bar at the bottom of the screen and is always in view, also above an open keyboard. When the form is higher than the screen, it scrolls behind the bar to its end. When a join is refused, the form scrolls to the name field and the error text.
- The phone lobby has a full-width button "Zasady gry" under the card "Jesteś w grze!" and above "Na start", so the player list never pushes it down. It opens the same rules as the info icon, from the top, and "Wróć" goes back to the lobby.
- The phone of the Phone host also has the "Host" button in the lobby. It opens the Collection tiles, the target, the speaker, the volumes, "Gracze", "Ustawienia" and "Start gry" (`host-controls.md`).
- Players choose PL / EN on the join and lobby screens (kept in localStorage). The TV has its own PL / EN switch in its settings window (`host-controls.md`).
- Name rules (server): trimmed, 1-10 characters, first letter a capital, no duplicate (case and Polish letters are ignored). Up to 10 players.
- An avatar belongs to one player. The join form reads the taken list when it opens and again just before the join. A start avatar that was taken meanwhile changes silently. An avatar the guest chose gives `avatar-taken`. Without an avatar (a Phoneless player, an old client) the server gives the first free one.
- The host can add a **Phoneless player** ("Dodaj gracza bez telefonu") and remove any player (with a confirmation).
- The TV shows a card for each player and then a "czekamy…" tile. The tile has the size of a player card, also alone in a row. The "Dodaj" button has the height of its field (56 px).
- The player cards get smaller when more players join, so everybody stays in view. On a screen up to 1078 px high they are smaller for the same number of players. The device chip never covers the avatar. From 15 players the chip is only its icon. Up to 23 players fit a 1440x1080 TV without a scroll, and up to 9 players fit a 1440x810 TV. With more players the list of cards can scroll.
- A phone keeps its **Player key** (with the player id) in localStorage (`music-party-player-key`). A reload or a lost Wi-Fi gives the same player: the phone asks the server to set the stream cookie again from the stored key, then opens the stream. Too many joins in a minute are refused with a readable message (`too-many-joins`). A phone that lost its Player key cannot take the old name: the host removes the old player first.
- A guest who joins during a running game gets a **Turn skip**: one starting card, 2 tokens, and a place at the end of the order from the next round. With no card left in the deck the join is refused (`no-cards`).
- A **Removed player**'s phone gets "Zostałeś usunięty z gry" and "Dołącz ponownie" (forgets the Player key). The server keeps the removed players in `game.removed` until the game document is replaced.
- "Start gry" is disabled while something is missing ("Brakuje: ..."), on the TV and on the phone of the Phone host. The server checks the same things again before the Intro and after it.

## Design

Design notes:
- The lobby keeps the speaker picker in its side panel (not in the settings window).
- The server counts the name limit in characters. The input fields use HTML `maxLength` (UTF-16 units), so an emoji takes two places there.
- The card sizes have steps for more than 10 players, but the server lets in 10 at most.

## Code

- `src/server/game/lobby.ts` - join rules, names, avatars, the Turn skip of a join in a running game.
- `src/frontend/tv/lobby/lobbySizes.ts` - the sizes of a player card, from the number of players and the screen.
- `src/frontend/phone/lobby/JoinForm.tsx` - the join form and the bar of its button. `src/frontend/phone/lobby/AvatarGrid.tsx` - the avatars and their scroll. `src/frontend/phone/lobby/useVisibleArea.ts` - the part of the phone screen that an open keyboard leaves in view.
- `src/server/player/playerRoutes.ts` - join and the phone stream. `src/server/player/playerKey.ts` - the Player key of a request. `src/server/host/hostRoutes.ts` - the join link and QR code.

## Decisions and limits

- Player colours (`PLAYER_COLORS`) are for accents only.
- The QR address is `MUSIC_PARTY_PUBLIC_URL`. When it is empty, the phones get the LAN address of the machine (dev) or the address the TV uses.
- The TV has no password (see Invariants in `../architecture.md`).
- In dev, `localhost` redirects to `127.0.0.1`: the Spotify return address must be a loopback IP.
- The QR code is dark (`#0E0F1A`) on the light card of the design (`#F4F1EA`): phones read dark-on-light codes best.
- The join body caps a name at 200 characters. The rules give the readable `name-too-long` error for a long name.
- `GET /api/avatars` greys out the taken avatars in the join form. The list may be a little old, so the server checks the avatar again at the join.
- `POST /api/player/session` sets the Player key cookie (`mp_player_key`) again: a reloaded phone has its key in `localStorage` and may have lost the cookie. The cookie path is `/api/player`, so it never goes to the host routes.
- `POST /api/host/players` adds a Phoneless player, with the same name rules and the same Turn skip rule as a phone join.
- `playerIdIncludingRemoved` also finds a removed player: that phone then gets the "removed" view.
- The Player key had other names before: the local storage `music-party-seat` (with `token` for the key), the cookie `mp_seat` and the header `X-Player-Token`. The phone and the server still read them, so a phone that joined before the update gets its player back. They write only the new names. The phone moves a key from the old local storage name to the new one when it reads it.
- `LobbyPanel` reads the one-shot `?spotify=<reason>` of the login callback and removes it from the address, so a reload does not show it again. The banner of a game does the same (`takeLoginProblem`). The problem "not connected" is only the red alert above, not a second message. `startMissing` (`hostControls/start/`, for the TV and the phone) asks for the speaker only after Spotify is connected, because the speaker list needs Spotify. It asks for neither when every Song of the picked Collections has a Song file (`isSpotifyNeeded` in the answer of `/api/host/collections`, `music.md`). The lobby then shows only the music problems of the host's own actions.
- `useMusic` reads the music status when another screen changed it ([realtime-and-state.md](realtime-and-state.md)), and again on window focus: the host may have switched the speaker on in another app. The problem of a failed read goes away after the next good read. Only the newest read counts. The problem of a host action stays until the next host action.
- An open keyboard makes the page lower in Android Chrome (`interactive-widget=resizes-content` in `index.ejs`). iOS Safari covers the page instead, so `useVisibleArea` measures the covered part and the bar moves up by it. A pinch zoom also makes the visible part smaller, so the measure takes the zoom out: a zoom is no keyboard. The bar stands outside the `<form>`: a sticky bar cannot go above the top of its parent, and with a keyboard it has to.
- `AvatarGrid` draws its own scroll bar, because phones hide theirs until the first scroll. An avatar that moved to the first place keeps its number for a screen reader.
- An open keyboard on Android makes the avatar box lower, but never lower than its three rows and a part of the fourth. Its top and its scroll stay, so the avatars do not move while the guest types.
- `JoinForm` scrolls to the name field and to a rolled avatar by its own measurement, because `scrollIntoView` does not know about the bar or the iOS keyboard. It keeps free room around them, so the shadow of the bar does not cover them. An avatar that gets the keyboard focus stops above the bar too. The title of the form also uses the side space of the page, so the English title stays on one line on a narrow phone. The measure takes only a big loss of height for an open keyboard, so an address bar that comes back moves nothing.
- A long player list can scroll the lobby with "Zasady gry" still in view. So `PhoneScreen` scrolls to the top before it opens the rules, and they start at their title.
- `PhoneScreen` shows the join form again when the server refuses the stream of a Player key it does not know. The stream cookie is set from the key in `localStorage`: after a reload, and again when the stream was refused (`POST /api/player/session`). The join answer sets it too. `JoinForm` keeps `isAvatarChosen`: it is false while the avatar is only the form's own random start, and such an avatar may change at the join without asking. The join reads the taken list again first, because another phone may have taken the avatar since the list was read.
