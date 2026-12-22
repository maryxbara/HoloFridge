/**
 * Holo WidgetKit extension (S12, B5.15). Generated into the Xcode project by
 * @bacons/apple-targets on prebuild; sources live here, under version control.
 * Bundle id `<app>.widgets`, App Group mirrored from app.config.ts.
 */
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'HoloWidgets',
  displayName: 'Holo',
  bundleIdentifier: '.widgets',
  // containerBackground(for: .widget) and the system widget margins need iOS 17.
  deploymentTarget: '17.0',
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit'],
  // Two-appearance colours are `{ light, dark }` (the plugin's typed config); its
  // README example says `{ color, darkColor }`, which it silently writes as an
  // empty colour set — the widget then had no background, title or rows (13 Oct).
  // Palette from the approved mockups (docs/widgets for phone, 13 Oct): white
  // cards in light, deep green-grey in dark; amber only for "today" expiry.
  colors: {
    $accent: '#40E0D0',
    $widgetBackground: { light: '#FFFFFF', dark: '#171B1B' },
    ink: { light: '#1A1F1E', dark: '#F2F4F3' },
    muted: { light: '#7A8580', dark: '#96A09B' },
    warm: { light: '#D99A2B', dark: '#F2B84B' },
    tile: { light: '#F3F6F5', dark: '#232928' },
    // The disc Holo stands on in every card corner, sampled from the mockups.
    holoDisc: '#81C5BC',
  },
  entitlements: {
    'com.apple.security.application-groups': config.ios?.entitlements?.['com.apple.security.application-groups'] ?? ['group.com.holofridge.app.shared'],
  },
});
