# Intro and rules

## What it does

- "Start gry" opens the intro on the TV: 6 scenes in a 30 s loop. Each scene has a picture with its text just under it, both in the middle of the screen. A click on a step bar shows that scene. "Pomiń" or "Zaczynamy" closes it, and then the start request goes out. Nothing plays and no clock runs before.
- "Zasady" in the TV header, the lobby and the phone header opens the rules screen: the same texts, with "Pokaż animację" and "Wróć do gry". It has 8 rules in the order of the game, on the TV and the phone: goal, start, your turn, skip the song, title, steal, reveal, trade. The TV shows them in 4 columns and 2 rows; all fit at 1440x810, and a lower screen scrolls.
- Texts are built from settings: times from `TvView.settings`, target from `table.target`. The phone view has no settings, so the phone shows the default times.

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
- The scenes of `Intro` set the animation delays from the CSS variable `--i`, and a new `loopStart` plays the animations again from that scene. With motion the step bars fill by themselves; only the still intro (reduced motion) marks the shown step with `aria-current`.
- The rules on the phone get the default times (`DEFAULT_SETTINGS.times`) and the real target once the game runs: the phone gets neither from the lobby. The lobby rules do not come back over the end or the removed screen (`PhoneScreen` closes them).
