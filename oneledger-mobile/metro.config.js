const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');
const config = getDefaultConfig(__dirname);
// This repository has separate lockfiles rather than npm workspaces. Expose
// only framework-free contracts and the published plan catalog, not sibling
// application dependency trees.
config.watchFolders = [...(config.watchFolders || []), path.resolve(__dirname, '../web/shared'), path.resolve(__dirname, '../marketing/src/data')];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
module.exports = config;
