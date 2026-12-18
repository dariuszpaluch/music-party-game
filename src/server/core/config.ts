import 'dotenv/config';

/** Throws in production when one of the env variables is empty. Does nothing outside production. */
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
