import { LOGIN_PARAM, LOGIN_PROBLEMS, type LoginProblem } from '../../shared/music';

/** Leaves the page. The login sends the host back to the TV. */
export const openSpotifyLogin = (): void => window.location.assign('/api/host/spotify/login');

/** Why the last login did not finish. Removes the mark from the address, so only the first call gives it. */
export const takeLoginProblem = (): LoginProblem | undefined => {
  const url = new URL(window.location.href);
  const reason = LOGIN_PROBLEMS.find((code) => code === url.searchParams.get(LOGIN_PARAM));

  if (!url.searchParams.has(LOGIN_PARAM)) {
    return undefined;
  }

  url.searchParams.delete(LOGIN_PARAM);
  window.history.replaceState(null, '', url);

  return reason;
};
