// `.html` must be an asset, not source, so `require('./bundle.html')` in centering.tsx resolves to
// a loadable file instead of Metro trying to parse it as JavaScript.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('html');

module.exports = config;
