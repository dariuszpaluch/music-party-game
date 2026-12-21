import type { ReactNode } from 'react';

import { ICONS } from '../shared/lucide';

const GAME_ICONS = {
  // Three Cards on a Timeline: the number of Cards a player has.
  card: '<rect width="5" height="9" x="2" y="6" rx="1" /><rect width="5" height="9" x="9.5" y="6" rx="1" /><rect width="5" height="9" x="17" y="6" rx="1" /><path d="M2 19.5h20" />',
  'disco-ball':
    '<path d="M12 5a7.5 7.5 0 1 0 0 15a7.5 7.5 0 1 0 0-15" /><path d="M4.5 12.5h15M12 5v15M6 8.5h12M6 16.5h12M12 1v4" />',
  timeline:
    '<rect width="5" height="12" x="2" y="6" rx="1" /><rect width="5" height="12" x="17" y="6" rx="1" /><path d="M12 8v8M9 12h6" />',
  vinyl: '<circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="2" />',
};

const ALL_ICONS = { ...ICONS, ...GAME_ICONS };

export type IconName = keyof typeof ALL_ICONS;

export const isIconName = (name: string): name is IconName => Object.hasOwn(ALL_ICONS, name);

/** Decorative: it is `aria-hidden`. */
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
    dangerouslySetInnerHTML={{ __html: ALL_ICONS[name] }}
  />
);
