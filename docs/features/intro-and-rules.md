# Intro and rules

## What it does

- "Start gry" opens the intro on the TV: 6 scenes of 5 s in a 30 s loop (the song, the timeline, title and artist, steal, trade, win). The step bars are buttons: a click shows that scene and the loop runs on from it. "Pomiń" or "Zaczynamy" closes it, and then the start request goes out. Nothing plays and no clock runs before.
- The last scene says "Kto pierwszy zbierze N kart na osi, zdobywa złotą płytę!". The rules keep "Zbierz N kart na osi".
- "Zasady" in the TV header (info icon) opens the rules screen: the same texts, with "Pokaż animację" and "Wróć do gry". The lobby has "Zasady" too. Phones have an info icon in the lobby and game header (back arrow to return).
- Texts are built from settings: times from `HostView.settings`, target from `table.target`. The phone view has no settings, so the phone shows the default times.
- Reduced motion: no animation. One still scene shows, and the step buttons switch it.
- Full screen: the TV has a toggle in the header and in the lobby. The phone join screen offers "Graj na pełnym ekranie" (closing is kept in localStorage, no comeback after the first leave in a session), and the phone header has a toggle. Where the browser has no fullscreen API (iPhone Safari) there is no button.

## Design

Boards: `Host-Intro`, `Host-Rules`, `Phone-Rules`.

Differences from the canvas:
- The rules and the intro do not pause the game. Use "Pauza" first to explain.
- The phone rules screen has no step bars or loop.
- The intro is client state, not a game phase: the server starts the first song and the gap clock at once at the start request, so the intro must come before the request. A reload or a server restart in a game never shows it. The cost: a refusal of the server (no players, no speaker) shows after the intro.
- The thief scene has the canvas `margin-top` so the flying card stays under the header on a 720 px TV.

## Code

- `src/frontend/host/Intro.tsx`, `RulesScreen.tsx`, `StartButton.tsx`; `src/frontend/phone/PhoneRules.tsx`, `FullscreenCard.tsx`.
- `src/frontend/shared/rules.ts` - `buildRules`, `buildIntroScenes` (Polish and English). Colours are tokens (`var(--yellow)`...), so the phone reads them too.
- `src/frontend/shared/useFullscreen.ts`.

## Decisions and limits

- Intro and animations use CSS keyframes only, no library. Every animation is off with `prefers-reduced-motion`.
- The e2e host context asks for reduced motion by default, so specs reach the summary at once. The `motion` option in `support.ts` turns it off. All e2e specs start with `startGame(host)` (`support.ts`), which skips the intro.

## Tests

- Jest: `frontend/shared/rules.test.ts`.
- e2e: `intro.spec.ts`, `lobby.spec.ts`.
