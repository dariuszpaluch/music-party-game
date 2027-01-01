import type { ComponentProps, ReactNode } from 'react';

import { IntroWindow } from './IntroWindow';
import { PhoneHostSheet } from './PhoneHostSheet';
import { VerdictWindow } from './VerdictWindow';

/**
 * The Host sheet and the windows that open by themselves above it. Null: closed. They are one part of the build, so they
 * open in this order also when two of them wait for the code: the last opened dialog is on top.
 */
export const PhoneHostWindows = ({
  sheet,
  verdict,
  intro,
}: {
  sheet: ComponentProps<typeof PhoneHostSheet> | null;
  verdict: ComponentProps<typeof VerdictWindow> | null;
  intro: ComponentProps<typeof IntroWindow> | null;
}): ReactNode => (
  <>
    {sheet && <PhoneHostSheet {...sheet} />}
    {verdict && <VerdictWindow {...verdict} />}
    {intro && <IntroWindow {...intro} />}
  </>
);
