# Turn

One player at a time is active. The phone of the active player gives the gap and the answer. The TV shows the timeline and the clocks. A song plays on the speaker.

## What it does

1. **Gap pick.** The active player gets a hidden song and taps a gap (gap 0 = before the first card). A tap is only a selection (the TV shows a dashed "?" card, and a reload keeps it). "Zatwierdź miejsce" confirms it.
2. **Ask** ("Znasz tytuł i wykonawcę?", phone turns only). NIE, or no answer in 10 s, locks the gap in with no answer and no token, and the steal window opens at once. TAK starts the title step.
3. **Title.** The host setting "Tytuł na telefonie" decides for all players: typed or out loud. Time out locks the gap in with no answer.
4. **Steal window.** See `steal.md`. With nobody who can steal, the reveal comes at once.
5. **Reveal.** The TV plays the reveal show, then the summary. The host judges an answer if needed. "Następny" (or the auto-advance) starts the next turn, the next round, a tie-break or the end (`game-end.md`). Late players join the order when a new round starts.

Reveal rules:
- A card with the same year fits just before or just after a card of that year. A right gap puts the card exactly in the locked gap.
- A wrong gap gives the card to the first thief whose pick is right, or discards it. The phone then hints: "Ta piosenka jest z 1988 - miejsce było między 1983 a 1992."

Answer rules:
- A typed answer is checked by the app (`checkAnswer`): title and artist must both match, small typos pass (none below 4 characters, so very short texts must match exactly). The cleaning is in `text/normalize.ts`.
- A title "A / B" matches as a whole or as one half. A title also matches without its bracket text, and "and" / "i" are dropped.
- Several artists split on `&`, `x`, `with`, `feat.` and more. One artist in common is enough.
- A right typed answer gives +1 token at once, also on a wrong gap.
- Every other answer (spoken, empty, wrong) waits for the host: "+1 żeton" or "Nie" on the TV. The host decides once. "Cofnij ruch" opens the verdict again.
- Gap pick timeout, NIE, and a player who left have no answer and no verdict.
- At the token cap a right answer shows "bez żetonu (maks.)", and the host may still reject it.
- The typed answer is in no view before the reveal.

Clocks (times: "Ustawienia" > "Czasy", 5-180 s; defaults in `settings.ts`):
- Gap pick ends: the selected gap counts as confirmed. With no selection the card drops (outcome `timeout`, no token, no steal window).
- Ask ends as NIE. Title ends as a lock-in with no answer. Auto-advance ends as "Następny". Steal clocks: `steal.md`.
- A clock reads its time when it starts and keeps it. A settings change applies from the next clock.
- A new song (skip, "Powtórz turę", "Pomiń piosenkę") starts the gap-pick clock again. So does a trade by the active player, which also clears the gap and the selection.
- A lock-in after the deadline is refused (`time-over`). The timer fires a little after the deadline, and a late pick must not win.
- Pause freezes every clock. Resume sets a new deadline. A restart keeps the saved deadline.
- Auto-advance waits while a verdict is pending, and does not run after the host stops it (pause icon next to "Następny"; not an undo step).

## Design

Boards (TV): `Main`, `Host-Turn-Typing`, `Host-Turn-Picking`, `Host-Turn-MaxCards`, `Host-Reveal`, `Host-Reveal-Voice`, `Host-Reveal-Anim` (and `-Bad`, `-Stolen`). Boards (phone): `Phone-Mini` (and `Phone-Mini-A-*`), `Phone-Result`, `Phone-Result-Good`. The older `Phone-Turn`, `Phone-Watch` and `Phone-Turn-*` boards are the replaced phone stage.

Differences from the canvas:
- The TV reveal uses the layout of the turn: song panel and result on top, timeline full width, player list on the right. A stolen card shows the stealer's timeline.
- No progress pills on the TV turn clock. The title clock is blue (canvas: yellow).
- Texts avoid gendered verbs and genitive names ("tura: Kasia"). Do not decline a player name in code.
- After the reveal show, a card that landed on my timeline is marked there and not shown as a separate row on my phone. Other phones see the song as a row.
- The reveal show does not replay on a repeated turn (same turn id). It and the intro do not pause the game. It ends within 7 s (`MAX_SHOW_S`), because the room waits for the summary.

## Code

- `src/server/game/turn.ts` - the turn rules (`insertSorted` is ported from Needledrop, MIT). `answer.ts` - the answer check. `clock.ts` - `settleClock` (see `../architecture.md`).
- `src/frontend/phone/gameScreen.ts` - picks the phone screen from the live view.

## Decisions and limits

- `settleClock` runs after every change, so no rule that makes a new step needs clock code.
- The phone does not show which part of the answer failed.
- The picked gap and the typed answer survive a reload: they are kept in `sessionStorage` (one slot, keyed by round and active player) and cleared at the lock-in.
- The player's skip works in the gap pick on the phone. The server also allows it in the title step.
- "Powtórz turę" and "Pomiń piosenkę" work while the player guesses (also in the title step), not after the lock-in.
- A song that Spotify cannot play (`track-unavailable`) goes to the discard pile and the same player gets the next card, up to 5 in a row. Speaker and login problems keep the card and the host sees "Spróbuj ponownie".
