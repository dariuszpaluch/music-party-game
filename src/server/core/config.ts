import 'dotenv/config';

/**
 * Stops the start in production when one of the given env variables is empty, so a missing value
 * shows up at deploy and not at first use.
 * @param names - Env variables the app cannot work without.
 */
export const requireEnv = (names: readonly string[], env: NodeJS.ProcessEnv = process.env): void => {
  if (env.NODE_ENV !== 'production') {
    return;
  }

  const missing = names.filter((name) => !env[name]);

  if (missing.length) {
    throw new Error(`Missing env variables: ${missing.join(', ')}`);
  }
};

export const getPort = (defaultPort: number): number => parseInt(process.env.PORT || String(defaultPort), 10);
