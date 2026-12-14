// Lucide icon as a React element. Add a name to `lucide.json` and run `pnpm icons:lucide` for a new icon.
import type { ReactNode } from 'react';

import { ICONS } from '../shared/lucide';

/** The 4 game icons Lucide has no good match for, drawn like the canvas `UI-Icon` (24x24, outline). */
const GAME_ICONS = {
  'disco-ball':
    '<path d="M12 5a7.5 7.5 0 1 0 0 15a7.5 7.5 0 1 0 0-15" /><path d="M4.5 12.5h15M12 5v15M6 8.5h12M6 16.5h12M12 1v4" />',
  'song-card':
    '<path d="M6 3h6a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2z" /><circle cx="17" cy="17" r="4" />',
  timeline:
    '<rect width="5" height="12" x="2" y="6" rx="1" /><rect width="5" height="12" x="17" y="6" rx="1" /><path d="M12 8v8M9 12h6" />',
  vinyl: '<circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="2" />',
};

const ALL_ICONS = { ...ICONS, ...GAME_ICONS };

/** Every icon name: the Lucide icons of `lucide.json` and the 4 game icons. */
export type IconName = keyof typeof ALL_ICONS;

/**
 * Whether a name from outside the code (a deck's `.json`) is an icon the app has.
 * @param name - Any icon name.
 */
export const isIconName = (name: string): name is IconName => Object.hasOwn(ALL_ICONS, name);

/**
 * Decorative inline SVG icon (`aria-hidden`), outline in `currentColor`.
 * @param props - Icon name, size in px (default 20) and stroke width.
 * @returns the `<svg>` element.
 */
export const Icon = ({
  name,
  size = 20,
  strokeWidth = 2,
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
}): ReactNode => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    // Our own icon tables, never user text
    dangerouslySetInnerHTML={{ __html: ALL_ICONS[name] }}
  />
);
