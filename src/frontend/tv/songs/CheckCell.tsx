import type { ReactNode } from 'react';

import type { SongRow } from '../../../shared/songs';
import { Button } from '../../ui/Button';
import { useTvText } from '../tvLang';

export type CheckState = 'idle' | 'checking' | 'queued';

/** The button that checks the year. Nothing when the year is confirmed. */
export const CheckCell = ({
  song,
  check,
  onCheck,
}: {
  song: SongRow;
  check: CheckState;
  onCheck: (song: SongRow) => void;
}): ReactNode => {
  const t = useTvText();

  if (song.source === 'confirmed' || song.source === 'auto-confirmed') {
    return null;
  }

  const label = song.isChecked ? t.songsRecheckAria(song.title) : t.songsCheckAria(song.title);

  return (
    <Button
      variant="tonal"
      icon={song.isChecked ? 'rotate-ccw' : 'calendar-search'}
      loading={check === 'checking'}
      disabled={check !== 'idle'}
      aria-label={label}
      title={label}
      data-testid="song-check"
      onClick={() => onCheck(song)}
    />
  );
};
