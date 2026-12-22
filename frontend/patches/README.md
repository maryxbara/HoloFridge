# patches

Applied by `patch-package` from the `postinstall` script, so a plain `npm install`
(locally and on EAS) re-applies them. Native changes need a rebuild of the dev
client / release build to take effect.

Patches to React Native's own iOS sources only reach the binary when React
Native is **built from source**. Expo SDK 58 still links the prebuilt
`React-Core-prebuilt` by default, which ignores `node_modules` edits; set
`ios.buildReactNativeFromSource: true` in `expo-build-properties`
(`app.config.ts`) or in `ios/Podfile.properties.json` for a local build.

## react-native+0.88.1.patch — iOS text clipping ([react-native#57501](https://github.com/facebook/react-native/issues/57501))

`RCTTextLayoutManager.mm` builds the TextKit container with
`NSLineBreakByClipping` whenever a `Text` has no `numberOfLines`. A short final
word ("per se…", "250 g)") is then kept on the previous line and drawn past the
right edge instead of wrapping. The patch switches that one branch to
`NSLineBreakByWordWrapping`, which is what unlimited-line text is meant to do;
`numberOfLines > 0` keeps its ellipsize mode and is untouched. Android's
`TextLayoutManager.kt` already wraps, so it needs nothing.

Still present on React Native 0.88.1 (Expo SDK 58). Drop the patch when
upgrading to a React Native release that contains the fix.

## react-native-draggable-flatlist+4.0.3.patch — InteractionManager removed

React Native 0.88 removed `InteractionManager`; touching it throws an Invariant
Violation, which took the app down as soon as a draggable list re-rendered with
new data. 4.0.3 is the last release and still calls
`InteractionManager.runAfterInteractions` to reset drag state, so the patch
swaps that one call for `requestIdleCallback` in `src/` (what Metro bundles)
and both `lib/` builds (what Jest loads). The `lib/commonjs` file is a single
minified line, which is why the patch is large.

Drop the patch if the library ships a release without `InteractionManager`.

## react-native-nitro-modules+0.35.9.patch — Nitro never installed on iOS

React Native 0.87+ only calls `installJSIBindingsWithRuntime:callInvoker:` on
TurboModules; the one-argument `installJSIBindingsWithRuntime:` that Nitro 0.35
implements is never called. Nitro then reports "installJSIBindingsWithRuntime:
was not called" and every Nitro module (`react-native-iap`, HealthKit) fails on
iOS: no store products, no purchases, no Health reads. The patch adds the
two-argument overload, which stores the CallInvoker and runs the existing
install, the same change Nitro 0.37 ships. Android installs through a different
path and is unaffected.

Drop the patch when upgrading to Nitro 0.37 or later.
