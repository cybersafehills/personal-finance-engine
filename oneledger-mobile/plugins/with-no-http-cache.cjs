const { withAppDelegate } = require('expo/config-plugins');

// iOS saves every web response, and the Authorization header of its request, in an unencrypted
// Library/Caches/<bundle id>/Cache.db. Supabase sends no Cache-Control, so that held balances,
// payment recipients and sign-in tokens, and outlived a sign-out. The app keeps its own encrypted
// copy (expo-sqlite with SQLCipher), so the system cache is switched off before any request, and
// what earlier builds left behind is deleted.
const ANCHOR = /(didFinishLaunchingWithOptions[^{]*\)\s*->\s*Bool\s*\{\n)/;
const CODE = `    // with-no-http-cache: keep financial responses and tokens out of the unencrypted system cache.
    URLCache.shared = URLCache(memoryCapacity: 0, diskCapacity: 0, directory: nil)
    if let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first,
      let id = Bundle.main.bundleIdentifier {
      for name in ["Cache.db", "Cache.db-wal", "Cache.db-shm", "fsCachedData"] {
        try? FileManager.default.removeItem(at: caches.appendingPathComponent(id).appendingPathComponent(name))
      }
    }

`;

function disableHttpCache(source) {
  if (source.includes('with-no-http-cache')) return source;
  if (!ANCHOR.test(source)) throw new Error('with-no-http-cache: AppDelegate launch method not found');
  return source.replace(ANCHOR, (m) => m + CODE);
}

module.exports = (config) =>
  withAppDelegate(config, (mod) => {
    if (mod.modResults.language !== 'swift') throw new Error('with-no-http-cache: expected a Swift AppDelegate');
    mod.modResults.contents = disableHttpCache(mod.modResults.contents);
    return mod;
  });
module.exports.disableHttpCache = disableHttpCache;
