# Phoneless players

## What it does

- The host adds a player by typing a name ("Dodaj gracza bez telefonu"). This is a **Phoneless player** (`phone: false`): nobody holds its Player key.
- When that player is active, the TV shows a host panel and a chip "host gra za <name>" in the header, also in the Reveal. The song tile says what to do now: "Wskaż miejsce", then "Zapytaj o tytuł". The host acts for the player in 4 steps:
  1. **Miejsce.** Click a Position on the TV, then "Zatwierdź miejsce". Two Cards of the same year have no Position between them (`turn.md`). The Selection clock runs as for everyone. The host may click another Position later. Each Position is a "Tutaj" button as high as the cards, and the chosen one shows the player's name. Two rows show, and the host scrolls to the rest (`turn.md`).
  2. **Czas na odpowiedź.** Type the title and artist the player said and press "Dalej", or press "Na głos" (the host judges after the reveal). The Answer step clock runs as for everyone.
  3. **Kradzież.** The steal window opens. "Kradnij za <name>" (or "Kradnij" on the player's row) for a Phoneless player, then click the Position that player chose. Phone players press "Kradnę!" on their phones. "Nikt nie kradnie" or "Odsłoń kartę" ends the window now.
  4. **Sprawdzenie.** The card is revealed. When the app did not accept the answer, the host presses "Dobrze · +1 żeton" or "Źle". "Następny" goes on.
- On the row of a Phoneless player, "3 → karta" trades 3 tokens. In the player's own Turn the button shows only after the reveal.
- A Phoneless player with a token keeps the steal window open for its full time (the host steals for it or waits). The host has no pass button. A Phoneless player with no token does not keep it open, except after a thief is done (`steal.md`).
- Typed answers are on phones only, never on the TV: the host types the answer of a Phoneless player.

## Design

Design notes:
- The TV shows no step numbers and no status line under the name in this mode. The steal step shows the normal steal clock.

## Code

- `src/server/game/moveIntake.ts` - the `host-play/*` Moves (`HOST_MOVES`). Each plays the Move a phone plays with `by: 'host'` (`move.ts`), with the same undo steps. A stale `turnId` is `stale-turn` (`../architecture.md`).
- `src/frontend/tv/game/HostTimeline.tsx` - the Timeline the host clicks, for the Active player and for a Phoneless Thief. `HostPlayPanel.tsx` - the controls of the step under it.
- `src/server/game/hostActions.ts` - `requirePhoneless` refuses a player with a phone (`has-phone`). `playMove` calls it for every Move `by: 'host'`.

## Decisions and limits

- Host play uses the normal clocks. The Position and title routes pass no time, so a click is never refused as `time-over` before the `ClockTimer` fires. The Thief's Selection keeps its deadline.
- The Confirmed selection is not an undo step (as on a phone). "Zatwierdź miejsce" is the Confirmed selection itself: before it the Selection is only local on the TV.
- The old "Zagraj za gracza" (the host plays a whole turn in one dialog) was removed. It revealed at once and skipped the steal window.
- A Phoneless player has no ask step and cannot skip. It can trade through the host.
- In steps 1 and 2 the chosen Position of the Active player shows as a button with the player's name, not as the "?" card, because the host can still choose another one. In the Steal window it is the "?" card. The narrow place of the thief (`steal.md`) shows in its Position, also while a thief with a phone still selects.
