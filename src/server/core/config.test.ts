import { getPort } from './config';

jest.mock('dotenv/config', () => ({}));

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
