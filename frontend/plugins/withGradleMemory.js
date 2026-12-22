// Release builds: give the Gradle daemon enough memory for R8.
//
// The template caps the daemon at -Xmx2048m -XX:MaxMetaspaceSize=512m. R8 9.2
// (SDK 58 toolchain) runs inside the daemon and fails minifyReleaseWithR8 with
// "OutOfMemoryError: Metaspace" at that cap; 1 GB Metaspace builds cleanly.
const { withGradleProperties } = require('expo/config-plugins');

const KEY = 'org.gradle.jvmargs';
const VALUE = '-Xmx4g -XX:MaxMetaspaceSize=1g';

module.exports = function withGradleMemory(config) {
  return withGradleProperties(config, (gradleConfig) => {
    const props = gradleConfig.modResults;
    const existing = props.find((item) => item.type === 'property' && item.key === KEY);
    if (existing) {
      existing.value = VALUE;
    } else {
      props.push({ type: 'property', key: KEY, value: VALUE });
    }
    return gradleConfig;
  });
};
