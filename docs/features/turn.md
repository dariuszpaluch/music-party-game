# Turn

One player at a time is active. The phone of the active player gives the gap and the answer. The TV shows the timeline and the clocks. A song plays on the speaker.

## What it does

A turn has these steps. Each step with a time limit has a clock (see "Clocks").

1. **Gap pick.** The active player gets a hidden song. They tap a gap on their timeline (gap 0 = before the first card). A tap is only a selection: the TV shows a dashed "?" card in that gap, and the phone gets it back after a reload. "Zatwierdź miejsce" confirms it.
2. **Ask** ("Znasz tytuł i wykonawcę?", phone turns only). The phone asks NIE / TAK with a fixed 10 s clock. NIE, or no answer in time, locks the gap in with no answer and no token, and the steal window opens at once (the host has no verdict to give). TAK starts the title step.
3. **Title.** By the host setting "Tytuł na telefonie" for all players: typed (fields "Tytuł" and "Wykonawca", "Wyślij") or out loud (a big countdown and "Gotowe"). The title clock runs. Time out locks the gap in with no answer.
4. **Steal window.** See `steal.md`. With nobody who can steal, the reveal comes at once.
5. **Reveal.** The TV plays the reveal show, then shows the summary. The host judges an answer if needed. "Następny" (or the auto-advance) starts the next turn.

Reveal rules:
- A card with the same year fits just before or just after a card of that year. A right gap puts the card exactly in the locked gap.
- A wrong gap gives the card to the first thief whose pick is right, or discards it.
- After a wrong gap the phone adds a hint: "Ta piosenka jest z 1988 - miejsce było między 1983 a 1992."

Answer rules:
- Typed answer: the app checks it (`answer.ts`). Title and artist must both match. A right typed answer gives +1 token at once, also on a wrong gap. The token does not depend on the gap.
- Every other answer (spoken, empty, wrong) waits for the host: "+1 żeton" or "Nie" on the TV. The host decides once. "Cofnij ruch" opens the verdict again.
- Gap pick timeout, NIE, and a player who left have no answer and no verdict.
- Tokens never go above 5. At the cap a right answer shows "bez żetonu (maks.)", and the host may still reject it.
- The typed answer is in no view before the reveal.

Answer matching (`src/server/game/answer.ts`, text cleaning in `src/server/text/normalize.ts`):
- Cleaning: case, Polish letters (including `ł`), accents, brackets, " - Remastered", "feat./ft./featuring ...", "- From ... Soundtrack", punctuation. "and" and "i" are dropped from titles. A title "A / B" matches as a whole or as one half. The title also matches with its bracket text removed ("(I Can't Get No) Satisfaction" and "Satisfaction").
- Artists: "A, B", "A & B", "A and B", "A x B", "A with B", "A feat. B". One artist in common is enough.
- Typos: Levenshtein distance up to `floor(length / 4)` of the cleaned card text. Texts under 4 characters must match exactly.

Clocks (kv key `game`, field `settings`; the host sets them in "Ustawienia" > "Czasy", 5-180 s):

| Clock | Default | Ends with |
| --- | --- | --- |
| `gapPick` "Wybór luki" | 60 s | the selected gap counts as confirmed; with no selection the card drops (outcome `timeout`, no token, no steal window) |
| `ask` | 10 s, fixed | NIE |
| `title` ("Tytuł · na głos" 10 s / "Tytuł · wpisywanie" 20 s) | by answer mode | lock-in with no answer (the selected gap, or the confirmed one) |
| `steal`, `thiefPick` | 10 s | see `steal.md` |
| `autoNext` | 20 s | the same as "Następny" |

- A clock reads its time when it starts and keeps it. A settings change applies from the next clock.
- A new song (skip, "Powtórz turę", "Pomiń piosenkę") starts the gap-pick clock again. A trade by the active player clears the gap and the selection (the timeline changed) and returns to the gap pick with a full clock.
- A lock-in after the deadline is refused (`time-over`). The timer fires a little after the deadline, and a late pick must not win.
- Pause freezes every clock (`leftMs`). Resume sets a new deadline. A restart keeps the saved deadline.
- Auto-advance waits while an answer verdict is pending, and does not run after the host stops it (pause icon next to "Następny"). That stop is not an undo step. The last turn behaves like the button (results show after the countdown).

After the reveal, "Następny" does what the round needs: the next player, a new round, a tie-break, or the end (see `game-end.md`). Late players join the order when a new round starts.

## Answer modes

- Type: fields on the phone, answer text in the reveal.
- Voice: no text. The host hears it, and judges on the TV.
- The phone has no mode switch. The host setting decides for all players.
- The TV says "<name> wpisuje" or "mówi" by mode on the title step, and "<name> nie zna tytułu" after NIE.

## Design

Boards (TV): `Main`, `Host-Turn-Typing`, `Host-Turn-Picking`, `Host-Turn-MaxCards`, `Host-Reveal`, `Host-Reveal-Voice`, `Host-Reveal-Anim` (and `-Bad`, `-Stolen`). Boards (phone): `Phone-Mini` (and `Phone-Mini-A-*` screens: `wait`, `pick`, `exch`, `ask`, `say`, `type`, `good`, `bad`, ...), `Phone-Result`, `Phone-Result-Good`. The older `Phone-Turn`, `Phone-Watch` and `Phone-Turn-*` boards are the replaced phone stage.

Phone: one task per screen. On top only "me" (avatar, name, cards, tokens, `MeBar`); a tap opens my timeline read-only. Below is one question or one big button. `gameScreen.ts` picks the screen from the live view.

Differences from the canvas:
- TV reveal is in the layout of the turn (not the canvas layout): song panel (160 px cover, year, title) and result on top, timeline full width, player list on the right. A stolen card shows the stealer's timeline.
- The TV timeline wraps into rows and scrolls down when very long. Card size depends on the number of places, the screen height (`tall`, `mid`, `low`) and whether the turn has the host slots of a no-phone turn (`cardSizeOf` and `LIMITS` in `turnLayout.ts`). 15 cards plus "?" fit two rows at 1440x810 and 1920x1080.
- No progress pills on the TV turn clock (the call and the ring are enough).
- Year colours follow the last digit of the year (10 colours, `yearColor`), so neighbouring years differ. Cards 10 years apart share a colour.
- Texts avoid gendered verbs and names in the genitive ("tura: Kasia", "dobra luka!"). Do not decline a player name in code.
- The title clock is blue (canvas: yellow). The gap pick is yellow.
- After the reveal show, a card that landed on my timeline is marked there and not shown as a separate row. Other phones see the song as a row.
- "Zatwierdź miejsce" keeps its text in the steal pick, too.
- The reveal show does not replay on a repeated turn (same song, same turn id).
- The reveal show and the intro do not pause the game.
- The reveal show of every kind ends within 7 s (`MAX_SHOW_S` in `revealTiming.ts`), because the room waits for the summary. "Dalej" closes it at once. With reduced motion the signs are lit at once and every show takes 4 s.
- Long artist lists stop after 2 lines with an ellipsis on TV cards.

## Code

- `src/server/game/turn.ts` - the turn rules: `start`, `selectGap`, `pickGap`, `lockIn`, `reveal`, `next`, `placementIsRight`, `insertSorted` (ported from Needledrop, MIT), `skipUnavailable`.
- `src/server/game/ask.ts` - the ask step. `answer.ts` - the answer check.
- `src/server/game/clock.ts` - which clock runs (`clockFor`), what happens when it ends (`CLOCK_ENDS`), `settleClock` (runs after every change). `clockTimer.ts` - the one `setTimeout` for the next deadline. `settings.ts` - clock times from the settings.
- `src/server/game/turnEffects.ts` - music of a turn (see `music.md`).
- `src/server/game/views.ts` - what each screen may see. Before the reveal no view holds anything of the current song. A hash `turnId` names the turn.
- `src/server/game/gameRoutes.ts` - host routes (`/api/host/game/*`). `src/server/player/playerRoutes.ts` - phone routes (`/api/player/select`, `pick`, `ask`, `lock-in`, `steal/*`, `skip`, `trade`).
- `src/frontend/host/game/` - `HostGame.tsx`, `TurnMain.tsx`, `TurnClock.tsx`, `TimelineMarks.tsx`, `RevealMain.tsx`, `RevealAnimation.tsx`, `PlayerList.tsx`, `turnLayout.ts`, `useFlip.ts`.
- `src/frontend/phone/` - `PhoneGame.tsx`, `gameScreen.ts`, `MeBar.tsx`, `AskScreen.tsx`/`TitleAsk.tsx`, `TitleAnswer.tsx`, `ResultScreen.tsx`, `draft.ts` (the picked gap and typed answer survive a reload).
- `src/frontend/shared/rules.ts` - rules and intro texts. `src/shared/game.ts` - game types, limits and error codes.

## Decisions and limits

- State is a pure function of the previous state. Random and time are injected, so tests are exact.
- `settleClock` runs after every change, so no rule that makes a new step needs clock code.
- The picked gap and the typed answer survive a reload: they are kept in `sessionStorage` (one slot, keyed by round and active player) and cleared at the lock-in.
- The phone does not show which part of the answer failed.
- After an undo of a lock-in, the song is already known to every screen. The turn opens again with the same song.
- The skip of the player (`-1 token`) works in the gap pick on the phone. The server also allows it in the title step.
- "Powtórz turę" and "Pomiń piosenkę" work while the player guesses (also in the title step), not after the lock-in.
- A song that Spotify cannot play (`track-unavailable`) goes to the discard pile and the same player gets the next card, up to 5 in a row. Speaker and login problems keep the card and the host sees "Spróbuj ponownie".
- The cover is asked only after the reveal (see `music.md`).

## Tests

- Jest: `server/game/turn.test.ts`, `ask.test.ts`, `answer.test.ts`, `clock.test.ts`, `clockTimer.test.ts`, `settings.test.ts`, `views.test.ts`, `gameRoutes.test.ts`, `turnEffects.test.ts`, `frontend/phone/gameScreen.test.ts`, `AskScreen.test.tsx`, `TitleAnswer.test.tsx`, `ResultScreen.test.tsx`, `WaitScreen.test.tsx`, `watchStage.test.ts`, `host/game/revealTiming.test.ts`, `turnLayout.test.ts`, `frontend/shared/reveal.test.ts`, `rules.test.ts`, `turnList.test.ts`.
- e2e: `turn.spec.ts`, `answer.spec.ts`, `turnScreen.spec.ts`, `revealAnimation.spec.ts`, `autoAdvance.spec.ts`, `party.spec.ts`.
