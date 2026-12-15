# Players without a phone

## What it does

- The host adds a player by typing a name ("Dodaj gracza bez telefonu"). The seat has no phone (`phone: false`, nobody holds its token).
- When that player is active, the TV shows a host panel in 4 steps ("Krok N z 4") and a chip "host gra za <name>" in the header. The host acts for the player:
  1. **Miejsce.** Click a gap on the TV, then "Zatwierdź miejsce". The gap-pick clock runs as for everyone. The host may click another gap later.
  2. **Tytuł.** Type the title and artist the player said and press "Dalej", or press "Na głos" (the host judges after the reveal). The title clock runs as for everyone.
  3. **Kradzież.** The steal window opens. "Kradnij za <name>" (or "Kradnij" on the player's row) for a seat without a phone, then click the gap that player chose. Phone players press "Kradnę!" on their phones. "Nikt nie kradnie" or "Odsłoń kartę" ends the window now.
  4. **Sprawdzenie.** The card is revealed. When the app did not accept the answer, the host presses "Dobrze · +1 żeton" or "Źle". "Następny" goes on.
- On the row of a no-phone player, "3 → karta" trades 3 tokens at any time.
- A seat without a phone has no ask step.
- Another player's steal on this turn still works from their phone.
- A seat without a phone with a token keeps the steal window open and keeps it full-length (the host steals for it or waits). The host has no pass button.
- Typed answers are on phones only, never on the TV: the host types the no-phone answer.

## Design

Boards: `Host-NoPhone-Lobby`, `Host-NoPhone-Turn`, `Host-NoPhone-Title`, `Host-NoPhone-Steal`, `Host-NoPhone-Check`, `Host-NoPhone-CheckVoice`.

Differences from the canvas:
- There are no progress pills in the gap and title steps. The tile shows the step.
- The state line under the name is only for this mode. The steal step says "Krok 3 z 4 · kto kradnie?".
- "Wpisuje tytuł..." has no animated dots.
- Slots become narrow buttons with many cards, so 15 cards plus slots scroll inside the timeline box on a laptop.
- The "Zagraj za gracza" button of the old canvas players window is gone (see below).

## Code

- `src/server/game/gameRoutes.ts` - `POST /api/host/game/host-play/{pick, lock-in, steal/claim, steal, end-steal, trade}`. Each calls the rule a phone calls, for the seat, with the same undo steps. A stale `turnId` is `stale-turn`.
- `src/server/game/hostActions.ts` - `requireNoPhone` refuses a seat with a phone (`has-phone`). `src/server/game/steal.ts` - `endSteal`.
- `src/frontend/host/game/HostPlayPanel.tsx` (`StepTag`), `TurnMain.tsx` (clickable gaps in steps 1, 2 and a host-played thief pick), `RevealMain.tsx`, `PlayerList.tsx` (`rowActionsOf`: "Kradnij", "3 → karta").

## Decisions and limits

- Host play uses the normal clocks. The gap and title routes pass no time, so a click is never refused as `time-over` before the timer fires. The thief pick keeps its deadline.
- The pick of a gap is not an undo step (as on a phone). "Zatwierdź miejsce" is the pick itself: before it the gap is only local on the TV.
- The old "Zagraj za gracza" (the host plays a whole turn in one dialog) was removed. It revealed at once and skipped the steal window.
- A no-phone player cannot skip. It can trade through the host.
- The lobby of a game with only no-phone players is the same screen (every card has the "host" chip).

## Tests

- Jest: `server/game/hostPlayRoutes.test.ts`, `steal.test.ts`, `hostActions.test.ts`.
- e2e: `hostPlay.spec.ts` (`@desktop-only`: a full turn, steal and trade from the rows), `turnScreen.spec.ts`.
