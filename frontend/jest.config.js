/**
 * Jest for the frontend.
 *
 * Two projects rather than the bare `jest-expo` preset: the root preset runs
 * every suite once per platform (ios, android, web), which triples the run for
 * tests that contain no platform-specific code.
 *
 * So iOS carries the whole suite, and Android runs only the handful of files
 * named `*.android.test.ts` — the places where the app actually branches on
 * Platform.OS and where being wrong is invisible on a simulator: the delivery
 * channel a scheduled notification needs, and the picker events the two
 * platforms report differently. Running those under the real android preset
 * beats reassigning Platform.OS, which leaves the rest of the module graph
 * still resolving as iOS.
 *
 * The preset is doing real work, not ceremony — the emoji suite reaches
 * expo-localization through the i18n module, which means the React Native
 * runtime, __DEV__, the native module registry and untranspiled ESM in
 * node_modules all have to be set up. Hand-rolling that is how you end up
 * maintaining a worse copy of this preset.
 */

// Mirrors the tsconfig paths and the babel module-resolver alias, so a test
// imports a module by the same name the app does.
const moduleNameMapper = {
  '^@/(.*)$': '<rootDir>/src/$1',
};

// react-native-worklets ≥0.10 ships `.native.ts` entry points that call into
// the JSI runtime at import time. Under Jest the platform extensions would win
// and `loadUnpackers` blows up before a single test runs. Reanimated 4.7
// (SDK 58) adds its own `.native` initializers that call `runOnUISync` on
// import, so its resolver is used: it steers those files to the JS-only
// fallbacks and delegates everything else to the worklets resolver. jest-expo
// sets no resolver of its own, so there is no conflict here.
const resolver = require.resolve('react-native-reanimated/jest/resolver');

// Appended to the preset's setup files, not a replacement for them.
const setupFiles = ['<rootDir>/jest.setup.js'];

module.exports = {
  // A screen's first render in a file can pass Jest's 5 s default on a busy
  // machine; the assertions are unchanged, only the wait.
  testTimeout: 30_000,
  projects: [
    {
      displayName: 'ios',
      preset: 'jest-expo/ios',
      rootDir: __dirname,
      moduleNameMapper,
      resolver,
      setupFiles,
      testMatch: ['<rootDir>/src/**/__tests__/**/*.test.ts?(x)'],
      testPathIgnorePatterns: ['/node_modules/', '\\.android\\.test\\.tsx?$'],
    },
    {
      displayName: 'android',
      preset: 'jest-expo/android',
      rootDir: __dirname,
      moduleNameMapper,
      resolver,
      setupFiles,
      testMatch: ['<rootDir>/src/**/__tests__/**/*.android.test.ts?(x)'],
    },
  ],
};
