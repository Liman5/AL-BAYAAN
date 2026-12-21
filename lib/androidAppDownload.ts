export const AL_BAYAAN_APK_PATH = '/downloads/al-bayaan.apk';

export function canOfferAndroidApk(userAgent: string): boolean {
  return /\bAndroid\b/i.test(userAgent) && !/\bALBAYAAN-Android\//i.test(userAgent);
}

export function isAndroidApkResponse(response: Pick<Response, 'status' | 'headers'>): boolean {
  const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  return response.status === 200 &&
    (contentType === 'application/vnd.android.package-archive' || contentType === 'application/octet-stream') &&
    Number(response.headers.get('content-length')) > 0;
}
