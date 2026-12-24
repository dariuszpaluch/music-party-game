# Intro and rules

## What it does

- "Start gry" opens the intro on the TV: 7 scenes of 5 s in a 35 s loop. The first scene says what every player starts with: 2 Tokens and 1 Card. Each scene has a picture with its text just under it, both in the middle of the screen. A click on a step bar shows that scene. The bottom has only two buttons, "Pomiń" and "Zaczynamy". Each closes the intro, and then the start request goes out. Nothing plays and no clock runs before.
- "Zasady" in the TV header, the lobby and the phone header, and "Zasady gry" in the phone lobby, open the rules screen: the same texts, with "Pokaż animację" and "Wróć do gry". It has 8 rules in the order of the game, on the TV and the phone: goal, start, your turn, skip the song, title, steal, reveal, trade. The TV shows them in 4 columns and 2 rows; all fit at 1440x810, and a lower screen scrolls.
- Texts are built from settings: times from `TvView.settings`, target from `TvView.target` in the lobby and `table.target` in a game. The phone gets both in its own view (`PlayerView.target`, `PlayerView.times`), so a change by the host shows at once in open rules.
- The last scene shows "N / N" and one bar for each card of the target. A bar is 64 px wide at most and gets narrower when they do not all fit. All bars fill in the same time for every target, before the gold record comes.

## Design

Design notes:
- The rules and the intro do not pause the game. Use "Pauza" first to explain.
- The phone rules screen has no step bars or loop.
- The intro is client state, not a game phase: the server starts the first song and the Selection clock at once at the start request, so the intro must come before the request. A reload or a server restart in a game never shows it. The cost: a refusal of the server (no players, no speaker) shows after the intro.

## Code

- `src/frontend/tv/Intro.tsx`, `RulesScreen.tsx`; `src/frontend/shared/rules.ts` - `buildRules`, `buildIntroScenes`.

## Decisions and limits

- Intro and animations use CSS keyframes only, no library. Every animation is off with `prefers-reduced-motion`.
- The e2e TV context asks for reduced motion by default, so specs reach the summary at once. The `motion` option in `support.ts` turns it off. Most e2e specs start the game with `startGame(tv)` (`support.ts`), which skips the intro.
- The scenes of `Intro` set the animation delays from the CSS variable `--i`, and a new `loopStart` plays the animations again from that scene: a negative delay puts the scenes before it in the middle of the loop. With motion the step bars fill by themselves; only the still intro (reduced motion) marks the shown step with `aria-current`.
- The phone has no rules during a turn and on the join form. The lobby rules do not come back over the end, the removed or the join screen (`PhoneScreen` closes them).
