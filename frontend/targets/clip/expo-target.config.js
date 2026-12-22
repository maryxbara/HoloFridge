/**
 * Holo Fridge App Clip (27 Nov 2026, Mariia: "scan a product → how to keep it").
 * A small native SwiftUI clip: type or pick a product and see Holo's storage tip, where to keep it
 * and how long it lasts, from Storage.json (the app's own storage guide in 15 languages, built by
 * src/holo/freeChat/__tests__/clipStorage.gen.test.ts). No network, no account, no AI.
 * Bundle id com.holofridge.app.clip; the parent-app entitlement is added by @bacons/apple-targets.
 */
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'clip',
  name: 'HoloClip',
  displayName: 'Holo Fridge',
  bundleIdentifier: '.clip',
  icon: '../../assets/icon.png',
  deploymentTarget: '17.0',
  // Native SwiftUI only: no React Native bundle inside the clip (keeps it far under the 15 MB limit).
  exportJs: false,
  frameworks: ['SwiftUI', 'StoreKit'],
  colors: {
    $accent: '#2EC4B6',
  },
  // Entitlements live in HoloClip.entitlements (hand-managed): with an `entitlements` object here the
  // plugin also copies the main app's App Group onto the clip, and Apple refuses App Groups on an App
  // Clip registered that way (EAS: "Relationship parentBundleId is required", 27 Nov 2026).
});
