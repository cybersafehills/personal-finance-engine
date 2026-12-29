const { withGradleProperties } = require('expo/config-plugins');

// A directly installed APK carries the native code of every processor type: 175 of build 14's
// 198 MB. This keeps the two that phones use (64-bit and older 32-bit ARM) and compresses them.
// Only for APKs (ONELEDGER_SMALL_APK in eas.json): Google Play splits its own bundle per phone.
const VALUES = {
  reactNativeArchitectures: 'armeabi-v7a,arm64-v8a',
  'expo.useLegacyPackaging': 'true',
};

function smallApk(properties) {
  const kept = properties.filter((p) => !(p.type === 'property' && p.key in VALUES));
  return [...kept, ...Object.entries(VALUES).map(([key, value]) => ({ type: 'property', key, value }))];
}

module.exports = (config) =>
  withGradleProperties(config, (mod) => {
    mod.modResults = smallApk(mod.modResults);
    return mod;
  });
module.exports.smallApk = smallApk;
