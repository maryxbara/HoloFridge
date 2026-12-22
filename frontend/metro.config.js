// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Disable Watchman to avoid FSEventStreamStart errors; use node file crawler instead
config.resolver.useWatchman = false;

// Add GLB files as asset extensions
config.resolver.assetExts.push('glb', 'gltf');

// Performance: enable inline requires so modules are lazily evaluated on first
// use instead of all at startup. This is the single biggest safe win for
// cold-start time on large bundles and scales well across many users/devices.
config.transformer.getTransformOptions = async () => ({
  transform: {
    experimentalImportSupport: false,
    inlineRequires: true,
  },
});

module.exports = config;

