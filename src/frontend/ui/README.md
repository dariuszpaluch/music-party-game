# Shared UI components

The design system of the canvas (`docs/mockups/UI-*` and `DS-*`) as React components. Screens build from these and keep no button, chip or field style of their own. Colours, radii and fonts come from `tokens.css`. Each component passes `className` through, and the form controls pass all native props.

- `Button` (`UI-Button`, `DS-Buttons`): `variant` `primary | secondary | tonal | ghost | gold | success | steal | danger | warning | dashed | inverse | surface` (default `secondary`), `size` `sm | md | lg | xl` (40/44/48/56 px, default `md`), `shape` `rounded | pill`, `outline` (a filled variant as a frame), `full` (fills its cell, the label may wrap), `icon`, `iconRight`, `sub`, `badge` + `badgeTone` `neutral | teal | blue | orange | yellow`, `meta` (grey text on the right), `pressed` (`aria-pressed` toggle), `loading` (`aria-busy`, spinning record, clicks do nothing). Children are the label; without children it is an icon button and needs `aria-label`. The canvas `steal` flag is the `steal` variant.
- `Chip` (`UI-Chip`, `DS-Chips`): `tone` `neutral | yellow | steal | red | teal | blue | orange | purple` (the canvas `green` is `steal`), `solid`, `size` `sm | md`, `icon`, `iconRight`, `onClick` (then it is a button).
- `Segmented` (`UI-Segmented`, `DS-Segmented`): a radio group. `options` `{ value, label, icon?, badge? }[]`, `value`, `onChange(value)`, `aria-label`, `tone` `light | accent` (accent: yellow tabs), `shape` `pill | rounded`, `size` `sm | md | lg`, `full`, `track` `dark | raised`. Arrow keys, Home and End move the choice.
- `Input` (`UI-Input`, `DS-Input`): `label`, `hint`, `error` (red), `warn` (orange), `size` `sm | md | lg`, `tone` `page | panel`, `icon`, `counter` (needs `maxLength` and a controlled `value`). Yellow frame while typing.
- `Select` (`UI-Select`): native list with `<option>` children, `label`, `size` `md | lg`, `highlight` (white frame).
- `Checkbox` (`UI-Checkbox`): native checkbox in yellow, `label`.
- `Switch` (`UI-Switch`): `checked`, `onChange(checked)`, `onLabel` / `offLabel` (the screen gives "Tak" / "Nie" from i18n), `aria-label`.
- `Slider` (`UI-Slider`): `label`, `value`, `min`, `max`, `unit` ("%", " kart"), `ticks`; native range props (`onChange`, `onPointerUp`, `step`) pass through.
- `Icon` (`UI-Icon`, `DS-Icons`): `name`, `size`, `strokeWidth`. Lucide icons from `lucide.json` (`pnpm icons:lucide`) and 4 own game icons: `disco-ball`, `song-card`, `timeline`, `vinyl`.

With reduced motion the glow fades, the press bounce and the loader spin are off.
