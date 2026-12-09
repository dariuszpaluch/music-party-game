// Lucide icon as a React element. Add a name to `lucide.json` and run `pnpm icons:lucide` for a new icon.
import type { ReactNode } from 'react';

import { ICONS, type IconName } from './lucide';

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
    // Our own generated icon table, never user text
    dangerouslySetInnerHTML={{ __html: ICONS[name] }}
  />
);
