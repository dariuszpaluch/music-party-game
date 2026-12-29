import type { ReactNode } from 'react';

import { Button } from '../ui/Button';
import { openSpotifyLogin } from './spotifyLogin';
import { useTvText } from './tvLang';

/** Leaves the page for the Spotify login. */
export const ConnectSpotifyButton = (): ReactNode => {
  const t = useTvText();

  return (
    <Button variant="primary" icon="music" data-testid="connect-spotify" onClick={openSpotifyLogin}>
      {t.connectSpotify}
    </Button>
  );
};
