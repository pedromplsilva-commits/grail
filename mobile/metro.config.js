// `.html` must be an asset, not source, so `require('./index.html')` in centering.tsx resolves to
// a loadable file instead of Metro trying to parse it as JavaScript.
//
// `.bin` is the vendored centering-core.js, renamed on disk (see assets/centering-checker/) so
// Metro doesn't try to bundle a third-party page script as app source. It's copied back to
// `centering-core.js` on device at runtime, which is the name the checker's own <script src> and
// fetch() calls expect.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('html', 'bin');

module.exports = config;
