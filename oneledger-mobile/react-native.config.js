// Error reports use only the JavaScript half of Sentry (src/features/recovery/report-error.ts),
// so its native code stays out of the iPhone and Android builds. package.json's
// expo.autolinking.android.exclude does the same for Expo's own list.
module.exports = {
  dependencies: {
    "@sentry/react-native": { platforms: { ios: null, android: null } },
  },
};
