// Only a build that uploads source maps needs Sentry's version, which marks each bundle for matching.
const uploadsMaps = process.env.SENTRY_ORG && process.env.SENTRY_PROJECT_MOBILE && process.env.SENTRY_AUTH_TOKEN;
const getDefaultConfig = uploadsMaps
  ? require('@sentry/react-native/metro').getSentryExpoConfig
  : require('expo/metro-config').getDefaultConfig;
const path = require('path');
const config = getDefaultConfig(__dirname);
// This repository has separate lockfiles rather than npm workspaces. Expose
// only framework-free contracts and the published plan catalog, not sibling
// application dependency trees.
config.watchFolders = [...(config.watchFolders || []), path.resolve(__dirname, '../web/shared'), path.resolve(__dirname, '../marketing/src/data')];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
module.exports = config;
