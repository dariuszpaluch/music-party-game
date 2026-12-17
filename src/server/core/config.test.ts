import { getPort, requireEnv } from './config';

jest.mock('dotenv/config', () => ({}));

describe('requireEnv', () => {
  test('does nothing outside production', () => {
    expect(() => requireEnv(['SPOTIFY_CLIENT_ID'], { NODE_ENV: 'development' })).not.toThrow();
  });

  test('names every empty variable in production', () => {
    const env = { NODE_ENV: 'production', SPOTIFY_CLIENT_ID: 'id', SPOTIFY_CLIENT_SECRET: '' };

    expect(() => requireEnv(['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET', 'OTHER'], env)).toThrow(
      'Missing env variables: SPOTIFY_CLIENT_SECRET, OTHER',
    );
  });

  test('passes in production when all variables are set', () => {
    expect(() => requireEnv(['SPOTIFY_CLIENT_ID'], { NODE_ENV: 'production', SPOTIFY_CLIENT_ID: 'x' })).not.toThrow();
  });
});

describe('getPort', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    jest.replaceProperty(process, 'env', { ...originalEnv });
  });

  test('reads PORT', () => {
    process.env.PORT = '3000';
    expect(getPort(3007)).toBe(3000);
  });

  test('uses the default when PORT is empty or missing', () => {
    process.env.PORT = '';
    expect(getPort(3007)).toBe(3007);
    delete process.env.PORT;
    expect(getPort(3007)).toBe(3007);
  });
});
