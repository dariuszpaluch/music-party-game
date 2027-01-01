import { useCallback, useEffect, useRef, useState } from 'react';

import { HOST_DATA_ACTIONS } from '../../../shared/hostActions';
import { MUSIC_PROBLEMS, type MusicProblem, type MusicStatus } from '../../../shared/music';
import { jsonPost, sendRequest } from '../../shared/postAction';
import { readJson } from '../../shared/readJson';
import { useHostControls, useHostRequests } from '../hostControls';

const REFRESH_EVENT = 'focus';
const TEST_ADDRESS = '/music/test';

/**
 * Reads the music status with each new `version` (`hostDataVersions.music` of the view), and when the page gets the
 * focus. No read while `version` is undefined. During a change from this page the status stays as it is, and the page
 * reads it after the change.
 */
export const useMusic = (version: string | undefined) => {
  const { urlOf, headers } = useHostRequests(useHostControls());
  const [status, setStatus] = useState<MusicStatus>();
  const [hasReadFailed, setHasReadFailed] = useState(false);
  const [actionProblem, setActionProblem] = useState<MusicProblem | null>(null);
  const latestRead = useRef(0);
  const runningPosts = useRef(0);

  const refresh = useCallback((): void => {
    if (runningPosts.current > 0) {
      return;
    }

    latestRead.current += 1;
    const read = latestRead.current;
    const isLatest = (): boolean => read === latestRead.current;

    fetch(urlOf(HOST_DATA_ACTIONS.readMusic.address), { headers })
      .then(readJson<MusicStatus>)
      .then((nextStatus) => {
        if (isLatest()) {
          setStatus(nextStatus);
          setHasReadFailed(false);
        }
      })
      .catch(() => {
        if (isLatest()) {
          setHasReadFailed(true);
        }
      });
  }, [urlOf, headers]);

  useEffect(() => {
    if (version !== undefined) {
      refresh();
    }
  }, [version, refresh]);

  useEffect(() => {
    window.addEventListener(REFRESH_EVENT, refresh);

    return () => window.removeEventListener(REFRESH_EVENT, refresh);
  }, [refresh]);

  const post = useCallback(
    async (address: string, body: unknown = {}): Promise<void> => {
      runningPosts.current += 1;
      latestRead.current += 1;
      setActionProblem(await sendRequest(urlOf(address), jsonPost(body, headers), MUSIC_PROBLEMS));
      runningPosts.current -= 1;
      refresh();
    },
    [refresh, urlOf, headers],
  );

  const readProblem = hasReadFailed ? 'failed' : (status?.problem ?? null);

  return {
    status,
    problem: actionProblem ?? readProblem,
    /** Only the problem of the last action of the host. */
    actionProblem,
    /** Reads the status again. The same function in every render. */
    refresh,
    pickSpeaker: (deviceId: string) => post(HOST_DATA_ACTIONS.pickSpeaker.address, { deviceId }),
    setRevealVolume: (percent: number) => post(HOST_DATA_ACTIONS.setRevealVolume.address, { percent }),
    setQuietVolume: (percent: number) => post(HOST_DATA_ACTIONS.setQuietVolume.address, { percent }),
    /** The speaker test. For the TV only: the server refuses it to the Phone host. */
    test: () => post(TEST_ADDRESS),
  };
};
