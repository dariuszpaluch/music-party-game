const RELOAD_MARK = 'music-party-reloaded-for-host-windows';

const markReload = (): boolean => {
  try {
    if (sessionStorage.getItem(RELOAD_MARK) !== null) {
      return false;
    }

    sessionStorage.setItem(RELOAD_MARK, 'yes');

    return true;
  } catch {
    return false;
  }
};

const clearReloadMark = (): void => {
  try {
    sessionStorage.removeItem(RELOAD_MARK);
  } catch {}
};

/**
 * Null when `load` fails: it reports the error, and reloads the page only when no reload came after the last good load.
 * With a blocked sessionStorage it never reloads.
 */
export const loadOrReloadOnce = async <Module>(
  load: () => Promise<Module>,
  reload: () => void = () => location.reload(),
): Promise<Module | null> => {
  try {
    const loaded = await load();
    clearReloadMark();

    return loaded;
  } catch (error) {
    reportError(error);

    if (markReload()) {
      reload();
    }

    return null;
  }
};
