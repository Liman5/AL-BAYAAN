export const BULLETIN_PRINT_HOST = 'albayaan-bulletin-print-sheet';

// Existing APKs route this exact, gesture-only navigation to Android PrintManager.
export const ANDROID_SYSTEM_PRINT_PATH = '/__native/print-attendance';

export function hasNativeBulletinPrint(userAgent: string) {
  return /\bALBAYAAN-Android\/[\d.]+/i.test(userAgent) && /\bALBAYAAN-NativePrint\/1\b/.test(userAgent);
}

export function bulletinShadowStyles(templateStyles: string) {
  return templateStyles
    .replace(/:root\s*\{/g, ':host{')
    .replace(/\bbody\s*\{(?=font-family:)/g, ':host{')
    .replace(/@page\s*\{[^}]*\}/g, '')
    + '\n@media print { .page { page: albayaan-bulletin; margin: 0; box-shadow: none; } }';
}

// Use only the rendered pages of the already-authorized preview. Copy its
// presentation, not the scripts or an additional source of student data.
export function prepareBulletinPrint(preview: Document, target: Document) {
  const pages = [...preview.querySelectorAll('#root > section.page')];
  const css = preview.querySelector('head style')?.textContent;
  if (!pages.length || !css) return null;
  const host = target.createElement('div');
  host.id = BULLETIN_PRINT_HOST;
  host.setAttribute('aria-hidden', 'true');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = target.createElement('style');
  style.textContent = bulletinShadowStyles(css);
  shadow.append(style);
  for (const page of pages) shadow.append(target.importNode(page, true));
  target.body.append(host);
  const ready = Promise.all([...shadow.querySelectorAll('img')].map(img => img.decode().catch(() => undefined)));
  return { host, ready };
}
