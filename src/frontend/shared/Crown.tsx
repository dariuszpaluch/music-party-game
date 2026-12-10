import type { ReactNode } from 'react';

/**
 * The gold crown over the winner (the shape of the mockups; Lucide has no filled one).
 * @param props - Width in px and an optional class (for the swing animation).
 * @returns the decorative `<svg>`.
 */
export const Crown = ({ width, className }: { width: number; className?: string }): ReactNode => (
  <svg
    className={className}
    width={width}
    height={(width * 3) / 4}
    viewBox="0 0 40 30"
    aria-hidden="true"
    data-testid="crown"
  >
    <path
      d="M3 26 6 8l9 9 5-13 5 13 9-9 3 18Z"
      fill="#FFD23F"
      stroke="#0E0F1A"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  </svg>
);
