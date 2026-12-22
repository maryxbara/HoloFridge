import { ExpoConfig } from '@expo/config-types';

export default (): ExpoConfig => {
  // Get API URL from environment or use production default
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || 'https://api.holofridge.com';

  // Native Google Sign-In requires the iOS OAuth client ID, reversed, as a URL
  // scheme so Google can redirect back into the app. Derived from the plain
  // iOS client ID env var so you only ever paste the raw client ID.
  const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || '';
  const googleIosUrlScheme = googleIosClientId
    ? `com.googleusercontent.apps.${googleIosClientId.replace('.apps.googleusercontent.com', '')}`
    : undefined;
  const googleSignInPlugin: string | [string, Record<string, unknown>] = googleIosUrlScheme
    ? ['@react-native-google-signin/google-signin', { iosUrlScheme: googleIosUrlScheme }]
    : '@react-native-google-signin/google-signin';

  // The APNs entitlement has to match the provisioning profile it is signed
  // with, or the build is rejected and push silently stops working: development
  // profiles pair with the sandbox, Ad Hoc and App Store profiles with
  // production. EAS exposes the profile it is building, so deriving the value
  // here keeps the two from drifting. A bare `expo prebuild` has no profile and
  // is always local development.
  const easBuildProfile = process.env.EAS_BUILD_PROFILE;
  const apsEnvironment: 'development' | 'production' =
    easBuildProfile && easBuildProfile !== 'development' ? 'production' : 'development';

  // Meta SDK client token, from the EAS environment. The iOS SDK throws at
  // start-up without one, so an EAS build without it stops here instead.
  const metaClientToken = process.env.META_CLIENT_TOKEN?.trim() || '';
  if (process.env.EAS_BUILD === 'true' && !metaClientToken) {
    throw new Error('META_CLIENT_TOKEN is not set in the EAS environment for this build profile.');
  }

  // Base text of the ATT prompt; per-language versions live in native-locales.
  const trackingPermission =
    'We use this to measure which ads bring people to HoloFridge. It does not change what you see in the app.';

  // Base text of the photo-library read prompt; per-language versions live in
  // native-locales. Passed to expo-image-picker and expo-media-library too:
  // either plugin deletes the key when its `photosPermission` is false, and
  // without the key iOS aborts the app on any photo-library request.
  const photoLibraryPermission =
    'Holo Fridge uses the photos you pick to add groceries, receipts and meals, or to set your profile picture.';

  // The 15 languages the app speaks, as the OS and the stores code them. The
  // in-app code for Ukrainian is 'ua' (see src/config/constants.ts); the OS,
  // both stores and the database use ISO 'uk', so it is mapped here and only
  // here. Two-letter codes on purpose: expo-localization passes the Android
  // list verbatim into Gradle `resourceConfigurations`, where a region
  // qualifier such as `pt-PT` is not valid.
  //
  // `locales` makes prebuild write one `<code>.lproj/InfoPlist.strings` per
  // language into the iOS bundle (display name and every permission string in
  // the built Info.plist) and one `values-b+<code>/strings.xml` on Android (`app_name`).
  // The .lproj folders are what App Store Connect reads for the "Languages"
  // line. Any change here is a native change and needs a new EAS build.
  const nativeLocaleCodes = ['en', 'uk', 'ro', 'pl', 'de', 'es', 'it', 'fr', 'ru', 'lt', 'nl', 'sv', 'da', 'fi', 'pt'] as const;
  const nativeLocales = Object.fromEntries(
    nativeLocaleCodes.map((code) => [code, `./native-locales/${code}.json`]),
  ) as Record<(typeof nativeLocaleCodes)[number], string>;

  // SECURITY: Do NOT expose third-party API keys to the client.
  // Anything prefixed `EXPO_PUBLIC_*` and anything placed in `extra` is bundled
  // into the IPA/AAB and trivially extractable. All Gemini / OpenAI / Groq /
  // Vision calls MUST go through the backend (see frontend/src/services/api.ts
  // and the proxy endpoints in backend/src/routes/*).
  //
  // The Gemini key was previously exposed via EXPO_PUBLIC_GEMINI_API_KEY +
  // extra.geminiApiKey. That key MUST be rotated in Google AI Studio post-deploy.

  return {
    name: 'Holo Fridge',
    slug: 'holo-fridge',
    version: '1.4.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'automatic',
    scheme: 'holo-fridge',
    assetBundlePatterns: ['**/*'],
    locales: nativeLocales,
    ios: {
      // iPhone-only for 1.0. With supportsTablet: true Apple requires a 13-inch
      // iPad screenshot set and reviews the app on an iPad; the layout is not
      // tuned for that yet. The app still installs on iPad in iPhone
      // compatibility mode, and tablet support can be turned back on in any
      // later update once the layout is ready.
      supportsTablet: false,
      bundleIdentifier: 'com.holofridge.app',
      appleTeamId: 'QGYNVZ4UBH',
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        // App Review rejects boilerplate here, so each string names the feature
        // that triggers the prompt.
        NSCameraUsageDescription:
          'Holo Fridge uses the camera to scan your groceries, barcodes and receipts, so items are added to your fridge without typing them in.',
        NSMicrophoneUsageDescription:
          'Holo Fridge uses the microphone so you can speak to Holo and follow a recipe hands-free while you cook.',
        NSPhotoLibraryUsageDescription: photoLibraryPermission,
        NSSupportsLiveActivities: true,
      },
      // The privacy manifest has to be declared here, not by editing
      // ios/HoloFridge/PrivacyInfo.xcprivacy: that directory is gitignored and
      // listed in .easignore, so EAS never receives it and `expo prebuild`
      // recreates it from the template on every build. Hand edits there are
      // silently discarded. `withPrivacyInfo` merges this into the generated
      // file and adds it to the target's Resources.
      //
      // NSPrivacyAccessedAPITypes repeats what the prebuild template already
      // writes. The merge is additive, so this is redundant today, but it pins
      // the declarations to this repo instead of to whichever template version
      // the next SDK bump happens to ship.
      privacyManifests: {
        // Meta SDK measures which ads bring installs; ATT is asked once.
        // App Store Connect rejects NSPrivacyTracking true with an empty
        // NSPrivacyTrackingDomains (ITMS-91064).
        NSPrivacyTracking: true,
        NSPrivacyTrackingDomains: ['ep1.facebook.com', 'ep2.facebook.com'],
        NSPrivacyAccessedAPITypes: [
          {
            NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp',
            NSPrivacyAccessedAPITypeReasons: ['C617.1', '0A2A.1', '3B52.1'],
          },
          {
            NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults',
            NSPrivacyAccessedAPITypeReasons: ['CA92.1', 'C56D.1'],
          },
          {
            NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace',
            NSPrivacyAccessedAPITypeReasons: ['E174.1', '85F4.1'],
          },
          {
            NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime',
            NSPrivacyAccessedAPITypeReasons: ['35F9.1'],
          },
        ],
        // Every type below is Linked because it is collected under an
        // authenticated Supabase session and stored against `user_id`. Only
        // Device ID, Product Interaction and Purchase History are Tracking: they
        // reach Meta for ad measurement. These answers must stay identical to the
        // App Privacy answers in App Store Connect — a mismatch between the two
        // is itself the rejection.
        NSPrivacyCollectedDataTypes: [
          {
            // Supabase auth identity, plus the address Apple/Google hand back at
            // sign-in and the one feedback mail is answered on.
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeEmailAddress',
            NSPrivacyCollectedDataTypeLinked: true,
            NSPrivacyCollectedDataTypeTracking: false,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
            ],
          },
          {
            // `full_name` from Sign in with Apple / Google, and the display name
            // other members of a family group see next to an item.
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeName',
            NSPrivacyCollectedDataTypeLinked: true,
            NSPrivacyCollectedDataTypeTracking: false,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
            ],
          },
          {
            // Grocery, barcode and receipt photos. Sent to Google Vision /
            // Gemini to be read, then discarded — the backend never writes them
            // to storage — but they still leave the device, which is collection.
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypePhotosorVideos',
            NSPrivacyCollectedDataTypeLinked: true,
            NSPrivacyCollectedDataTypeTracking: false,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
            ],
          },
          {
            // Voice input for hands-free cooking and adding items by speaking.
            // Transcribed by Whisper / Groq and discarded, same as photos.
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeAudioData',
            NSPrivacyCollectedDataTypeLinked: true,
            NSPrivacyCollectedDataTypeTracking: false,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
            ],
          },
          {
            // Inventory items, shopping lists, custom recipes and chat messages.
            // Personalization is a second purpose here and only here: Holo tailors
            // recipes to what is in the fridge, the diet and the allergy list.
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeOtherUserContent',
            NSPrivacyCollectedDataTypeLinked: true,
            NSPrivacyCollectedDataTypeTracking: false,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
              'NSPrivacyCollectedDataTypePurposeProductPersonalization',
            ],
          },
          {
            // Push token for reminders; advertising ID (after ATT allow) and
            // Meta's anonymous app ID for ad measurement.
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeDeviceID',
            NSPrivacyCollectedDataTypeLinked: true,
            NSPrivacyCollectedDataTypeTracking: true,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
              'NSPrivacyCollectedDataTypePurposeThirdPartyAdvertising',
              'NSPrivacyCollectedDataTypePurposeDeveloperAdvertising',
              'NSPrivacyCollectedDataTypePurposeAnalytics',
            ],
          },
          {
            // In-app insight events (recipe opened, item cooked or discarded);
            // install and app-launch events logged automatically by the Meta SDK.
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeProductInteraction',
            NSPrivacyCollectedDataTypeLinked: true,
            NSPrivacyCollectedDataTypeTracking: true,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
              'NSPrivacyCollectedDataTypePurposeThirdPartyAdvertising',
              'NSPrivacyCollectedDataTypePurposeDeveloperAdvertising',
              'NSPrivacyCollectedDataTypePurposeAnalytics',
            ],
          },
          {
            // Subscriptions verified and stored by the backend; start and renewal
            // (product, price) also forwarded to Meta by RevenueCat's server.
            NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypePurchaseHistory',
            NSPrivacyCollectedDataTypeLinked: true,
            NSPrivacyCollectedDataTypeTracking: true,
            NSPrivacyCollectedDataTypePurposes: [
              'NSPrivacyCollectedDataTypePurposeAppFunctionality',
              'NSPrivacyCollectedDataTypePurposeThirdPartyAdvertising',
              'NSPrivacyCollectedDataTypePurposeDeveloperAdvertising',
              'NSPrivacyCollectedDataTypePurposeAnalytics',
            ],
          },
        ],
      },
      // Holo upgrade S12 (B5.15): App Group shared with the WidgetKit extension in
      // targets/widgets; snapshots live in its UserDefaults suite, on device only.
      entitlements: {
        'com.apple.security.application-groups': ['group.com.holofridge.app.shared'],
        // App Clip (targets/clip, 27 Nov 2026): the parent app names its clip.
        'com.apple.developer.associated-appclip-app-identifiers': ['$(AppIdentifierPrefix)com.holofridge.app.clip'],
      },
    },
    android: {
      // Same "Holo" wordmark as the iOS icon. Android masks the foreground to a
      // circle or squircle and only guarantees the centre 66/108 is visible, so
      // adaptive-icon.png is the wordmark (from src/assets/images/IMG_3197.png,
      // transparent) scaled so its box corners sit inside that safe circle —
      // icon.png itself would be cropped mid-letter. backgroundColor matches
      // icon.png's off-white so both platforms read as one tile.
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#FDFDFD',
        // Android 13+ themed icons: alpha-only silhouette of the foreground,
        // with the mascot's eyes and mouth cut out so the face survives the tint.
        monochromeImage: './assets/adaptive-icon-mono.png',
      },
      package: 'com.holofridge.app',
      // Aligned with frontend/android/app/src/main/AndroidManifest.xml.
      // Removed: SYSTEM_ALERT_WINDOW (Play Store rejects), WRITE_EXTERNAL_STORAGE (unused on Android 10+).
      // Removed: READ_MEDIA_IMAGES — expo-image-picker uses the system photo picker which
      // doesn't require this permission (Google Play policy for Android 13+ / API 33+).
      permissions: [
        'CAMERA',
        'RECORD_AUDIO',
        'INTERNET',
        'POST_NOTIFICATIONS',
        // Holo upgrade S7 (A7): exactly these three health permissions, read only.
        'android.permission.health.READ_ACTIVE_CALORIES_BURNED',
        'android.permission.health.READ_STEPS',
        'android.permission.health.READ_EXERCISE',
        'com.google.android.gms.permission.AD_ID',
      ],
      blockedPermissions: [
        'ACCESS_FINE_LOCATION',
        'ACCESS_COARSE_LOCATION',
        'SYSTEM_ALERT_WINDOW',
        'WRITE_EXTERNAL_STORAGE',
        'READ_MEDIA_IMAGES',
        'READ_MEDIA_VIDEO',
        // expo-media-library (share pictures → Save) adds these by default; saving
        // the app's own PNG to the library needs none of them on Android 10+.
        'READ_EXTERNAL_STORAGE',
        'READ_MEDIA_AUDIO',
        'READ_MEDIA_VISUAL_USER_SELECTED',
      ],
    },
    web: {
      bundler: 'metro',
      // favicon: './assets/favicon.png', // Commented out until favicon is added
      output: 'single',
    },
    updates: {
      // 2 Dec 2026: an update may carry at most 1000 assets (EAS). The Holo emoji set (476) and the
      // exercise illustrations (417) have not changed since before 1.2.1, so every 1.2.1 build already
      // has them inside; updates leave them out and the app uses the copies in the build.
      // When either folder changes, ship it in a new store build (new version), not an update.
      assetPatternsToBeBundled: [
        'assets/**/*',
        'node_modules/**/*',
        'src/assets/!(holo_emoji_normalized|exercises)/**/*',
      ],
      url: 'https://u.expo.dev/b7dcf54c-4ccb-43d8-b16a-a0f53cc2cc29',
      enabled: true,
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 0,
    },
    runtimeVersion: {
      policy: 'appVersion',
    },
    plugins: [
      'expo-asset',
      'expo-camera',
      // iOS only: `photosPermission` sets NSPhotoLibraryUsageDescription and
      // does nothing on Android, where READ_MEDIA_IMAGES stays blocked above.
      [
        'expo-image-picker',
        {
          photosPermission: photoLibraryPermission,
        },
      ],
      // Voice notes and Holo's spoken replies (src/services/voiceAudio.ts).
      // Replaced expo-av, which SDK 57 no longer ships. No background audio:
      // recording and playback both happen on screen, so the plugin's default
      // UIBackgroundModes/foreground-service additions are switched off. The
      // microphone string in infoPlist above is kept as is (plugin fills only
      // when absent).
      ['expo-audio', { enableBackgroundPlayback: false }],
      // Login screen background loop.
      'expo-video',
      // Analytics report → Share → Save: writes the story PNG to the photo
      // library. Add-only on iOS (NSPhotoLibraryAddUsageDescription; the read
      // string is the shared one above); no granular read permissions on
      // Android, the storage ones the plugin adds are blocked above.
      [
        'expo-media-library',
        {
          photosPermission: photoLibraryPermission,
          savePhotosPermission: 'Holo Fridge saves the picture you chose to share to your photo library.',
          isAccessMediaLocationEnabled: false,
          granularPermissions: [],
        },
      ],
      // Launch screen on both platforms: the wordmark centred on the icon's
      // off-white (near-black in dark mode), instead of the blank default.
      [
        'expo-splash-screen',
        {
          image: './assets/splash-icon.png',
          imageWidth: 220,
          resizeMode: 'contain',
          backgroundColor: '#FDFDFD',
          dark: { backgroundColor: '#0A0A0A' },
          // Android 12+ masks the splash icon to the centre 192dp of a 288dp
          // canvas, so the wide splash-icon.png would lose its first and last
          // letters. The adaptive foreground is the same wordmark already
          // fitted inside that circle; at 288 it fills the canvas 1:1.
          android: {
            image: './assets/adaptive-icon.png',
            imageWidth: 288,
          },
        },
      ],
      // Without an explicit icon Android falls back to the launcher icon and
      // draws it as a flat white square, since status bar icons use only the
      // alpha channel. notification-icon.png is a white-on-transparent stencil.
      [
        'expo-notifications',
        { mode: apsEnvironment, icon: './assets/notification-icon.png' },
      ],
      'expo-web-browser',
      'expo-apple-authentication',
      'expo-updates',
      // expo-localization config plugin. iOS: writes CFBundleLocalizations.
      // Android: writes res/xml/locales_config.xml, sets android:localeConfig
      // on <application> (Android 13+ per-app language) and adds the list to
      // Gradle resourceConfigurations. `allowDynamicLocaleChangesAndroid` adds
      // locale|layoutDirection to MainActivity's configChanges, so changing the
      // language in system settings does not recreate the activity and restart
      // the JS app; the in-app language is a stored choice either way. It is
      // the SDK 57 default, spelled out so a future default cannot flip it.
      ['expo-localization', { allowDynamicLocaleChangesAndroid: true, supportedLocales: { ios: [...nativeLocaleCodes], android: [...nativeLocaleCodes] } }],
      // org/project are declared here rather than left to SENTRY_ORG and
      // SENTRY_PROJECT: those only exist in the EAS production environment, so
      // every other build warned about the missing config and would have
      // uploaded nothing. The auth token stays an env-only secret.
      // `url` is the EU region — this org is hosted there, and sentry-cli
      // otherwise looks for the project on sentry.io and fails to find it.
      [
        '@sentry/react-native',
        {
          organization: 'holo-20',
          project: 'holo-frontend',
          url: 'https://de.sentry.io',
        },
      ],
      ['react-native-iap', { paymentProvider: 'Play Store' }],
      // Install attribution for Meta Ads. Started from JS after privacy consent
      // (src/analytics/attribution.ts), so auto-init is off. Also writes Meta's
      // SKAdNetwork IDs and NSUserTrackingUsageDescription (localised in
      // native-locales).
      [
        'react-native-fbsdk-next',
        {
          appID: '1094508453285924',
          clientToken: metaClientToken,
          displayName: 'HoloFridge',
          scheme: 'fb1094508453285924',
          autoLogAppEventsEnabled: true,
          advertiserIDCollectionEnabled: true,
          isAutoInitEnabled: false,
          iosUserTrackingPermission: trackingPermission,
        },
      ],
      // ATT prompt (src/analytics/attribution.ts). Same text as above; the
      // plugin would otherwise write its own default. Also declares AD_ID.
      ['expo-tracking-transparency', { userTrackingPermission: trackingPermission }],
      // Holo upgrade S7 (A7, B6.1): read-only activity, no background delivery
      // entitlement. The update string is still required: App Store Connect
      // rejected build 118 with ITMS-90683 because the HealthKit library
      // references write APIs even though the app never calls them.
      [
        '@kingstinct/react-native-healthkit',
        {
          NSHealthShareUsageDescription: 'Holo reads active energy, steps and workouts to show your day on Home.',
          NSHealthUpdateUsageDescription: 'Holo never writes to Health. This text is required by the Health framework the app links against.',
          background: false,
        },
      ],
      // Bundled plugin: adds the permissions rationale intent filter and the
      // Android 14 VIEW_PERMISSION_USAGE activity alias (react-native-health-connect 4.1.3).
      'react-native-health-connect',
      // Holo upgrade S12 (B5.15, B6.1): phone Home Screen widgets.
      // iOS: @bacons/apple-targets 5.0.0 generates the WidgetKit target from
      // targets/widgets/ (options verified in STEP 0: appleTeamId, match, root).
      ['@bacons/apple-targets', { appleTeamId: 'QGYNVZ4UBH' }],
      // Android: react-native-android-widget 0.22.1; option names from its
      // config-plugin.type.d.ts. 30 min is the platform minimum period; the app
      // also calls requestWidgetUpdate after each snapshot write.
      [
        'react-native-android-widget',
        {
          widgets: [
            // Redesigned 13 Oct to the approved mockups (docs/widgets for phone).
            { name: 'HoloToday', label: 'Today with Holo', description: 'Your day in one card', minWidth: '250dp', minHeight: '250dp', targetCellWidth: 4, targetCellHeight: 4, resizeMode: 'none', updatePeriodMillis: 1800000 },
            { name: 'HoloFridge', label: 'Use soon', description: 'Products to use first', minWidth: '110dp', minHeight: '110dp', targetCellWidth: 2, targetCellHeight: 2, maxResizeWidth: '250dp', resizeMode: 'horizontal', updatePeriodMillis: 1800000 },
            { name: 'HoloKcal', label: 'Kcal', description: "Today's kcal ring", minWidth: '110dp', minHeight: '110dp', targetCellWidth: 2, targetCellHeight: 2, resizeMode: 'none', updatePeriodMillis: 1800000 },
            { name: 'HoloMeals', label: "Today's meals", description: 'Breakfast, lunch and dinner from your plan', minWidth: '250dp', minHeight: '110dp', targetCellWidth: 4, targetCellHeight: 2, resizeMode: 'none', updatePeriodMillis: 1800000 },
            { name: 'HoloShopping', label: 'Shopping list', description: 'What is left to buy', minWidth: '110dp', minHeight: '110dp', targetCellWidth: 2, targetCellHeight: 2, maxResizeWidth: '250dp', resizeMode: 'horizontal', updatePeriodMillis: 1800000 },
            { name: 'HoloWeek', label: 'This week', description: 'Products used in time', minWidth: '110dp', minHeight: '110dp', targetCellWidth: 2, targetCellHeight: 2, resizeMode: 'none', updatePeriodMillis: 1800000 },
            { name: 'HoloQuickAdd', label: 'Quick add', description: 'Log a meal, scan, say it, open the list', minWidth: '110dp', minHeight: '110dp', targetCellWidth: 2, targetCellHeight: 2, maxResizeWidth: '250dp', resizeMode: 'horizontal', updatePeriodMillis: 1800000 },
            // 14 Dec 2026: tonight's one dish from the fridge (Cook now).
            { name: 'HoloTonight', label: 'Tonight', description: 'One dish from your fridge for tonight', minWidth: '110dp', minHeight: '110dp', targetCellWidth: 2, targetCellHeight: 2, maxResizeWidth: '250dp', resizeMode: 'horizontal', updatePeriodMillis: 1800000 },
          ],
        },
      ],
      googleSignInPlugin,
      // Pin AppCheckCore to the last version that does NOT pull in
      // RecaptchaInterop. AppCheckCore 11.3.0 (transitively required by
      // @react-native-google-signin/google-signin) breaks Expo's static
      // CocoaPods setup ("do not define modules"). See google-signin issue #1517.
      [
        'expo-build-properties',
        {
          ios: {
            extraPods: [{ name: 'AppCheckCore', version: '11.2.0' }],
            // React Native compiled from source so `patches/react-native+*.patch`
            // (iOS text clipping, react-native#57501) reaches the binary; the
            // prebuilt React-Core ignores node_modules edits. Costs build time.
            // The earlier "never set this" note was about healthkit 16.0.0
            // (kingstinct/react-native-healthkit#391, fixed in #395); 15.1.0,
            // which the app uses, builds from source cleanly (15 Oct).
            buildReactNativeFromSource: true,
          },
          // Holo upgrade S7 (B6.1): the Health Connect client needs minSdk 26.
          //
          // Release builds run R8 and resource shrinking: a smaller, pre-optimised
          // DEX loads faster on cold start and the bundle carries no unused
          // resources. Hermes and the New Architecture are already on, and the JS
          // bundle stays uncompressed (enableBundleCompression default false) so
          // it can be mmapped at launch instead of inflated.
          android: {
            minSdkVersion: 26,
            enableMinifyInReleaseBuilds: true,
            enableShrinkResourcesInReleaseBuilds: true,
          },
        },
      ],
      // R8 optimisation on top of the minify/shrink above: the template's
      // proguard-android.txt carries -dontoptimize, which left Play Console's
      // optimisation and shrinking percentages empty on 1.1.0 (65).
      './plugins/withR8Optimize.js',
      './plugins/withGradleMemory.js',
    ],
    extra: {
      eas: {
        projectId: 'b7dcf54c-4ccb-43d8-b16a-a0f53cc2cc29',
      },
      apiUrl,
      // Lets the app skip Meta in local builds made without a client token.
      metaAttribution: Boolean(metaClientToken),
    },
    developmentClient: {
      silentLaunch: false,
    },
  };
};
