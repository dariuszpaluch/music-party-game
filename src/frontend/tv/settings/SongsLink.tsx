import { useEffect, useState, type ReactNode } from 'react';

import { readJson } from '../../shared/readJson';
import { Button } from '../../ui/Button';
import { useTvText } from '../tvLang';

export const SongsLink = ({ listOpen, onOpen }: { listOpen: boolean; onOpen: () => void }): ReactNode => {
  const t = useTvText();
  const [off, setOff] = useState<number>();
  useEffect(() => {
    if (listOpen) {
      return;
    }

    fetch('/api/host/songs/switched-off-count')
      .then(readJson<{ count: number }>)
      .then(({ count }) => setOff(count))
      .catch(() => setOff(undefined));
  }, [listOpen]);

  return (
    <Button
      variant="tonal"
      size="lg"
      icon="music"
      meta={off === undefined ? undefined : t.songsLinkOff(off)}
      iconRight="chevron-right"
      full
      data-testid="songs-open"
      onClick={onOpen}
    >
      {t.songsLink}
    </Button>
  );
};
