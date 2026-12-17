// plugins/withSocialPoster.js
const {
  withInfoPlist,
  withAndroidManifest,
  withStringsXml,
} = require('expo/config-plugins');

const IOS_QUERY_SCHEMES = [
  'zalo',
  'zaloshareext',
  'fb',
  'fbapi',
  'fb-messenger-share-api',
  'fbauth2',
  'fbshareextension',
];

const ANDROID_PACKAGES = [
  'com.zing.zalo',
  'com.facebook.katana',
  'com.facebook.lite',
];

function withSocialPosterIos(config) {
  return withInfoPlist(config, (mod) => {
    const existing = Array.isArray(mod.modResults.LSApplicationQueriesSchemes)
      ? mod.modResults.LSApplicationQueriesSchemes
      : [];

    const merged = Array.from(new Set([...existing, ...IOS_QUERY_SCHEMES]));
    mod.modResults.LSApplicationQueriesSchemes = merged;

    if (!mod.modResults.NSPhotoLibraryUsageDescription) {
      mod.modResults.NSPhotoLibraryUsageDescription =
        'Ứng dụng cần truy cập thư viện ảnh để chọn thêm ảnh đính kèm bài đăng.';
    }
    if (!mod.modResults.NSPhotoLibraryAddUsageDescription) {
      mod.modResults.NSPhotoLibraryAddUsageDescription =
        'Ứng dụng cần quyền lưu ảnh đã tải từ Facebook vào thư viện để đăng nhanh lên Zalo / Facebook.';
    }
    return mod;
  });
}

function withSocialPosterAndroid(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    if (!manifest.queries) {
      manifest.queries = [];
    }
    if (manifest.queries.length === 0) {
      manifest.queries.push({ package: [] });
    }

    const queryBlock = manifest.queries[0];
    if (!Array.isArray(queryBlock.package)) {
      queryBlock.package = [];
    }

    const existingNames = new Set(
      queryBlock.package.map((entry) => entry.$ && entry.$['android:name'])
    );

    for (const pkg of ANDROID_PACKAGES) {
      if (!existingNames.has(pkg)) {
        queryBlock.package.push({
          $: { 'android:name': pkg },
        });
      }
    }

    return mod;
  });
}

function withSocialPosterAndroidName(config) {
  return withStringsXml(config, (mod) => {
    const strings = mod.modResults.resources.string || [];
    const appNameEntry = strings.find((s) => s.$ && s.$.name === 'app_name');
    if (appNameEntry) {
      appNameEntry._ = 'FB → FB / Zalo';
    } else {
      strings.push({
        $: { name: 'app_name' },
        _: 'FB → FB / Zalo',
      });
    }
    mod.modResults.resources.string = strings;
    return mod;
  });
}

module.exports = function withSocialPoster(config) {
  config = withSocialPosterIos(config);
  config = withSocialPosterAndroid(config);
  config = withSocialPosterAndroidName(config);
  return config;
};
