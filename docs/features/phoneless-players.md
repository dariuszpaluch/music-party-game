# Phoneless players

## What it does

- The host adds a player by typing a name ("Dodaj gracza bez telefonu"). This is a **Phoneless player** (`phone: false`): nobody holds its Player key.
- When that player is active, the TV shows a host panel and a chip "host gra za <name>". The song tile says what to do now: "Wskaż miejsce", then "Zapytaj o tytuł". The host acts for the player in 4 steps:
  1. **Miejsce.** Click a Position on the TV, then "Zatwierdź miejsce". The Selection clock runs as for everyone. The host may click another Position later.
  2. **Czas na odpowiedź.** Type the title and artist the player said and press "Dalej", or press "Na głos" (the host judges after the reveal). The Answer step clock runs as for everyone.
  3. **Kradzież.** The steal window opens. "Kradnij za <name>" (or "Kradnij" on the player's row) for a Phoneless player, then click the Position that player chose. Phone players press "Kradnę!" on their phones. "Nikt nie kradnie" or "Odsłoń kartę" ends the window now.
  4. **Sprawdzenie.** The card is revealed. When the app did not accept the answer, the host presses "Dobrze · +1 żeton" or "Źle". "Następny" goes on.
- On the row of a Phoneless player, "3 → karta" trades 3 tokens at any time.
- A Phoneless player, with or without tokens, keeps the steal window full-length (the host steals for it or waits; `steal.md`). The host has no pass button.
- Typed answers are on phones only, never on the TV: the host types the answer of a Phoneless player.

## Design

Design notes:
- The TV shows no step numbers and no status line under the name in this mode. The song tile says what to do. The steal step shows the normal steal clock.

## Code

- `src/server/game/gameRoutes.ts` - the `host-play/*` routes. Each plays the Move a phone plays with `by: 'host'` (`move.ts`), with the same undo steps. A stale `turnId` is `stale-turn` (`../architecture.md`).
- `src/server/game/hostActions.ts` - `requirePhoneless` refuses a player with a phone (`has-phone`). `playMove` calls it for every Move `by: 'host'`.

## Decisions and limits

- Host play uses the normal clocks. The Position and title routes pass no time, so a click is never refused as `time-over` before the `ClockTimer` fires. The Thief's Selection keeps its deadline.
- The Confirmed selection is not an undo step (as on a phone). "Zatwierdź miejsce" is the Confirmed selection itself: before it the Selection is only local on the TV.
- The old "Zagraj za gracza" (the host plays a whole turn in one dialog) was removed. It revealed at once and skipped the steal window.
- A Phoneless player has no ask step and cannot skip. It can trade through the host.
- On the host panel the Thief's Confirmed selection shows as a Position button with the player's name, not as the "?" card. Once the steal is confirmed the thief has paid the token and the card goes into that Position. The active player has given the Answer, so they cannot trade before the reveal: the row's `canTrade` is false.
