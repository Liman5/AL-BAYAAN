import { AL_BAYAAN_APK_PATH, isInstalledAndroidApp } from './androidAppDownload';

// Deploy this configuration atomically with the matching signed portal APK.
// Do not advance the minimum until the signed binary is ready in public/downloads.
export const ANDROID_PORTAL_RELEASE = { minimum: '1.2.0', latest: '1.2.0' } as const;
export const ANDROID_UPDATE_PATH = '/mise-a-jour';
export const ANDROID_RELEASE_API = '/api/android-portal/release';
export const ANDROID_UPDATE_DOWNLOAD = AL_BAYAAN_APK_PATH + '?v=' + ANDROID_PORTAL_RELEASE.latest;

const unavailable = { installed: null, required: true } as const;

export function androidPortalUpdate(userAgent: string): { installed: string | null; required: boolean } {
  if (!isInstalledAndroidApp(userAgent)) return { installed: null, required: false };

  const match = userAgent.match(/\bALBAYAAN-Android\/([0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6})(?=\s|$)/i);
  if (!match) return unavailable;

  const installed = match[1];
  const parts = installed.split('.').map(Number);
  const minimum = ANDROID_PORTAL_RELEASE.minimum.split('.').map(Number);
  for (let segment = 0; segment < minimum.length; segment++) {
    if (parts[segment] !== minimum[segment]) {
      return { installed, required: parts[segment] < minimum[segment] };
    }
  }
  return { installed, required: false };
}
