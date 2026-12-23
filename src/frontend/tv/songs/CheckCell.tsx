import type { ReactNode } from 'react';

import type { SongRow } from '../../../shared/songs';
import type { Dictionary } from '../../shared/i18n';
import { Button } from '../../ui/Button';
import { useTvText } from '../tvLang';

export type CheckState = 'idle' | 'checking' | 'queued';

const checkLabel = (t: Dictionary, check: CheckState, song: SongRow): string => {
  if (check === 'queued') {
    return t.songsQueued;
  }

  return song.isChecked ? t.songsRecheck : t.songsCheck;
};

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

  return (
    <Button
      variant="tonal"
      full
      loading={check === 'checking'}
      disabled={check !== 'idle'}
      aria-label={song.isChecked ? t.songsRecheckAria(song.title) : t.songsCheckAria(song.title)}
      data-testid="song-check"
      onClick={() => onCheck(song)}
    >
      {checkLabel(t, check, song)}
    </Button>
  );
};
