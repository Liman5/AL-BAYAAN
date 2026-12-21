export const AL_BAYAAN_APK_PATH = '/downloads/al-bayaan.apk';

export function isInstalledAndroidApp(userAgent: string): boolean {
  return /\bALBAYAAN-Android\//i.test(userAgent);
}
