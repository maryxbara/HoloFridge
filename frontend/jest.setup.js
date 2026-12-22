/**
 * Project setup, run after the jest-expo preset's own setup files.
 */

const path = require('path');

// React Native 0.88 serves `import { AssetRegistry } from 'react-native'` from
// src/private/assets/AssetRegistry, but jest-expo 58 only mocks the
// `react-native/asset-registry` entry point. Without this, expo-font finds no
// metadata for a font module and every @expo/vector-icons render throws
// `Module "1" is missing from the asset registry`. The path is absolute because
// react-native's `exports` map does not list src/* subpaths.
const reactNativeRoot = path.dirname(require.resolve('react-native/package.json'));
jest.doMock(path.join(reactNativeRoot, 'src/private/assets/AssetRegistry'), () => ({
  AssetRegistry: jest.requireMock('react-native/asset-registry'),
}));

// Gesture Handler 3 installs its UI-runtime bindings from a microtask as soon
// as it finds react-native-worklets. Under Jest the resolver hands it worklets'
// JS fallback, whose getUIRuntimeHolder throws, so the install is a no-op here.
jest.mock('react-native-gesture-handler/src/handlers/gestures/installUIRuntimeBindings', () => ({
  installUIRuntimeBindings: () => {},
}));
jest.mock('react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings', () => ({
  installUIRuntimeBindings: () => {},
}));
