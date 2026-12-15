# UI: design system

## What it does

The design system of the canvas (boards `UI-*` and `DS-*`) as React components. Screens build from these and keep no button, chip or field style of their own. Colours, radii and fonts come from `tokens.css`. Each component passes `className` through, and the form controls pass all native props.

- `Button` (`UI-Button`, `DS-Buttons`): `variant` `primary | secondary | tonal | ghost | gold | success | steal | danger | warning | dashed | inverse | surface` (default `secondary`), `size` `sm | md | lg | xl` (40/44/48/56 px, default `md`), `shape` `rounded | pill`, `outline` (a filled variant as a frame), `full` (fills its cell, the label may wrap), `icon`, `iconRight`, `sub`, `badge` + `badgeTone` `neutral | teal | blue | orange | yellow`, `meta` (grey text on the right), `pressed` (`aria-pressed` toggle), `loading` (`aria-busy`, spinning record, clicks do nothing). Children are the label; without children it is an icon button and needs `aria-label`. The canvas `steal` flag is the `steal` variant. The LED glow shows only inside a `data-led` area (the game and end screens, "Start gry"); `data-led="off"` turns it off again in a part of it (dialogs, rules). Elsewhere a button is plain.
- `Chip` (`UI-Chip`, `DS-Chips`): `tone` `neutral | yellow | steal | red | teal | blue | orange | purple` (the canvas `green` is `steal`), `solid`, `size` `sm | md`, `icon`, `iconRight`, `onClick` (then it is a button with native button props and gets the click event); without it a `<span>` with native span props (`title`, `data-*`, `aria-*`).
- `Segmented` (`UI-Segmented`, `DS-Segmented`): a radio group. `options` `{ value, label, icon?, badge? }[]`, `value`, `onChange(value)`, `aria-label`, `tone` `light | accent` (accent: yellow tabs), `shape` `pill | rounded`, `size` `sm | md | lg`, `full`, `track` `dark | raised`, `disabled` (the group; also per option). Arrow keys, Home and End move the choice.
- `Input` (`UI-Input`, `DS-Input`): `label`, `hint`, `error` (red), `warn` (orange), `size` `sm | md | lg`, `tone` `page | panel`, `icon`, `counter` (needs `maxLength`; follows `value` or the typing of a `defaultValue` field). The label is a `<label for>` (a passed `id` is used); hint and error sit outside it and are linked with `aria-describedby` (merged with your own). Yellow frame while typing.
- `Select` (`UI-Select`): native list with `<option>` children, `label`, `size` `md | lg`, `highlight` (white frame); a `<label for>` like `Input`.
- `Checkbox` (`UI-Checkbox`): native checkbox in yellow, `label`.
- `Switch` (`UI-Switch`): `checked`, `onChange(checked)`, `onLabel` / `offLabel` (the screen gives "Tak" / "Nie" from i18n; hidden from screen readers), and a stable name: `aria-label` or `aria-labelledby` is required. Native button props (`id`, `title`, `data-*`, `name`, `ref`…) pass through.
- `Slider` (`UI-Slider`): `label`, `value`, `min`, `max`, `unit` ("%", " kart"), `ticks`, `compact` (one row, the label only for screen readers: the TV header), `valueTestId` (test id of the value text); native range props (`onChange`, `onPointerUp`, `step`) pass through.
- `Icon` (`UI-Icon`, `DS-Icons`): `name`, `size`, `strokeWidth`. Lucide icons from `lucide.json` (`pnpm icons:lucide`) and 4 own game icons: `disco-ball`, `song-card`, `timeline`, `vinyl`.
- `NeonSign` (`Host-Reveal-Anim`, `Host-Steal`, `Phone-Result`): a word in Monoton whose letters strike on one by one. `tone` `hit | miss | steal | gold | pink` (teal, red, lime; gold = the winner's name, pink = the "Lista przebojów" heading, both on the end screen), `word` a key of `neonSigns` in the dictionary (`hit` TRAFIONE!/HIT!, `miss` PUDŁO/MISS, `stolen` KRADZIEŻ!/STOLEN!, `steal` KRADNIESZ!/STEAL!, `steals` KRADNIE!/STEALS!, `yourTurn` TWOJA TURA/YOUR TURN) or `text` (free text such as a name; wins over `word`; the sign never wraps, so the screen picks `size` from the length), `lang` (default `pl`; the TV is Polish; set as `lang` on the sign), `mode` `normal | broken | faulty | tube` (broken: the last letter comes loose, sparks and hangs; faulty: one letter keeps flickering; tube: tilted frame), `faultyAt` (place in the text of the flickering letter, default the 4th), `size` (font px), `delay` (s). Length without delay: `NEON_DURATION_S` (normal 1.9 s, tube 2 s, broken 3.4 s). Only colour, shadow and transform animate, so the width is fixed. The tilt of a normal sign is the screen's job (`className`). The sign stays hidden until the Monoton font is loaded (the fallback font has another width); Monoton comes from its own `display=block` link in `views/index.ejs`.
- `Logo` (`UI-Logo`, `DS-Logo`): neon jukebox mark with a spinning record and the MUSIC PARTY sign in Monoton. `size` `sm | md | lg` (default `md`; sm = phone, sign in two lines, hidden below 340 px of container width), `sign` (false = the mark alone). One `role="img"` named "Music Party". Flickers every 7 s; still with reduced motion.
- `PhoneHeader` (`UI-PhoneHeader`): `lang`, `onLangChange`, `langSwitch` (shows the PL / EN switch; only the join and lobby screens pass it; the game screens have no header), `onInfo` (the info button shows only with it), `compact` (the join screen: a 42 px switch track with a 36 px pill and tighter gaps; each radio still has a 44 px box, the look is drawn behind it). Logo, PL / EN `Segmented` (44 px), info and full screen buttons (`data-testid` `rules-open`, `fullscreen-toggle`).
- `Avatar` (`UI-Avatar`, `DS-Avatars`): `avatar` (an `AvatarId`; without it the initial of `name` shows on `color`), `name`, `color` (the player's colour), `size` (px, default 56), `ring` `yellow | steal | red | white | teal | player` (player = `color`), `ringGap` (CSS colour behind the avatar, default `var(--bg)`), `ringWidth`, `gapWidth` (px; default 3 from 48 px, else 2), `shape` `squircle | round` (round = on a record label), `dim` (greyed). Decorative.
- `Record` (`UI-Record`, `DS-Records`): the LED record, variant A "Rurka". `size` (px, default 104), `tone` `gold | silver | bronze | black | green | teal | blue | pink | purple` (gold = 1st place yellow; the medal names match `medalOf` in `shared/medal.ts`; black = a dim record for places below 3rd), `color` (any CSS colour instead, e.g. the player's), `player` (avatar on the label), `note` (a note on the label), `spin` (default true; false = paused), `avatarClassName`. Below 48 px it drops the grooves. Decorative.
- `Tokens` (`UI-Tokens`, `DS-Tokens`): tokens as tiny LED records. `count`, `max` (default 5), `size` `sm | md | lg` (12/16/18 px; md = TV, lg = phone), `spend` + `spendClassName` (tokens being paid: lit after the kept ones, with the screen's animation class), `lang`. `role="img"` named "2 z 5 żetonów" (e2e: `getByRole('img', { name: '2 z 5 żetonów' })`).
- `SongCard` (`UI-SongCard`, `DS-SongCards`): `card` (`PublicCard`) on the colour of its year, or `hidden` (the back: a glowing "?" with floating notes), `size` `xs | sm | md | lg` (80x96, 92x118, 132x150 TV, 180x210), `glow` (a neon frame in the card's own colour). Native div props and children (marks over the card) pass through.
- `YearFill` (in `SongCard.tsx`; the canvas `shape="fill"`): only the year colour, filling the nearest positioned parent, for year tags, timeline rows and card bars. `year` (null = empty slot), `radius` (px, default 4), `halo`, `glow`.
- `GapSlot` (`UI-GapSlot`, `DS-GapSlots`): a gap button on a timeline. `dir` `v | h` (TV upright, phone row), `state` `idle | picked | steal | stealing` (`aria-pressed` when picked or stealing), `color` (the player's colour for picked), `fill` (phone: picked is a glowing yellow outline, stealing a solid lime), `tag` + `tagTone` (a chip above it, in both directions; lime with an arrow in the steal states). Children are its text; native button props pass through.
- `TimerRing` (`UI-TimerRing`, `DS-TimerRing`): `leftMs`, `totalMs` (from `useCountdown` and the clock), `tone` `turn | title | steal | miss` (yellow gap pick and reveal, blue title step, lime steal window and thief pick, red only for a miss), `size` `sm | md | lg` (52/128/140 px). White digits (`role="timer"`, named "7 s") slide in (`SlideDigits`). `leftMs` below 0 shows 0; a `totalMs` of 0 draws an empty ring. Native div props pass through.
- `PlayerRow` (`UI-PlayerRow`, `DS-PlayerRows`): `player` (`PublicPlayer`), `place` (real ranking place; 1st to 3rd in medal colour via `medalOf`), `turn` (turn order number), `size` `tv | phone`, `active` (glows in the player's colour), `next` ("następny"), `steal` (text of the lime steal tag), `gained` `hit | steal` (the count ticks up with "+1"; lime for a steal, teal for a hit - lime is only for steals), `pending` ("od następnej rundy"), `spend` + `spendClassName`, the host's buttons `stealAction` `can | on | off` + `onSteal` and `onSwap` ("3 → karta"), `busy`, `lang`. Test ids of the parts: `tv-place`, `tv-next`, `tv-steal-tag`, `tv-pending`, `tv-card-count`, `tv-card-gain`, `row-steal`, `row-trade`.
- `NextButton` (`UI-NextButton`, `DS-NextButton`): the host's next button. `state` `locked | waiting | counting | ready`, children = the label ("Następny: Ola", "Pokaż wyniki", "Następny po odsłonie"), `note` (why it is locked, a second line), `seconds` + `fill` (0-1, the share of the countdown that passed) for `counting`, `lang`. `locked` and `waiting` are disabled by default (a click does nothing until the host can decide); pass `disabled` to override. Other Button props pass through.
- `DeckTile` (`UI-DeckTile`, `DS-DeckTiles`): `name`, `sub`, `icon`, `color` (the tile), `on` (picked: glows yellow, tick). A toggle button (`aria-pressed`); native button props pass through.
- `FloatingNotes` (`mp-notes` in `Phone-End`, `Host-End`): `count`, `colors` (CSS colours, in turn), `shapes` `note | beam | disc` (in turn), `seconds` (base rise time), `rise` (px, default 520), `fixed` (cover the viewport), `data-testid`. Decorative; hidden with reduced motion.
- `SlideDigits`: a number whose changed digits slide in from above (the clocks).
- `Spinner`: the small inline turning arrow for "checking now" (a row of the song list, the years band); `size` in px. The only other loading look besides the spinning `Button` record. Still with reduced motion.
- `useMediaQuery(query)` and `useReducedMotion()` (a hook on `prefers-reduced-motion`, built on `useMediaQuery`): use the second in any component that animates.


## Tokens

`src/frontend/ui/tokens.css` is the one place for colours, radii and fonts (canvas boards `DS-Palette`, `DS-Foundations`). CSS modules write no colour literal of their own (except the black shadow of a dialog).

- Neutrals: `--sunken --bg --surface --raised --line --line-strong`. Text: `--text --text-2 --text-3 --text-4`.
- Accents, each with a label and an outline variant: `--yellow`, `--teal`, `--steal`, `--red`, `--orange`, `--blue`, `--purple`. Neon cores: `--neon-*`. Radii: `--radius-xs/sm/md/lg/xl/pill`. Fonts: `--font-display --font-body --font-year --font-neon`.
- Colour roles. Yellow: the own turn, tokens, the main button. Teal: hit, confirmed. Lime (`--steal`): steals only. Red: miss and error. Orange: warning (conflict, no connection). Blue: information, links, the chosen gap, the pause banner. Purple: token actions and rules. `--green` and `--pink`: only a year, a player and a record or logo, never a state.
- The "Ostatnia runda" chip is teal. The pause banner is blue on both screens.
- Allowed colour literals outside `tokens.css`: the brand SVG of `Logo.tsx`, `PLAYER_COLORS` and `OLD_PLAYER_COLORS` (`shared/game.ts`), `YEAR_COLORS` (`frontend/shared/timeline.ts`), the PWA background and QR colours on the server. The `primary` and `gold` buttons are the yellow call-to-action exception.
- Gold, silver and bronze are medal colours (`medalOf(place)` in `shared/medal.ts`: real place, so 1, 1, 3 gives gold, gold, bronze). Decorative lists (equalizer tubes, reveal rays, floating notes, rules icons) use the canvas palette, including pink and green.
- Year colours: ten colours by the last digit of the year (`yearColor`).
- Fonts load from Google Fonts in `src/views/index.ejs`: Bricolage Grotesque, Inter, Archivo (year, italic 900), and Monoton for the neon signs. Monoton has its own `display=block` link. Polish letters are in the Monoton file.
- Icons: Lucide, generated into `src/frontend/shared/lucide.ts` from `lucide.json` with `pnpm icons:lucide`. Own SVG: the 4 game icons and the logo. The app icons (PWA, favicon) are drawn into `src/public/icons/` from `icon-source.svg` by `node apps/music-party/scripts/generate-icons.cjs` (the root `pnpm icons` skips this app). The manifest lists the maskable icon.

## Design

Differences from the canvas (components):
- `Button`: the canvas `steal` flag is the `steal` variant. Loading has one look (the spinning record). Small phone buttons are `md` (44 px) because the layout test needs 44 px touch targets. The LED glow shows only inside `data-led`.
- `Chip`: tone `green` is `steal`. `Segmented` is a radio group (arrow keys), not `aria-pressed` buttons.
- `TimerRing` takes `leftMs` and `totalMs` and a role `tone`, not a colour.
- `SongCard` `glow` is on or off (the canvas draws every glow in the card's own colour). The record's yellow tone is `gold`.
- `PhoneHeader` has a `compact` mode only for the join screen. The language switch is 44 px high elsewhere.
- `Logo` below 340 px of container width hides the sign (Monoton is too wide next to the switch).
- `PlayerRow`: the steal button is lime (the canvas has gold).
- `Slider` has a `compact` mode (one row, label for screen readers only): the stacked slider made the TV header 4 px taller.

## Code

- `src/frontend/ui/` - one component per file with a CSS module. `tokens.css` is imported by `app.css`.
- Tests: `Button`, `Chip`, `Forms`, `GapSlot`, `Logo`, `NeonSign`, `NextButton`, `PhoneHeader`, `PlayerRow`, `Record`, `Segmented`, `TimerRing`, `Tokens` (`*.test.tsx` in the same folder).

## Decisions and limits

- Screens do not keep their own button, chip, input, tile or slider CSS. Raw `<button>` stays only in the intro step dots and the join avatar picker.
- Use `useReducedMotion` in any component that animates. With reduced motion the glow fades, the press bounce and the loader spin are off; a `NeonSign` shows lit and still; a `Record` stands still; a hidden `SongCard` has no floating notes; a `PlayerRow` shows the new count without the "+1".
- Old pieces were removed: `Brand`, `Coins`, `Crown`, `podium.ts`, the old song list and the old pink steal colour.
- Design of the whole app: boards listed in the other feature docs.

## Tests

- Jest: the component tests listed above, `frontend/shared/medal.test.ts`.
- e2e: `layout.spec.ts` (touch targets, 320 and 393 px).
