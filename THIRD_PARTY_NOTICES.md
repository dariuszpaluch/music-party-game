# Third-party notices

Music Party itself is under the [MIT licence](LICENSE). It uses the work below.

## Code the game rules are based on

Some game rules are ported from, or follow, two MIT-licensed projects.

| Project | Licence | Used in |
| --- | --- | --- |
| [Needledrop](https://github.com/Tjabooo/needledrop), Copyright (c) 2026 Tjabooo | MIT | `src/server/game/timeline.ts` (`insertSorted`, `placementIsRight`), `ending.ts`, `undo.ts` |
| [Songline](https://github.com/Tom13372448/Songline), Copyright (c) 2026 Tom13372448 | MIT | `src/server/game/answer.ts` (the title and artist matching follows its `game-logic.js`) |

The MIT licence text is the same as in [LICENSE](LICENSE), with the copyright line above.

## Fonts (SIL Open Font License 1.1)

The fonts are served by the app itself. The files and the full licence text are in `src/frontend/ui/fonts/<family>/OFL.txt`. Licence: <https://openfontlicense.org>.

| Font | Copyright |
| --- | --- |
| Bricolage Grotesque | Copyright 2022 The Bricolage Grotesque Project Authors (https://github.com/ateliertriay/bricolage) |
| Inter | Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter) |
| Archivo | Copyright 2020 The Archivo Project Authors (https://github.com/Omnibus-Type/Archivo) |
| Monoton | Copyright (c) 2011, Vernon Adams (vern@newtypography.co.uk) with Reserved Font Name 'Monoton' |

## Sentry browser bundle (MIT)

`vendor/sentry-browser.min.js` is `@sentry/browser` 11.12.0, <https://github.com/getsentry/sentry-javascript>. The MIT licence: Copyright (c) 2023 Functional Software, Inc. dba Sentry (as in the licence file of the `@sentry/node` package that the app also uses).

## Icons

- Lucide icons (ISC licence), <https://lucide.dev>. The app uses `lucide-static` 1.55.0 to generate `src/frontend/shared/lucide.ts`. Copyright (c) 2026 Lucide Icons and Contributors. The ISC text is in the `lucide-static` package (`LICENSE`).
- Player avatars in `src/public/avatars/` are from the DiceBear styles "Bears" <https://www.dicebear.com/styles/bears/>, "Cats" <https://www.dicebear.com/styles/cats/> and "Dogs" <https://www.dicebear.com/styles/dogs/>. `avatar-13` has sunglasses and a gold chain added for this app. The DiceBear pictures are released under CC0 1.0 (public domain): <https://creativecommons.org/publicdomain/zero/1.0/>.
