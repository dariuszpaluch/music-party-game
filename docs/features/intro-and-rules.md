# Intro and rules

## What it does

- "Start gry" first checks that the game can start: the players, the Deck, Spotify and the Speaker. A refusal shows in the Lobby, and no Intro plays. The Phone host can start it too, in the Host sheet (`host-controls.md`).
- Then the TV plays the **Intro** once: 7 scenes of 5 s, 35 s in all. After the last scene the game starts with no click. The last scene stays on the screen while the game loads its Cards. The first scene says what every player starts with: 2 Tokens and 1 Card. Each scene has a picture with its text just under it, both in the middle of the screen. A click on a step bar shows that scene, and the Intro goes on from there to its end. With reduced motion the scenes stand still, but they change every 5 s and the Intro ends too.
- "Zaczynamy" skips the Intro and starts the game. "Wróć do lobby" stops it with no question: the players, the Collections and the settings stay as they were. No Clock runs before the game starts.
- During the Intro the phase is the Lobby: a guest can join, and the phones show the normal Lobby. A reload of the TV plays the Intro again from its first scene.
- On the phone of the Phone host the **Intro window** opens at every start, from the TV or from the phone, also above the Host sheet. "Zaczynamy" and "Wróć do lobby" do the same as on the TV. After "Wróć do lobby" the Host sheet opens, with the Collections and "Start gry", also when the TV was faster or the answer got lost. When a new Intro starts at once, its window is on top. The window closes by itself when the game starts or another screen goes back to the Lobby. A reload of the phone shows it again.
- The host can close the window with "Zamknij" or the back gesture. The Intro goes on. "Host" or "Start gry" in the sheet opens the window again, also when something for the start is missing.
- The first click counts. Two clicks start one game. "Wróć do lobby" does not end a game that runs or that loads its Cards. "Zaczynamy" and the end of an old Intro start nothing.
- "Zasady" in the TV header, the lobby and the phone header, and "Zasady gry" in the phone lobby, open the rules screen: the same texts, with "Pokaż animację" and "Wróć do gry". It has 8 rules in the order of the game, on the TV and the phone: goal, start, your turn, skip the song, title, steal, reveal, trade. The TV shows them in 4 columns and 2 rows; all fit at 1440x810, and a lower screen scrolls.
- Texts are built from settings: times from `TvView.settings`, target from `TvView.target` in the lobby and `table.target` in a game. The phone gets both in its own view (`PlayerView.target`, `PlayerView.times`), so a change by the host shows at once in open rules.
- "Pokaż animację" plays the same scenes once and goes back to the rules. "Wróć do zasad" goes back earlier. It starts no game.
- The last scene shows "N / N" and one bar for each card of the target. A bar is 64 px wide at most and gets narrower when they do not all fit. All bars fill in the same time for every target, before the gold record comes.

## Design

Design notes:
- The rules and the intro do not pause the game. Use "Pauza" first to explain.
- The phone rules screen has only the texts, with no "Pokaż animację".
- The Intro is not a game phase. The saved Lobby has `introId`: the id of the Intro that runs, or null. Everything that works in the Lobby works during the Intro too.
- Each Intro has a new id, and "Zaczynamy", the end of the Intro and "Wróć do lobby" send it. The server refuses an id that is not the running one (`intro-over`). The TV does not show this refusal: another screen was faster, and the next view shows the result.
- The start checks everything again after the Intro, because a player or a Collection can change during it. When it is refused, the server closes the Intro and the Lobby shows the reason. Only a refusal because the phone lost the role of the Phone host (`not-phone-host`) keeps the Intro: that phone may not change the game.
- A request that gets no answer shows its problem in the Intro, next to the buttons, on the screen that sent it. At the end of the Intro the TV repeats a lost start request every 2 s, until the Intro is gone or the host clicks "Wróć do lobby". This is safe: `introId` lets only one start count.
- When the server refuses "Zaczynamy" of the Phone host and closes the Intro, the phone shows the reason in a window, until the host closes it. A phone that lost the role of the Phone host drops the reason, so it does not show when the role comes back. While the Cards load, the Intro window says "Gra już trwa" for a click that comes too late, because the phone does not show the loading.
- Limit: a Song file with no title, artist or year can need Spotify, and the server learns this only when it loads the Card. That refusal (`not-connected`, `spotify-failed`) comes after the Intro.
- The TV page plays the Intro and tells the server when it ends. The server has no clock for it. With no TV page open the Intro waits, and it plays when the TV opens again. The Phone host can start the game with "Zaczynamy" also then.

## Code

- `src/server/game/intro.ts` - `startIntro`, `stopIntro`. The routes are `startIntro`, `stopIntro` and `startGame` of `HOST_ACTIONS`.
- `StartButton` plays the Intro that the view names. On the phone `useIntroWindow` decides what the Intro window shows, and `IntroWindow` draws it. Only the Phone host gets `introId` in the phone view. `RulesAnimation` (`RulesScreen.tsx`) plays it from the rules.
- `src/frontend/tv/Intro.tsx`, `RulesScreen.tsx`; `src/frontend/shared/rules.ts` - `buildRules`, `buildIntroScenes`.

## Decisions and limits

- Intro and animations use CSS keyframes only, no library. Every animation is off with `prefers-reduced-motion`.
- The e2e TV context asks for reduced motion by default, so specs reach the summary at once. The `motion` option in `support.ts` turns it off. Most e2e specs start the game with `startGame(tv)` (`support.ts`), which skips the intro. A spec that looks at the scenes stops the clock of the page first (`tv.clock`), because the scenes change by themselves.
- The scenes of `Intro` set the animation delays from the CSS variable `--i`, and a click on a step plays the animations again from that scene: a negative delay puts the scenes before it in the past. After each 5 s the page moves the still intro to the next scene, and after the last one it ends the Intro. With motion the step bars fill by themselves; only the still intro (reduced motion) marks the shown step with `aria-current`.
- The phone has no rules during a turn and on the join form. The lobby rules do not come back over the end, the removed or the join screen (`PhoneScreen` closes them).
