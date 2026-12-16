// Digital Asset Links: proves to Android that the Gro app and gro website belong together.
// After Google Play gives your app a signing certificate, paste its SHA-256 fingerprint below
// (Play Console > your app > Test and release > Setup > App signing > "App signing key certificate").
// You may list more than one fingerprint (for example the upload key too).
export const PACKAGE_NAME = 'com.grosol.gro';
export const FINGERPRINTS = ['REPLACE_WITH_YOUR_APP_SIGNING_SHA256_FINGERPRINT'];

export const assetlinks = [{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: { namespace: 'android_app', package_name: PACKAGE_NAME, sha256_cert_fingerprints: FINGERPRINTS }
}];
