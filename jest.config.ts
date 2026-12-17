import type { Config } from 'jest';

const config: Config = {
  clearMocks: true,
  collectCoverage: false, // pnpm test --coverage
  coverageDirectory: 'coverage',
  setupFiles: ['<rootDir>/jest.setup.ts'],
  roots: ['<rootDir>/src'],
  moduleNameMapper: {
    // CSS Modules: `styles.foo` is 'foo' (a test file opts into jsdom with a `@jest-environment jsdom` docblock)
    '\\.module\\.css$': 'identity-obj-proxy',
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  testPathIgnorePatterns: ['/node_modules/', '/build/', '/coverage/'],
  // Transpile only: pnpm typecheck checks the test files
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { isolatedModules: true }],
  },
  verbose: true,
};

export default config;
