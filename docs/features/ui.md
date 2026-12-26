# UI: design system

## What it does

The design system as React components in `src/frontend/ui/`. The props, variants and sizes are in the TypeScript types of each component: read the file, not this doc.

Rules:

- Colours, radii and fonts come only from `src/frontend/ui/tokens.css`. CSS modules write no colour literal of their own (except the black shadow of a dialog).
- Screens keep no button, chip, input, tile or slider style of their own. Raw `<button>` stays only in the intro step dots and the join avatar picker.
- The LED glow of a `Button` shows only inside a `data-led` area (the game and end screens, "Start gry"). `data-led="off"` turns it off again in a part of it (dialogs, rules). Elsewhere a button is plain.
- A button without children is an icon button and needs `aria-label`. `Switch` needs `aria-label` or `aria-labelledby`.
- A Card has one icon on every screen: `Icon` with the name `card`. No screen draws its own card frame as an icon. Song cards and the pictures of the intro are not icons.
- Loading has one look: the spinning record of `Button`, or `Spinner` for a row.
- Reduced motion: any component that animates uses `useReducedMotion`. Then the glow fades, the press bounce and the loader spin are off; a `NeonSign` shows lit and still; a `Record` stands still; a hidden `SongCard` has no floating notes; a `PlayerRow` shows the new count without the "+1"; `FloatingNotes` are hidden.

## Colour roles

- Neutrals: `--sunken --bg --surface --raised --line --line-strong`. Text: `--text --text-2 --text-3 --text-4`.
- Accents, each with a label and an outline variant: `--yellow`, `--teal`, `--steal`, `--red`, `--orange`, `--blue`, `--purple`. Neon cores: `--neon-*`.
- Yellow: the own turn, tokens, the main button. Teal: hit, confirmed. Lime (`--steal`): steals only. Red: miss and error. Orange: warning (conflict, no connection). Blue: information, links, the chosen Position, the pause. Purple: token actions and rules. `--green` and `--pink`: only a year, a player and a record or logo, never a state.
- The "Ostatnia runda" chip is teal. The pause is blue on both screens. On the TV it is a cover (`PauseCover`) that has no animation and grows with the screen.
- Allowed colour literals outside `tokens.css`: the brand SVG of `Logo.tsx`, `PLAYER_COLORS` (`shared/game.ts`), `YEAR_COLORS` (`frontend/shared/timeline.ts`), the PWA background and QR colours on the server. The `primary` and `gold` buttons are the yellow call-to-action exception.
- Gold, silver and bronze are medal colours (`medalOf(place)` in `src/frontend/shared/medal.ts`: real place, so 1, 1, 3 gives gold, gold, bronze). Decorative lists (equalizer tubes, reveal rays, floating notes, rules icons) use the palette, including pink and green.
- Year colours: ten colours by the last digit of the year (`yearColor`).
- The app serves its own fonts (`src/frontend/ui/fonts.css`, files and OFL licences in `src/frontend/ui/fonts/`): no request leaves for a font host. Monoton (the neon signs) uses `display=block`, and `NeonSign` stays hidden until it is loaded, because the fallback font has another width.

## How to add

- A component: one file with a CSS module in `src/frontend/ui/`. It passes `className` through, and form controls pass all native props. Use tokens only. Add a test next to it when it has behaviour.
- An icon: Lucide icons come from `lucide.json`; add the name there and run `pnpm icons:lucide` (generates `src/frontend/shared/lucide.ts`). Own SVG icons (the game icons, the logo) are drawn by hand.
- The app icons (PWA, favicon): `pnpm icons` draws them into `src/public/icons/` from `icon-source.svg`.

## Design notes

- `Button`: the `steal` flag is the `steal` variant. Small phone buttons are `md` (44 px) because the layout test needs 44 px touch targets.
- `Chip`: tone `green` is `steal`. `Segmented` is a radio group (arrow keys), not `aria-pressed` buttons.
- `ClockRing` takes the `clock` of the view and a role `tone`, not a colour. It counts the seconds itself, so only the ring renders at a new second.
- `SongCard` `glow` is on or off (it does not draw every glow in the card's own colour). The record's yellow tone is `gold`.
- `PhoneHeader` has a `compact` mode only for the join screen. The language switch is 44 px high elsewhere.
- `Logo` in the phone header hides the sign below 340 px of header width, because Monoton is too wide next to the switch and two buttons. The join screen has only one button and a `compact` switch, so it shows the full logo, also on a 320 px phone.
- `PlayerRow`: the steal button is lime (not gold). Two host buttons stand in a column. A row with a host button has smaller tokens and no icon in the steal chip, and a long chip wraps, so nothing lies under the buttons or the card count.
- The TV header in a game has no volume control. The volume is in the music bar ("Ciszej" / "Głośniej") and in the settings window.
- `Icon` sets its SVG with `dangerouslySetInnerHTML` from the app's own icon tables only (`ALL_ICONS`), never from user text. `isIconName` checks a name from outside the code (a Collection's `.json`).
- `NeonSign` waits for the Monoton font (`useNeonFont`): the fallback font has another width, so a sign drawn earlier would jump. A browser without the font API, or a failed load, counts as ready, so the sign is never lost. Only colour and shadow animate, so the width never changes.
- `Segmented`: when no enabled option is chosen, the first enabled one takes the tab stop, so the group stays reachable by keyboard.
- `Slider`: the thumb does not travel the full width of the bar. Each mark sits under the middle of the thumb at its value, for a thumb 16 px wide (Chrome). The Target slider has the marks 5, 10, 15 and 20.
- `Modal` with a `footer` keeps the title and the footer in view, and only the part between them scrolls. Without a `footer` the whole dialog scrolls. Its scroll bar uses the `::-webkit-scrollbar` rules, because a Mac hides a bar with the standard rules. Firefox gets the standard rules. Safari on iOS supports neither, so there the bar shows only during a scroll.
- `Modal` takes its largest height from `dvh`, so the address bar of a phone does not push the footer out of view.
- `Select` hides the browser's own arrow and draws an icon inside the padding, because the native arrow sits on the frame line.
- `Logo`: the phone mark (`sm`) is wider than the TV mark (`md`) on purpose.
- TV heights: above 900 px is a 1080p TV, up to 780 px is a small laptop of 1280x720 (`LOW_SCREEN`), between them is a 1440x810 laptop. A low screen has no room for the 140 px clock ring next to two rows of cards, so the clock is smaller (128 px). The Lobby has its own limit for smaller player cards (`lobby-and-join.md`).
- Every Timeline of a turn and a reveal has one card size for each screen (`sizes` in `TvTimeline.module.css`), also the one the host clicks for a Phoneless player (`HostTimeline`, `turn.md`). Its lengths are drawn for a screen 810 px high and grow with the screen height (`--u`): a card is 140x162 with 12 px of space beside it and 27 px between two rows. The chip on the "?" card and its glow need that room, or they touch the row above. Only the `HostTimeline` on a laptop keeps 12 px between rows until the Steal: the host panel leaves no more room. In `TvTimeline` the cards in a row come from the width of the screen, not of the box, as on the board. A row never has fewer than 5 cards, so on a screen narrower than 16:9 the width of the box makes the cards smaller. The window of the rows hides the edge of the row above, because the browser can round a pixel of it into view. The "?" card and the Thief's place (`TimelineMarks.module.css`) use the `--u` of the Timeline around them, so they have no sizes of their own.
- The row of the Player tab has a fixed height (200 px; 112 px on 1280x720), so the Timeline does not move between the steps of a Turn. The tab goes 1 px into the Timeline box, so no line shows between them when the browser zoom puts the edge between two pixels. A card always keeps two lines for the artist and two for the title, so the years of all cards stand level. Longer text ends with "...".
- The reveal never cuts the typed answer, because the host gives the Verdict from it. The answer sits under the rows and takes the room it needs from the rows: the window of the rows then cuts the row without the new card (`canCutRow` of `TvTimeline`). An open Verdict puts its buttons under the answer when they do not fit next to it.
- Other text around the timeline has a fixed number of lines: the name on the Player tab and the artist of the song on the reveal are one line.
- `nameSignSize` assumes one em per letter (`EM_PER_LETTER`): Monoton letters are about 0.85 em wide on average and 1.15 em for "W", and the sign never wraps. The winner card is 560 px wide with 22 px padding and a glow, so the sign may take 500 px.
- `REVEAL_AT_S`: the card flips first (0.4 to 1.4 s), then the signs strike on. Every show ends within `MAX_SHOW_S`, because the room waits for the summary. Under reduced motion the signs are lit at once, and one short time (`REVEAL_STILL_MS`) serves every kind.
- Every send button uses `useAction` (a host button through `useHostActions`, `useSpend`, `StealOffer`, `useSelection`, `useGiveAnswer`, `AskStepScreen`). It keeps a ref (`inFlight`) next to its `sending` state: the state lags a render behind, so two taps in one tick would both pass it.
- `useCountdown` gives whole seconds and renders once for each new second. The countdown rings and numbers (`ClockRing`, `BigSeconds`, `DrainButton`, `NextButton`) are components of their own, so the countdown re-renders only them.
- The ring, the fill of `NextButton` and the lime layer of `DrainButton` are CSS animations with the time of `useClockMotion`. Each new clock in a view starts them again (`key`) from the time left now. A new second does not touch them. A frozen clock holds them still. With reduced motion the ring and the fill have no animation: they show the part of the shown seconds, so they change once a second. The ring moves in 200 steps, because the browser paints its glow again at each step. A step is too small to see at every size of the ring. The fill of `NextButton` covers the whole button, so the span that `Button` puts around the text must stay `static`.
- The wait screen's ring has no tone for someone else's clock, so it takes the neutral or the player's colour from the `--tone` variable.
- The timeline lists of the phone and the TV use the card index as the React key: the list only grows by one card per turn.
- `TimelineSheet` freezes the scroll of the page (`body.style.overflow`) while it is open, because iOS Safari scrolls the page behind a modal dialog. Safari does not focus a tapped button, so the dialog gives the focus to the page. `closedByKeyboard` (Esc fires `cancel` before `close`) tells `PhoneGame` to put the focus back on the bar only for a keyboard user: after a tap a focus ring there would look like a bug. Like `Modal`, it opens only when not open yet (Strict Mode runs the effect twice).
- `TypeScreen` focuses the title field with `preventScroll`: `autoFocus` scrolls the page, and the focus must not move the view.
- The phone has no header during a game: the "me" bar is on top of the game screens. The language switch shows only on the join form and in the lobby; the end and removed screens and the rules keep the chosen language. `PhoneRemoved` has "Dołącz ponownie": it forgets the Player key and shows the join form.
- Storage may be blocked (`sessionStorage`, `localStorage`): then the Player key and the draft only live until the page reloads, and nothing fails.
- `MeBar` reads to a screen reader the name and "Masz 4 karty i 2 z 5 żetonów". `PhoneTiles` draws a bar for every card past the target (the last round may run on). All its bars have the same whole number of pixels, with 3 px between them, and the free pixels stay at the right. A bar is never narrower than 1 px: with very many cards the space between them gets smaller, so the bars stay in the tile. This uses CSS `round()` with a percentage (Chrome 125, Safari 17.2). An older browser shares the whole width, so there the widths can differ by a pixel. The sign sizes of the result screen (`SIGNS`) fit a 320 px phone.
- The year colours (`YEAR_COLORS`) are one per last digit of the year, so neighbouring years always differ (a Collection from one decade would be one colour if they followed the decade). They are colours of the design (no red, no steal lime), and dark text stays readable on all of them.
- `useFullscreen`: a refused request (no user gesture, blocked by the browser) changes nothing, because the state follows the `fullscreenchange` event. Where the browser has no Fullscreen API (iPhone Safari) `supported` is false and no screen shows the button. The language (`readLang`) falls back to Polish when storage is blocked (private mode), and the switch still works for that visit.
