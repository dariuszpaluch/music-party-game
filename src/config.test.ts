const load = (env: Record<string, string>) => {
  const saved = { ...process.env };
  Object.assign(process.env, { MUSIC_PARTY_PUBLIC_URL: '', MUSIC_PARTY_LOGIN_URL: '', ...env });

  try {
    let loaded: typeof import('./config') | undefined;
    jest.isolateModules(() => {
      loaded = require('./config');
    });

    return loaded!.config;
  } finally {
    process.env = saved;
  }
};

describe('config URLs', () => {
  it('has no login URL by default, so the login uses the public URL', () => {
    const config = load({ MUSIC_PARTY_PUBLIC_URL: 'http://192.168.1.10:3007' });
    expect(config.publicUrl).toBe('http://192.168.1.10:3007');
    expect(config.loginUrl).toBeUndefined();
  });

  it('reads MUSIC_PARTY_LOGIN_URL apart from the public URL', () => {
    const config = load({
      MUSIC_PARTY_PUBLIC_URL: 'http://192.168.1.10:3007',
      MUSIC_PARTY_LOGIN_URL: 'http://127.0.0.1:3007',
    });
    expect(config.publicUrl).toBe('http://192.168.1.10:3007');
    expect(config.loginUrl).toBe('http://127.0.0.1:3007');
  });

  it('ignores a value that is not a URL, with a warning', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(load({ MUSIC_PARTY_LOGIN_URL: 'not a url' }).loginUrl).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('MUSIC_PARTY_LOGIN_URL'));
  });
});

describe('config collections folder', () => {
  it('reads COLLECTIONS_DIR', () => {
    expect(load({ COLLECTIONS_DIR: '/new', DECKS_DIR: '/old' }).collectionsDir).toBe('/new');
  });

  it('falls back to the old DECKS_DIR when COLLECTIONS_DIR is not set', () => {
    expect(load({ COLLECTIONS_DIR: '', DECKS_DIR: '/old' }).collectionsDir).toBe('/old');
  });

  it('uses ./decks when neither is set', () => {
    expect(load({ COLLECTIONS_DIR: '', DECKS_DIR: '' }).collectionsDir).toBe('./decks');
  });
});
