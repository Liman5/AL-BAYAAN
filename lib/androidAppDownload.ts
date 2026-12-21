export const AL_BAYAAN_APK_PATH = '/downloads/al-bayaan.apk';
export const AL_BAYAAN_ANDROID_PACKAGE = 'org.albayaan.ecole';

export function isInstalledAndroidApp(userAgent: string): boolean {
  return /\bALBAYAAN-Android\//i.test(userAgent);
}

export function isAndroidBrowser(userAgent: string): boolean {
  return /\bAndroid\b/i.test(userAgent) && !isInstalledAndroidApp(userAgent);
}

export function isRelatedSchoolAppInstalled(apps: readonly { platform?: string; id?: string }[]): boolean {
  return apps.some(app => app.platform === 'play' && app.id === AL_BAYAAN_ANDROID_PACKAGE);
}
