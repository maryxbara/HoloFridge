// Release builds: let R8 optimise, not only shrink and obfuscate.
//
// The Expo/React Native Gradle template points R8 at `proguard-android.txt`,
// which contains `-dontoptimize`. The bundle's own r8.json then reports
// `isOptimizationsEnabled: false` and Play Console shows "–" for the
// optimisation and shrinking percentages (seen on 1.1.0 build 65). Google's
// fix, and the only file AGP 9 still accepts, is `proguard-android-optimize.txt`:
// same keep rules, with inlining, class merging and access modification on.
// Play requires 25% on each metric from February 2027 for apps over 10 MB DEX.
const { withAppBuildGradle } = require('expo/config-plugins');

const DEFAULT_RULES = 'getDefaultProguardFile("proguard-android.txt")';
const OPTIMIZE_RULES = 'getDefaultProguardFile("proguard-android-optimize.txt")';

module.exports = function withR8Optimize(config) {
  return withAppBuildGradle(config, (gradleConfig) => {
    const { contents } = gradleConfig.modResults;
    if (contents.includes(OPTIMIZE_RULES)) return gradleConfig;
    if (!contents.includes(DEFAULT_RULES)) {
      throw new Error(
        `withR8Optimize: app/build.gradle no longer contains ${DEFAULT_RULES}; update plugins/withR8Optimize.js for the new template.`
      );
    }
    gradleConfig.modResults.contents = contents.replace(DEFAULT_RULES, OPTIMIZE_RULES);
    return gradleConfig;
  });
};
